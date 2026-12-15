"""
ラウンド・ストロークゲインド関連のリポジトリ
"""
from typing import Optional, List, Dict
from datetime import date, datetime, timezone
from decimal import Decimal

from google.cloud.firestore_v1 import Client as FirestoreClient

from app.models.rounds import (
    Round,
    RoundHole,
    Shot,
    StrokesGainedReference,
    UserSGStat,
    Visibility,
)
from app.models.stats import UserStatsSummary, UserStatsSummaryRound
from app.repositories.base import BaseRepository
from app.repositories.user_stats_summary import UserStatsSummaryRepository
from app.utils.firestore_names import collection_ref


DEFAULT_STATS_CACHE_LIMITS = (10, 20, 40)
MAX_STATS_HISTORY = 400


class RoundRepository(BaseRepository[Round]):
    """ラウンドリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "rounds", Round)
        self._stats_cache_repo = UserStatsSummaryRepository(db)

    async def list_by_user(
        self,
        user_id: str,
        limit: Optional[int] = None,
        offset: Optional[int] = None,
        visibility: Optional[Visibility] = None,
        status: Optional[str] = None,
    ) -> List[Round]:
        """
        ユーザーのラウンド一覧を取得

        Args:
            user_id: ユーザーID
            limit: 取得件数制限
            offset: オフセット
            visibility: 公開設定でフィルタ
            status: ステータスでフィルタ (draft, completed)

        Returns:
            ラウンドのリスト
        """
        filters = [("user_id", "==", user_id)]

        if visibility:
            filters.append(("visibility", "==", visibility.value))

        if status:
            filters.append(("status", "==", status))

        try:
            # Try to use Firestore native ordering if possible (supported by index)
            items = await self.list(
                filters=filters,
                order_by="-played_at",
                limit=limit,
                offset=offset,
            )
            return items
        except Exception as e:
            # Fallback for missing index: Fetch without order_by and sort locally
            # We only fallback if the error looks like an index requirement error
            from google.api_core.exceptions import FailedPrecondition
            if not isinstance(e, FailedPrecondition):
                # If it's not an index error, re-raise
                raise e

            # Log warning about missing index
            # Log info about missing index (Warning is too noisy for local dev)
            import logging
            logging.info(f"Firestore index missing for list_by_user. Falling back to manual sorting. Run 'firebase deploy --only firestore:indexes' to fix. Error: {e}")

            # Fetch all matching documents (within reason) and sort locally
            # Note: We don't apply limit/offset at DB level here if order is wrong
            raw_items = await self.list(filters=filters)
            
            # Sort in memory
            raw_items.sort(key=lambda r: r.played_at if r.played_at else datetime.min, reverse=True)
            
            # Apply limit and offset manually
            start = offset or 0
            if limit:
                return raw_items[start : start + limit]
            return raw_items[start:]

    async def list_by_users_batch(
        self,
        user_ids: List[str],
        status: Optional[str] = None,
    ) -> Dict[str, List[Round]]:
        """
        複数ユーザーのラウンドを一括取得（最適化版）

        Args:
            user_ids: ユーザーIDのリスト
            status: ステータスでフィルタ (draft, completed)

        Returns:
            ユーザーIDをキーとしたラウンドの辞書
        """
        if not user_ids:
            return {}

        # Firestoreは 'in' クエリで最大30件まで対応
        # 30件ずつバッチ処理
        all_rounds: Dict[str, List[Round]] = {uid: [] for uid in user_ids}
        
        for i in range(0, len(user_ids), 30):
            batch_user_ids = user_ids[i:i + 30]
            
            filters = [("user_id", "in", batch_user_ids)]
            if status:
                filters.append(("status", "==", status))
            
            # バッチ取得
            rounds = await self.list(filters=filters, order_by=None)
            
            # ユーザーごとに振り分け
            for round_data in rounds:
                if round_data.user_id in all_rounds:
                    all_rounds[round_data.user_id].append(round_data)
        
        # 各ユーザーのラウンドをplayed_at降順でソート
        def get_sort_key(r):
            if r.played_at is None:
                return datetime.min.replace(tzinfo=timezone.utc)
            if r.played_at.tzinfo is None:
                return r.played_at.replace(tzinfo=timezone.utc)
            return r.played_at.astimezone(timezone.utc)
        
        for user_id in all_rounds:
            all_rounds[user_id].sort(key=get_sort_key, reverse=True)
        
        return all_rounds

    async def list_by_course(
        self,
        course_id: str,
        limit: Optional[int] = None,
        visibility: Optional[Visibility] = None,
    ) -> List[Round]:
        """
        コースのラウンド一覧を取得

        Args:
            course_id: コースID
            limit: 取得件数制限
            visibility: 公開設定でフィルタ

        Returns:
            ラウンドのリスト
        """
        filters = [("course_id", "==", course_id)]

        if visibility:
            filters.append(("visibility", "==", visibility.value))

        return await self.list(
            filters=filters,
            order_by="-played_at",
            limit=limit,
        )

    async def list_by_date_range(
        self,
        user_id: str,
        start_date: date,
        end_date: date,
        include_in_stats_only: bool = False,
        status: Optional[str] = None,
    ) -> List[Round]:
        """
        日付範囲でラウンドを取得
        """
        # dateをdatetimeに変換（Firestoreはdatetimeを期待）
        # end_dateは日の終わりまで含める
        from datetime import datetime, timezone, time
        
        # タイムゾーンはUTCとして扱う（Firestoreの仕様に合わせて調整が必要な場合は変更）
        # アプリケーション全体でUTC保存、JST表示の前提とする
        start_datetime = datetime.combine(start_date, time.min)
        end_datetime = datetime.combine(end_date, time.max)
        
        filters = [
            ("user_id", "==", user_id),
            ("played_at", ">=", start_datetime),
            ("played_at", "<=", end_datetime),
        ]

        if status:
            filters.append(("status", "==", status))

        if include_in_stats_only:
            filters.append(("include_in_stats", "==", True))

        return await self.list(filters=filters, order_by="-played_at")

    async def list_by_users_and_date_range(
        self,
        user_ids: List[str],
        start_date: date,
        end_date: date,
        limit: int = 1000,
        status: Optional[str] = None,
    ) -> List[Round]:
        """
        複数ユーザーの日付範囲でのラウンドを取得（IN句使用、最大30人まで）
        """
        if not user_ids:
            return []

        # dateをdatetimeに変換
        from datetime import datetime, time
        start_datetime = datetime.combine(start_date, time.min)
        end_datetime = datetime.combine(end_date, time.max)
        
        filters = [
            ("user_id", "in", user_ids),
            ("played_at", ">=", start_datetime),
            ("played_at", "<=", end_datetime),
        ]

        if status:
            filters.append(("status", "==", status))
            
        return await self.list(filters=filters, order_by="-played_at", limit=limit)

    async def list_by_share_token(self, share_token: str) -> List[Round]:
        """
        共有トークンでラウンドを取得（additional_share_tokens も含めて検索）
        
        Args:
            share_token: 共有トークン
            
        Returns:
            ラウンドのリスト（通常は1件）
        """
        # まず share_token フィールドで検索
        filters = [("share_token", "==", share_token)]
        result = await self.list(filters=filters, limit=1)
        if result:
            return result
        
        # 見つからなければ additional_share_tokens 配列で検索
        filters = [("additional_share_tokens", "array_contains", share_token)]
        result = await self.list(filters=filters, limit=1)
        if result:
            return result
        
        return []

    async def get_user_stats(
        self,
        user_id: str,
        limit: Optional[int] = 10,
    ) -> dict:
        """
        ユーザーの統計情報を取得（キャッシュ優先）。
        """

        limit_value = limit or 10
        cache_key = str(limit_value)

        summary_cache = await self._stats_cache_repo.get_for_user(user_id)
        latest_round_ts = await self._get_latest_stats_timestamp(user_id)

        if self._needs_stats_refresh(summary_cache, latest_round_ts):
            await self.refresh_stats_cache(
                user_id,
                limits=list({*DEFAULT_STATS_CACHE_LIMITS, limit_value}),
            )
            summary_cache = await self._stats_cache_repo.get_for_user(user_id)

        if summary_cache:
            cached = summary_cache.stats_by_limit.get(cache_key)
            if cached:
                return cached

            if summary_cache.recent_rounds:
                computed = self._aggregate_from_entries(
                    summary_cache.recent_rounds[:limit_value]
                )
                await self._stats_cache_repo.upsert_limit_entry(user_id, cache_key, computed)
                return computed

        computed = await self.compute_user_stats(user_id, limit_value)
        await self._stats_cache_repo.upsert_limit_entry(user_id, cache_key, computed)
        return computed

    async def compute_user_stats(self, user_id: str, limit: Optional[int] = 10) -> dict:
        """最新のラウンドから統計を再計算する。"""

        rounds = await self.list_by_user(
            user_id,
            limit=limit,
            status="completed",
        )
        rounds = [r for r in rounds if r.include_in_stats]

        if not rounds:
            return self._empty_stats()

        entries = [self._round_to_summary_entry(r) for r in rounds]
        return self._aggregate_from_entries(entries)

    async def refresh_stats_cache(self, user_id: str, limits: Optional[List[int]] = None) -> None:
        """指定ユーザーの統計キャッシュを更新する。"""

        target_limits = sorted(set(limits or list(DEFAULT_STATS_CACHE_LIMITS)))
        if not target_limits:
            return

        fetch_limit = max(MAX_STATS_HISTORY, max(target_limits))
        rounds = await self.list_by_user(
            user_id,
            limit=fetch_limit,
            status="completed",
        )
        rounds = [r for r in rounds if r.include_in_stats]
        entries = [self._round_to_summary_entry(r) for r in rounds]

        summary_cache = await self._stats_cache_repo.get_for_user(user_id)
        stats_by_limit = summary_cache.stats_by_limit.copy() if summary_cache else {}

        for limit_value in target_limits:
            key = str(limit_value)
            stats_by_limit[key] = self._aggregate_from_entries(entries[:limit_value])

        payload = {
            "stats_by_limit": stats_by_limit,
            "recent_rounds": [entry.model_dump() for entry in entries[:MAX_STATS_HISTORY]],
        }

        if summary_cache:
            await self._stats_cache_repo.update(user_id, payload)
        else:
            model = UserStatsSummary(
                id=user_id,
                user_id=user_id,
                stats_by_limit=stats_by_limit,
                recent_rounds=entries[:MAX_STATS_HISTORY],
            )
            await self._stats_cache_repo.create(model, document_id=user_id)

    @staticmethod
    def _empty_stats() -> dict:
        return {
            "rounds_count": 0,
            "avg_score": None,
            "avg_to_par": None,
            "avg_putts": None,
            "avg_sg_total": None,
            "avg_sg_off_tee": None,
            "avg_sg_approach": None,
            "avg_sg_around_green": None,
            "avg_sg_putting": None,
        }

    @staticmethod
    def _round_to_summary_entry(round_obj: Round) -> UserStatsSummaryRound:
        def _to_float(value: Optional[Decimal]) -> Optional[float]:
            if value is None:
                return None
            return float(value)

        fallback_id = round_obj.id
        if not fallback_id:
            timestamp = round_obj.played_at.isoformat() if round_obj.played_at else "unknown"
            fallback_id = f"pending-{round_obj.user_id}-{timestamp}"

        return UserStatsSummaryRound(
            round_id=fallback_id,
            played_at=round_obj.played_at,
            holes_played=round_obj.holes_played,
            total_strokes=round_obj.total_strokes if round_obj.total_strokes != 0 else None,
            to_par=round_obj.to_par,
            putts=round_obj.putts if round_obj.putts != 0 else None,
            sg_total=_to_float(round_obj.sg_total),
            sg_off_tee=_to_float(round_obj.sg_off_tee),
            sg_approach=_to_float(round_obj.sg_approach),
            sg_around_green=_to_float(round_obj.sg_around_green),
            sg_putting=_to_float(round_obj.sg_putting),
            front_nine_strokes=round_obj.front_nine_strokes if hasattr(round_obj, 'front_nine_strokes') else None,
            back_nine_strokes=round_obj.back_nine_strokes if hasattr(round_obj, 'back_nine_strokes') else None,
        )

    def _aggregate_from_entries(
        self, entries: List[UserStatsSummaryRound]
    ) -> Dict[str, Optional[float]]:
        """
        統計サマリーを集計する。
        
        注意: 
        - スコア統計（平均スコア、平均パット）は18ホールのラウンドのみ対象
        - SG統計はPGA方式: 全SGの合計 ÷ ラウンド数（9Hは0.5Rとしてカウント）
        """
        if not entries:
            return self._empty_stats()

        # 全エントリ数（SG統計用）
        total_count = len(entries)
        
        # 18ホールのエントリのみ（スコア統計用）
        full_round_entries = [
            e for e in entries 
            if e.holes_played is None or e.holes_played >= 18
        ]

        def avg(selector, target_entries: List[UserStatsSummaryRound]):
            values = []
            for entry in target_entries:
                value = selector(entry)
                if value is not None:
                    values.append(value)
            if not values:
                return None
            return sum(values) / len(values)

        # PGA方式のSG平均計算: 全SGの合計 ÷ ラウンド数（9H=0.5R, 18H=1.0R）
        def avg_sg_pga_style(selector):
            total_sg = 0.0
            total_round_units = 0.0
            for entry in entries:
                value = selector(entry)
                if value is not None:
                    # ラウンド単位を計算（18H=1.0, 9H=0.5）
                    holes_played = entry.holes_played or 18
                    round_unit = 1.0 if holes_played >= 18 else 0.5
                    total_sg += value
                    total_round_units += round_unit
            
            if total_round_units == 0:
                return None
            return total_sg / total_round_units

        return {
            "rounds_count": total_count,
            # スコア統計は18ホールのラウンドのみを対象
            "avg_score": avg(lambda entry: entry.total_strokes, full_round_entries),
            "avg_to_par": avg(lambda entry: entry.to_par, full_round_entries),
            "avg_putts": avg(lambda entry: entry.putts, full_round_entries),
            # SG統計はPGA方式（ラウンド単位での平均）
            "avg_sg_total": avg_sg_pga_style(lambda entry: entry.sg_total),
            "avg_sg_off_tee": avg_sg_pga_style(lambda entry: entry.sg_off_tee),
            "avg_sg_approach": avg_sg_pga_style(lambda entry: entry.sg_approach),
            "avg_sg_around_green": avg_sg_pga_style(lambda entry: entry.sg_around_green),
            "avg_sg_putting": avg_sg_pga_style(lambda entry: entry.sg_putting),
        }

    async def _get_latest_stats_timestamp(self, user_id: str) -> Optional[datetime]:
        """統計に反映すべき直近のラウンド更新日時を取得"""

        # 全ラウンドを取得して、更新日時が最新のものを探す
        # list_by_userは内部で全件取得しているので、ここでlimitを指定してもFirestoreの読み取り数は変わらない
        # 古いラウンドが更新された場合も検知できるように、limit=Noneで全件チェックする
        rounds = await self.list_by_user(
            user_id,
            limit=None,
            status="completed",
        )
        eligible = [r for r in rounds if r.include_in_stats]
        if not eligible:
            return None

        def _ts(round_obj: Round) -> Optional[datetime]:
            return round_obj.updated_at or round_obj.played_at

        # 更新日時で降順ソートして最新を取得
        eligible.sort(key=lambda r: _ts(r) or datetime.min, reverse=True)
        return _ts(eligible[0])

    @staticmethod
    def _needs_stats_refresh(
        summary_cache: Optional[UserStatsSummary],
        latest_round_ts: Optional[datetime],
    ) -> bool:
        if summary_cache is None:
            return True
        if latest_round_ts and summary_cache.updated_at < latest_round_ts:
            return True
        return False


class RoundHoleRepository(BaseRepository[RoundHole]):
    """
    ラウンドホールリポジトリ
    
    注意: このクラスは後方互換性のために残されていますが、
    新しいコードでは RoundHolesRepository (バッチ版) を使用してください。
    1ラウンド = 1ドキュメント の構造でパフォーマンスが向上します。
    """

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "round_holes_legacy", RoundHole)
        # バッチ版のリポジトリを初期化
        from app.repositories.round_holes import RoundHolesRepository
        self.batch_repo = RoundHolesRepository(db)

    async def list_by_round(self, round_id: str) -> List[RoundHole]:
        """
        ラウンドのホール一覧を取得（バッチ版を使用）

        Args:
            round_id: ラウンドID

        Returns:
            ホールのリスト
        """
        return await self.batch_repo.get_round_holes(round_id)

    async def list_by_round_optimized(self, round_id: str) -> List[RoundHole]:
        """
        ラウンドのホール一覧を取得（最適化版）
        インデックスを使用してO(logN)での参照を実現

        Args:
            round_id: ラウンドID

        Returns:
            ホールのリスト
        """
        from google.cloud.firestore_v1.base_query import FieldFilter
        
        collection = self._get_collection()
        query = collection.where(filter=FieldFilter("round_id", "==", round_id))
        
        docs = await query.stream()
        holes = []
        for doc in docs:
            holes.append(RoundHole(**doc.to_dict()))
        
        # hole_numberでソート
        holes.sort(key=lambda h: h.hole_number)
        return holes

    async def delete_by_round(self, round_id: str) -> int:
        """
        ラウンドの全ホールを削除（バッチ版を使用）

        Args:
            round_id: ラウンドID

        Returns:
            削除されたホール数
        """
        # 削除前にホール数を取得
        holes = await self.batch_repo.get_round_holes(round_id)
        count = len(holes)
        
        # バッチ削除
        await self.batch_repo.delete_round_holes(round_id)
        
        return count


class ShotRepository(BaseRepository[Shot]):
    """ショットリポジトリ（レガシー対応）"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "shots", Shot)
        # 新しいバッチ対応リポジトリも初期化
        from app.repositories.round_shots import RoundShotsRepository
        self.round_shots_repo = RoundShotsRepository(db)

    async def list_by_round(self, round_id: str) -> List[Shot]:
        """
        ラウンドのショット一覧を取得

        Args:
            round_id: ラウンドID

        Returns:
            ショットのリスト
        """
        # Firestoreインデックスを避けるため、order_byなしで取得してPythonでソート
        shots = await self.list(
            filters=[("round_id", "==", round_id)],
        )
        # hole_numberでソート
        shots.sort(key=lambda s: (s.hole_number, s.shot_number))
        return shots

    async def list_by_round_optimized(self, round_id: str) -> List[Shot]:
        """
        ラウンドのショット一覧を取得（最適化版）
        インデックスを使用してO(logN)での参照を実現

        Args:
            round_id: ラウンドID

        Returns:
            ショットのリスト
        """
        from google.cloud.firestore_v1.base_query import FieldFilter
        
        collection = self._get_collection()
        query = collection.where(filter=FieldFilter("round_id", "==", round_id))
        
        docs = await query.stream()
        shots = []
        for doc in docs:
            shots.append(Shot(**doc.to_dict()))
        
        # hole_number, shot_numberでソート
        shots.sort(key=lambda s: (s.hole_number, s.shot_number))
        return shots

    async def list_by_hole(self, round_id: str, hole_number: int) -> List[Shot]:
        """
        ホールのショット一覧を取得

        Args:
            round_id: ラウンドID
            hole_number: ホール番号

        Returns:
            ショットのリスト
        """
        # Firestoreインデックスを避けるため、order_byなしで取得してPythonでソート
        shots = await self.list(
            filters=[
                ("round_id", "==", round_id),
                ("hole_number", "==", hole_number),
            ],
        )
        # shot_numberでソート
        shots.sort(key=lambda s: s.shot_number)
        return shots

    async def list_by_hole_optimized(self, round_id: str, hole_number: int) -> List[Shot]:
        """
        ホールのショット一覧を取得（最適化版）
        インデックスを使用してO(logN)での参照を実現

        Args:
            round_id: ラウンドID
            hole_number: ホール番号

        Returns:
            ショットのリスト
        """
        from google.cloud.firestore_v1.base_query import FieldFilter
        
        collection = self._get_collection()
        query = collection.where(
            filter=FieldFilter("round_id", "==", round_id)
        ).where(
            filter=FieldFilter("hole_number", "==", hole_number)
        )
        
        docs = await query.stream()
        shots = []
        for doc in docs:
            shots.append(Shot(**doc.to_dict()))
        
        # shot_numberでソート
        shots.sort(key=lambda s: s.shot_number)
        return shots

    async def delete_by_round(self, round_id: str) -> int:
        """
        ラウンドの全ショットを削除（バッチ処理で高速化）

        Args:
            round_id: ラウンドID

        Returns:
            削除されたショット数
        """
        import asyncio
        from concurrent.futures import ThreadPoolExecutor

        # インデックスを避けるためorder_byなしでリストを取得
        shots = await self.list(
            filters=[("round_id", "==", round_id)],
        )

        if not shots:
            return 0

        def _batch_delete():
            """Firestoreバッチ削除（同期処理）"""
            batch = self.db.batch()
            count = 0

            for shot in shots:
                doc_ref = self._get_collection().document(shot.id)
                batch.delete(doc_ref)
                count += 1

                # 500件ごとにコミット（Firestoreの制限）
                if count % 500 == 0:
                    batch.commit()
                    batch = self.db.batch()

            # 残りをコミット
            if count % 500 != 0:
                batch.commit()

            return count

        # 非同期で実行
        loop = asyncio.get_event_loop()
        with ThreadPoolExecutor() as executor:
            count = await loop.run_in_executor(executor, _batch_delete)

        return count


class StrokesGainedReferenceRepository(BaseRepository[StrokesGainedReference]):
    """ストロークゲインド参照値リポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "strokes_gained_references", StrokesGainedReference)

    async def get_expected_strokes(
        self,
        lie: str,
        distance: Decimal,
        unit: str = "yds",
    ) -> Optional[Decimal]:
        """
        期待打数を取得

        Args:
            lie: ライの種類
            distance: 距離
            unit: 距離の単位

        Returns:
            期待打数、見つからない場合None
        """
        # 最も近い距離の参照値を検索
        refs = await self.list(
            filters=[
                ("lie", "==", lie),
                ("unit", "==", unit),
            ],
            order_by="distance",
        )

        if not refs:
            return None

        # 線形補間または最近傍
        # 簡易実装: 最も近い距離の値を返す
        closest_ref = min(refs, key=lambda r: abs(float(r.distance) - float(distance)))
        return closest_ref.expected_strokes

    async def list_by_lie(self, lie: str, unit: str = "yds") -> List[StrokesGainedReference]:
        """
        ライの種類で参照値一覧を取得

        Args:
            lie: ライの種類
            unit: 距離の単位

        Returns:
            参照値のリスト
        """
        return await self.list(
            filters=[
                ("lie", "==", lie),
                ("unit", "==", unit),
            ],
            order_by="distance",
        )


class UserSGStatRepository(BaseRepository[UserSGStat]):
    """ユーザーSG統計リポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "user_sg_stats", UserSGStat)

    async def list_by_user(
        self,
        user_id: str,
        category: Optional[str] = None,
        lie: Optional[str] = None,
    ) -> List[UserSGStat]:
        """
        ユーザーのSG統計一覧を取得

        Args:
            user_id: ユーザーID
            category: カテゴリでフィルタ (shot, putt)
            lie: ライでフィルタ

        Returns:
            SG統計のリスト
        """
        filters = [("user_id", "==", user_id)]

        if category:
            filters.append(("category", "==", category))

        if lie:
            filters.append(("lie", "==", lie))

        return await self.list(
            filters=filters,
            order_by="range_start",
        )

    async def get_or_create_stat(
        self,
        user_id: str,
        category: str,
        lie: str,
        range_start: Decimal,
        range_end: Optional[Decimal],
        label: str,
        unit: str = "yds",
    ) -> UserSGStat:
        """
        SG統計を取得、存在しない場合作成

        Args:
            user_id: ユーザーID
            category: カテゴリ
            lie: ライ
            range_start: 距離範囲開始
            range_end: 距離範囲終了
            label: ラベル
            unit: 距離の単位

        Returns:
            SG統計
        """
        # 既存の統計を検索
        filters = [
            ("user_id", "==", user_id),
            ("category", "==", category),
            ("lie", "==", lie),
            ("range_start", "==", range_start),
            ("unit", "==", unit),
        ]

        if range_end is not None:
            filters.append(("range_end", "==", range_end))

        existing = await self.list(filters=filters, limit=1)

        if existing:
            return existing[0]

        # 新規作成
        stat = UserSGStat(
            user_id=user_id,
            category=category,
            lie=lie,
            range_start=range_start,
            range_end=range_end,
            label=label,
            unit=unit,
        )
        return await self.create(stat)

    async def update_stat(
        self,
        stat_id: str,
        sg_value: Decimal,
    ) -> Optional[UserSGStat]:
        """
        SG統計を更新

        Args:
            stat_id: 統計ID
            sg_value: 新しいSG値

        Returns:
            更新された統計
        """
        stat = await self.get(stat_id)
        if not stat:
            return None

        new_total = stat.sg_total + sg_value
        new_count = stat.sample_count + 1
        new_average = new_total / new_count if new_count > 0 else Decimal("0")

        return await self.update(
            stat_id,
            {
                "sg_total": new_total,
                "sample_count": new_count,
                "sg_average": new_average,
            },
        )

    # 新しいバッチ対応メソッド
    async def list_by_round_batch(self, round_id: str) -> List[Shot]:
        """
        ラウンドのショット一覧を取得（バッチ対応版）
        
        Args:
            round_id: ラウンドID
            
        Returns:
            ショットのリスト
        """
        return await self.round_shots_repo.get_round_shots(round_id)
    
    async def list_by_hole_batch(self, round_id: str, hole_number: int) -> List[Shot]:
        """
        ホールのショット一覧を取得（バッチ対応版）
        
        Args:
            round_id: ラウンドID
            hole_number: ホール番号
            
        Returns:
            ショットのリスト
        """
        return await self.round_shots_repo.get_hole_shots(round_id, hole_number)
    
    async def save_round_shots_batch(self, round_id: str, shots: List[Shot]) -> bool:
        """
        ラウンドの全ショットを保存（バッチ操作）
        
        Args:
            round_id: ラウンドID
            shots: ショットのリスト
            
        Returns:
            成功した場合True
        """
        return await self.round_shots_repo.save_round_shots(round_id, shots)
    
    async def add_shot_batch(self, round_id: str, shot: Shot) -> bool:
        """
        ショットを追加（バッチ対応版）
        
        Args:
            round_id: ラウンドID
            shot: 追加するショット
            
        Returns:
            成功した場合True
        """
        return await self.round_shots_repo.add_shot(round_id, shot)
    
    async def update_shot_batch(self, round_id: str, shot: Shot) -> bool:
        """
        ショットを更新（バッチ対応版）
        
        Args:
            round_id: ラウンドID
            shot: 更新するショット
            
        Returns:
            成功した場合True
        """
        return await self.round_shots_repo.update_shot(round_id, shot)
    
    async def delete_shot_batch(self, round_id: str, hole_number: int, shot_number: int) -> bool:
        """
        ショットを削除（バッチ対応版）
        
        Args:
            round_id: ラウンドID
            hole_number: ホール番号
            shot_number: ショット番号
            
        Returns:
            成功した場合True
        """
        return await self.round_shots_repo.delete_shot(round_id, hole_number, shot_number)
    
    async def get_rounds_with_shots_batch(self, round_ids: List[str]) -> Dict[str, List[Shot]]:
        """
        複数のラウンドのショットを一括取得（バッチ対応版）
        
        Args:
            round_ids: ラウンドIDのリスト
            
        Returns:
            ラウンドIDをキーとしたショットの辞書
        """
        return await self.round_shots_repo.get_rounds_with_shots(round_ids)
