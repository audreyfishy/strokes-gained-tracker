"""
ランキング計算サービス
"""
from typing import List, Dict, Optional
from datetime import datetime, timedelta, timezone
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP

from google.cloud.firestore_v1 import Client as FirestoreClient

from app.models.groups import (
    GroupRanking,
    RankingCategory,
    RankingPeriod,
    RankingEntry,
)
from app.models.stats import UserStatsSummary, UserStatsSummaryRound
from app.repositories.groups import GroupRankingRepository, GroupMembershipRepository
from app.repositories.rounds import RoundRepository
from app.repositories.journals import JournalEntryRepository
from app.repositories.users import UserRepository
from app.repositories.user_stats_summary import UserStatsSummaryRepository
from app.services.handicap import HandicapService
from app.config import get_settings


class RankingCalculationService:
    """ランキング計算サービス（キャッシュ最適化版）"""

    def __init__(self, db: FirestoreClient):
        self.db = db
        self.settings = get_settings()
        self.ranking_repo = GroupRankingRepository(db)
        self.membership_repo = GroupMembershipRepository(db)
        self.round_repo = RoundRepository(db)
        self.journal_repo = JournalEntryRepository(db)
        self.user_repo = UserRepository(db)
        self.stats_summary_repo = UserStatsSummaryRepository(db)
        self._user_name_cache: Dict[str, str] = {}
        self.handicap_service = HandicapService(self.round_repo, self.user_repo)

    async def _get_user_display_name(self, user_id: str) -> str:
        """ユーザーの表示名を取得（キャッシュ付き）"""
        if user_id in self._user_name_cache:
            return self._user_name_cache[user_id]
        
        user = await self.user_repo.get(user_id)
        if user:
            name = user.display_name or user.username or user.email or f"User {user_id[:8]}"
        else:
            name = f"User {user_id[:8]}"
        
        self._user_name_cache[user_id] = name
        return name

    async def _get_user_names_batch(self, user_ids: List[str]) -> Dict[str, str]:
        """複数ユーザーの表示名を一括取得"""
        result = {}
        missing_ids = []
        
        for user_id in user_ids:
            if user_id in self._user_name_cache:
                result[user_id] = self._user_name_cache[user_id]
            else:
                missing_ids.append(user_id)
        
        # キャッシュにないユーザーを取得
        if missing_ids:
            users = await self.user_repo.get_batch(missing_ids)
            for user_id in missing_ids:
                user = users.get(user_id)
                if user:
                    name = user.display_name or user.username or user.email or f"User {user_id[:8]}"
                else:
                    name = f"User {user_id[:8]}"
                self._user_name_cache[user_id] = name
                result[user_id] = name
        
        return result

    def _get_date_range(self, period: RankingPeriod) -> Optional[datetime]:
        """
        期間から開始日を計算

        Args:
            period: 集計期間

        Returns:
            開始日時（全期間・ラウンド数指定の場合はNone）- タイムゾーン付き (UTC)
        """
        if period == RankingPeriod.ALL_TIME:
            return None
        
        # ラウンド数指定の場合はNone（別の方法でフィルタリング）
        if period.rounds is not None:
            return None
        
        days = period.days
        if days is None:
            return None
        
        # タイムゾーン付きのdatetimeを返す（UTC）
        return datetime.now(timezone.utc) - timedelta(days=days)

    def _filter_rounds_by_period(
        self,
        rounds: List[UserStatsSummaryRound],
        start_date: Optional[datetime],
        max_rounds: Optional[int] = None
    ) -> List[UserStatsSummaryRound]:
        """期間またはラウンド数でラウンドをフィルタリング"""
        # まず日付でソート（新しい順）
        sorted_rounds = sorted(
            [r for r in rounds if r.played_at],
            key=lambda r: r.played_at,
            reverse=True
        )
        
        # 日付でフィルタリング
        if start_date:
            filtered = []
            for r in sorted_rounds:
                played_at = r.played_at
                if played_at:
                    # タイムゾーンを統一
                    if played_at.tzinfo is None:
                        played_at = played_at.replace(tzinfo=timezone.utc)
                    if played_at >= start_date:
                        filtered.append(r)
            sorted_rounds = filtered
        
        # ラウンド数でフィルタリング
        if max_rounds is not None and max_rounds > 0:
            sorted_rounds = sorted_rounds[:max_rounds]
        
        return sorted_rounds

    async def calculate_sg_ranking_from_cache(
        self,
        group_id: str,
        category: RankingCategory,
        period: RankingPeriod,
        min_sample_count: int = 3,
        stats_cache: Optional[Dict[str, Optional[UserStatsSummary]]] = None,
        user_names: Optional[Dict[str, str]] = None,
    ) -> GroupRanking:
        """
        SG系ランキングを統計キャッシュから計算（高速版）

        Args:
            group_id: グループID
            category: ランキングカテゴリ（SG系）
            period: 集計期間
            min_sample_count: 最小サンプル数
            stats_cache: 事前取得された統計キャッシュ
            user_names: 事前取得されたユーザー名

        Returns:
            計算されたランキング
        """
        # グループメンバーを取得
        memberships = await self.membership_repo.list_by_group(group_id)
        # ランキング除外フラグがTrueのメンバーを除外
        user_ids = [m.user_id for m in memberships if not m.exclude_from_rankings]

        # 期間を計算
        start_date = self._get_date_range(period)

        # 統計キャッシュをバッチ取得（まだ取得していない場合）
        if stats_cache is None:
            stats_cache = await self.stats_summary_repo.get_for_users_batch(user_ids)

        # ユーザー名をバッチ取得（まだ取得していない場合）
        if user_names is None:
            user_names = await self._get_user_names_batch(user_ids)

        # ユーザーごとのSG値を集計
        user_stats = defaultdict(lambda: {"total": 0.0, "count": 0, "name": ""})

        # ラウンド数制限を取得
        max_rounds = period.rounds

        for user_id in user_ids:
            summary = stats_cache.get(user_id)
            if not summary or not summary.recent_rounds:
                continue

            # 期間またはラウンド数でフィルタリング
            rounds = self._filter_rounds_by_period(summary.recent_rounds, start_date, max_rounds)
            if not rounds:
                continue

            user_name = user_names.get(user_id, f"User {user_id[:8]}")

            # SG値を集計（単純合計）
            total_sg = 0.0
            round_count = 0
            for round_data in rounds:
                sg_value = None

                if category == RankingCategory.SG_TOTAL:
                    sg_value = round_data.sg_total
                elif category == RankingCategory.SG_OFF_TEE:
                    sg_value = round_data.sg_off_tee
                elif category == RankingCategory.SG_APPROACH:
                    sg_value = round_data.sg_approach
                elif category == RankingCategory.SG_AROUND_GREEN:
                    sg_value = round_data.sg_around_green
                elif category == RankingCategory.SG_PUTTING:
                    sg_value = round_data.sg_putting

                if sg_value is not None:
                    total_sg += float(sg_value)
                    round_count += 1
            
            # 単純平均（ラウンドごとのSG平均）
            if round_count > 0:
                avg_sg = total_sg / round_count
                user_stats[user_id] = {
                    "total": round(avg_sg, 2),
                    "count": round_count,
                    "name": user_name,
                }

        # 最小サンプル数を満たすユーザーをフィルタリングしてソート
        sorted_users = sorted(
            [(uid, stats) for uid, stats in user_stats.items() if stats["count"] >= min_sample_count],
            key=lambda x: x[1]["total"],
            reverse=True  # SG値は降順（高いほうが良い）
        )

        # ランキングエントリを作成（ソート後にランクを設定）
        entries = [
            RankingEntry(
                rank=idx,
                user_id=user_id,
                user_name=stats["name"],
                value=round(stats["total"], 2),
                sample_count=stats["count"],
            )
            for idx, (user_id, stats) in enumerate(sorted_users, 1)
        ]

        # ランキングオブジェクトを作成
        ranking = GroupRanking(
            group_id=group_id,
            category=category,
            period=period,
            rankings=entries,
            calculated_at=datetime.utcnow(),
            min_sample_count=min_sample_count,
        )

        return ranking

    async def calculate_score_ranking_from_cache(
        self,
        group_id: str,
        category: RankingCategory,
        period: RankingPeriod,
        min_sample_count: int = 3,
        stats_cache: Optional[Dict[str, Optional[UserStatsSummary]]] = None,
        user_names: Optional[Dict[str, str]] = None,
    ) -> GroupRanking:
        """
        スコア系ランキングを統計キャッシュから計算（高速版）
        ベストスコア: 18ホール（フルラウンド）のみ対象
        ハーフベスト: 9ホールラウンドのスコアのみ対象
        平均スコア: フルラウンドのみ対象
        """
        # グループメンバーを取得
        memberships = await self.membership_repo.list_by_group(group_id)
        # ランキング除外フラグがTrueのメンバーを除外
        user_ids = [m.user_id for m in memberships if not m.exclude_from_rankings]

        # 期間を計算
        start_date = self._get_date_range(period)
        max_rounds = period.rounds

        # 統計キャッシュをバッチ取得（まだ取得していない場合）
        if stats_cache is None:
            stats_cache = await self.stats_summary_repo.get_for_users_batch(user_ids)

        # ユーザー名をバッチ取得（まだ取得していない場合）
        if user_names is None:
            user_names = await self._get_user_names_batch(user_ids)

        # ベストスコア/ハーフベストは統計キャッシュから取得
        user_stats = defaultdict(lambda: {"scores": [], "half_scores": [], "name": ""})

        for user_id in user_ids:
            summary = stats_cache.get(user_id)
            if not summary or not summary.recent_rounds:
                continue

            user_name = user_names.get(user_id, f"User {user_id[:8]}")
            
            # 期間またはラウンド数でフィルタリング
            rounds = self._filter_rounds_by_period(summary.recent_rounds, start_date, max_rounds)
            
            for round_data in rounds:
                total_strokes = round_data.total_strokes
                if not total_strokes or total_strokes <= 0:
                    continue
                
                holes_played = round_data.holes_played or 0
                
                if holes_played == 9:
                    # ハーフラウンド（9ホール）：ハーフベストの対象
                    user_stats[user_id]["half_scores"].append(total_strokes)
                elif holes_played >= 18:
                    # フルラウンド（18ホール）：ベストスコアの対象
                    user_stats[user_id]["scores"].append(total_strokes)
                
                user_stats[user_id]["name"] = user_name

        # ユーザーごとの値を計算
        user_values = []
        for user_id, stats in user_stats.items():
            if category == RankingCategory.AVG_SCORE:
                scores = stats["scores"]  # フルラウンドのみ
                if not scores or len(scores) < min_sample_count:
                    continue
                value = sum(scores) / len(scores)
                count = len(scores)
            elif category == RankingCategory.BEST_SCORE:
                scores = stats["scores"]  # フルラウンドのみ
                if not scores:
                    continue
                value = min(scores)
                count = len(scores)
            elif category == RankingCategory.BEST_HALF_SCORE:
                half_scores = stats["half_scores"]  # ハーフラウンドのみ
                if not half_scores:
                    continue
                value = min(half_scores)
                count = len(half_scores)
            else:
                continue

            user_values.append({
                "user_id": user_id,
                "name": stats["name"],
                "value": round(value, 1),
                "count": count,
            })

        # スコアでソート（昇順 - 低い方が良い）
        user_values.sort(key=lambda x: x["value"])

        # ランキングエントリを作成（ソート後にランクを設定）
        entries = [
            RankingEntry(
                rank=idx,
                user_id=uv["user_id"],
                user_name=uv["name"],
                value=uv["value"],
                sample_count=uv["count"],
            )
            for idx, uv in enumerate(user_values, 1)
        ]

        ranking = GroupRanking(
            group_id=group_id,
            category=category,
            period=period,
            rankings=entries,
            calculated_at=datetime.utcnow(),
            min_sample_count=min_sample_count,
        )

        return ranking

    async def calculate_activity_ranking_from_cache(
        self,
        group_id: str,
        category: RankingCategory,
        period: RankingPeriod,
        min_sample_count: int = 1,
        stats_cache: Optional[Dict[str, Optional[UserStatsSummary]]] = None,
        user_names: Optional[Dict[str, str]] = None,
    ) -> GroupRanking:
        """
        活動量系ランキングを統計キャッシュから計算（高速版）
        """
        # グループメンバーを取得
        memberships = await self.membership_repo.list_by_group(group_id)
        # ランキング除外フラグがTrueのメンバーを除外
        user_ids = [m.user_id for m in memberships if not m.exclude_from_rankings]

        # 期間を計算
        start_date = self._get_date_range(period)

        # 統計キャッシュをバッチ取得（まだ取得していない場合）
        if stats_cache is None:
            stats_cache = await self.stats_summary_repo.get_for_users_batch(user_ids)

        # ユーザー名をバッチ取得（まだ取得していない場合）
        if user_names is None:
            user_names = await self._get_user_names_batch(user_ids)

        # ユーザーごとの活動量を集計
        user_stats = defaultdict(lambda: {"value": 0, "name": ""})

        # ラウンド数制限を取得
        max_rounds = period.rounds

        for user_id in user_ids:
            user_name = user_names.get(user_id, f"User {user_id[:8]}")

            if category == RankingCategory.ROUND_COUNT:
                # ラウンド数をカウント（キャッシュから）
                summary = stats_cache.get(user_id)
                if summary and summary.recent_rounds:
                    rounds = self._filter_rounds_by_period(summary.recent_rounds, start_date, max_rounds)
                    user_stats[user_id] = {
                        "value": len(rounds),
                        "name": user_name,
                    }

            elif category in [
                RankingCategory.PRACTICE_TIME,
                RankingCategory.TRAINING_TIME,
                RankingCategory.PRACTICE_BALLS,
                RankingCategory.JOURNAL_COUNT,
            ]:
                # 日誌から集計（これはキャッシュがないので個別取得）
                journals = await self.journal_repo.list_by_user(user_id)
                
                # 期間でフィルタリング
                if start_date:
                    journals = [j for j in journals if j.entry_date and j.entry_date >= start_date.date()]

                total_value = 0
                for journal in journals:
                    if category == RankingCategory.PRACTICE_TIME:
                        if journal.did_practice and journal.practice_minutes:
                            total_value += journal.practice_minutes
                        if journal.did_putting and journal.putting_minutes:
                            total_value += journal.putting_minutes
                    elif category == RankingCategory.TRAINING_TIME:
                        if journal.did_other_training and journal.other_training_minutes:
                            total_value += journal.other_training_minutes
                    elif category == RankingCategory.PRACTICE_BALLS:
                        if journal.did_practice and journal.practice_balls:
                            total_value += journal.practice_balls
                    elif category == RankingCategory.JOURNAL_COUNT:
                        # 日誌が存在する（朝または夜の入力が完了している）場合カウント
                        if journal.morning_completed or journal.evening_completed:
                            total_value += 1

                user_stats[user_id] = {
                    "value": total_value,
                    "name": user_name,
                }

        # 最小サンプル数を満たすユーザーをフィルタリングしてソート（降順 - 多い方が良い）
        sorted_users = sorted(
            [(uid, stats) for uid, stats in user_stats.items() if stats["value"] >= min_sample_count],
            key=lambda x: x[1]["value"],
            reverse=True
        )

        # ランキングエントリを作成（ソート後にランクを設定）
        entries = [
            RankingEntry(
                rank=idx,
                user_id=user_id,
                user_name=stats["name"],
                value=stats["value"],
                sample_count=1,  # 活動量系は常に1
            )
            for idx, (user_id, stats) in enumerate(sorted_users, 1)
        ]

        ranking = GroupRanking(
            group_id=group_id,
            category=category,
            period=period,
            rankings=entries,
            calculated_at=datetime.utcnow(),
            min_sample_count=min_sample_count,
        )

        return ranking

    async def calculate_handicap_ranking(
        self,
        group_id: str,
        period: RankingPeriod,
        min_sample_count: int = 3,
        user_names: Optional[Dict[str, str]] = None,
    ) -> GroupRanking:
        """
        ハンディキャップインデックスランキングを計算
        
        World Handicap System (WHS) に基づく計算:
        - Score Differential = (113 / Slope Rating) × (Adjusted Gross Score - Course Rating)
        - Handicap Index = 直近20ラウンドのうち最良N個の平均
        
        注意: 現在はstats_summaryにキャッシュされたhandicap_indexを使用
        slope_rating, course_rating, total_strokesが必要なため、
        データがない場合は空のランキングを返す
        
        Args:
            group_id: グループID
            period: 集計期間
            min_sample_count: 最小ラウンド数（デフォルト3）
            user_names: 事前取得されたユーザー名
        
        Returns:
            ハンディキャップランキング
        """
        # グループメンバーを取得
        memberships = await self.membership_repo.list_by_group(group_id)
        user_ids = [m.user_id for m in memberships if not m.exclude_from_rankings]

        # ユーザー名をバッチ取得
        if user_names is None:
            user_names = await self._get_user_names_batch(user_ids)

        # stats_summaryからhandicap_indexを取得（高速化のため）
        stats_cache = await self.stats_summary_repo.get_for_users_batch(user_ids)
        
        user_handicaps = []
        
        for user_id in user_ids:
            summary = stats_cache.get(user_id)
            if not summary:
                summary = None
            
            # stats_summaryにhandicap_indexがある場合はそれを使用
            handicap_index = getattr(summary, 'handicap_index', None) if summary else None
            round_count = getattr(summary, 'round_count', 0) if summary else 0

            # キャッシュにない場合やサンプル不足の場合はオンデマンド計算
            if handicap_index is None or round_count < min_sample_count:
                try:
                    h = await self.handicap_service.get_user_handicap(user_id, include_details=False)
                    handicap_index = h.get("handicap_index")
                    round_count = h.get("rounds_count", 0)
                except Exception:
                    handicap_index = None
                    round_count = 0
            
            if handicap_index is not None and round_count >= min_sample_count:
                user_name = user_names.get(user_id, f"User {user_id[:8]}")
                user_handicaps.append({
                    "user_id": user_id,
                    "name": user_name,
                    "value": float(handicap_index),
                    "count": round_count,
                })
        
        # ハンディキャップでソート（昇順 - 低い方が良い）
        user_handicaps.sort(key=lambda x: x["value"])
        
        # ランキングエントリを作成
        entries = [
            RankingEntry(
                rank=idx,
                user_id=uh["user_id"],
                user_name=uh["name"],
                value=uh["value"],
                sample_count=uh["count"],
            )
            for idx, uh in enumerate(user_handicaps, 1)
        ]

        return GroupRanking(
            group_id=group_id,
            category=RankingCategory.HANDICAP_INDEX,
            period=period,
            rankings=entries,
            calculated_at=datetime.utcnow(),
            min_sample_count=min_sample_count,
        )

    async def calculate_ranking(
        self,
        group_id: str,
        category: RankingCategory,
        period: RankingPeriod,
        min_sample_count: Optional[int] = None,
        stats_cache: Optional[Dict[str, Optional[UserStatsSummary]]] = None,
        user_names: Optional[Dict[str, str]] = None,
    ) -> GroupRanking:
        """
        ランキングを計算（キャッシュ活用版）

        Args:
            group_id: グループID
            category: ランキングカテゴリ
            period: 集計期間
            min_sample_count: 最小サンプル数（Noneの場合はデフォルト値を使用）
            stats_cache: 事前取得された統計キャッシュ
            user_names: 事前取得されたユーザー名

        Returns:
            計算されたランキング
        """
        # デフォルトの最小サンプル数を設定
        if min_sample_count is None:
            if category in [
                RankingCategory.ROUND_COUNT,
                RankingCategory.PRACTICE_TIME,
                RankingCategory.TRAINING_TIME,
                RankingCategory.PRACTICE_BALLS,
            ]:
                min_sample_count = 1
            else:
                min_sample_count = 3

        # 週間ランキングおよび直近1ラウンドは最小サンプル数を1にする
        if period == RankingPeriod.WEEKLY or (period.rounds is not None and period.rounds == 1):
            min_sample_count = 1

        # カテゴリに応じて計算メソッドを呼び出す
        if category in [
            RankingCategory.SG_TOTAL,
            RankingCategory.SG_OFF_TEE,
            RankingCategory.SG_APPROACH,
            RankingCategory.SG_AROUND_GREEN,
            RankingCategory.SG_PUTTING,
        ]:
            return await self.calculate_sg_ranking_from_cache(
                group_id, category, period, min_sample_count,
                stats_cache=stats_cache, user_names=user_names
            )
        elif category in [
            RankingCategory.AVG_SCORE,
            RankingCategory.BEST_SCORE,
            RankingCategory.BEST_HALF_SCORE,
        ]:
            return await self.calculate_score_ranking_from_cache(
                group_id, category, period, min_sample_count,
                stats_cache=stats_cache, user_names=user_names
            )
        elif category in [
            RankingCategory.ROUND_COUNT,
            RankingCategory.PRACTICE_TIME,
            RankingCategory.TRAINING_TIME,
            RankingCategory.PRACTICE_BALLS,
            RankingCategory.JOURNAL_COUNT,
        ]:
            return await self.calculate_activity_ranking_from_cache(
                group_id, category, period, min_sample_count,
                stats_cache=stats_cache, user_names=user_names
            )
        elif category == RankingCategory.HANDICAP_INDEX:
            return await self.calculate_handicap_ranking(
                group_id, period, min_sample_count,
                user_names=user_names
            )
        else:
            raise ValueError(f"Unsupported ranking category: {category}")

    async def calculate_all_rankings(
        self,
        group_id: str,
        period: RankingPeriod,
    ) -> List[GroupRanking]:
        """
        特定期間の全カテゴリのランキングを計算（キャッシュ活用・最適化版）

        Args:
            group_id: グループID
            period: 集計期間

        Returns:
            全ランキングのリスト
        """
        # グループメンバーを取得
        memberships = await self.membership_repo.list_by_group(group_id)
        # ランキング除外フラグがTrueのメンバーを除外
        user_ids = [m.user_id for m in memberships if not m.exclude_from_rankings]

        # 統計キャッシュとユーザー名を一度だけバッチ取得
        stats_cache = await self.stats_summary_repo.get_for_users_batch(user_ids)
        user_names = await self._get_user_names_batch(user_ids)

        rankings = []
        
        for category in RankingCategory:
            try:
                ranking = await self.calculate_ranking(
                    group_id, category, period,
                    stats_cache=stats_cache,
                    user_names=user_names
                )
                rankings.append(ranking)
            except Exception as e:
                # エラーが発生しても他のカテゴリの計算を続行
                print(f"Error calculating ranking for {category}: {e}")
                continue

        return rankings

    async def refresh_group_rankings(
        self,
        group_id: str,
    ) -> Dict[str, int]:
        """
        グループの全ランキングを再計算して保存

        Args:
            group_id: グループID

        Returns:
            計算されたランキング数の辞書（期間別）
        """
        result = {}

        for period in RankingPeriod:
            rankings = await self.calculate_all_rankings(group_id, period)
            
            # 各ランキングを保存
            for ranking in rankings:
                await self.ranking_repo.save_ranking(ranking)
            
            result[period.value] = len(rankings)

        return result
