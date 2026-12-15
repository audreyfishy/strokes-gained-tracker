"""グループ比較機能のサービス"""
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Dict, List, Optional, Set

from google.cloud import firestore
from google.api_core.exceptions import FailedPrecondition

from app.models.groups import (
    ComparisonPeriod,
    SGComparisonEntry,
    RoundComparisonEntry,
    ActivityComparisonEntry,
)
from app.models.rounds import Round
from app.models.journals import JournalEntry
from app.models.training import TrainingSession
from app.models.stats import UserStatsSummaryRound
from app.repositories.rounds import RoundRepository
from app.repositories.round_holes import RoundHolesRepository
from app.repositories.journals import JournalEntryRepository
from app.repositories.training_sessions import TrainingSessionRepository
from app.repositories.user_stats_summary import UserStatsSummaryRepository
from app.repositories.users import UserRepository


@dataclass
class RoundMetrics:
    """ユーザー単位のラウンド統計"""

    round_count: int = 0
    average_score: Optional[float] = None
    best_score: Optional[int] = None
    average_putts: Optional[float] = None
    average_sg_total: Optional[float] = None
    average_sg_off_tee: Optional[float] = None
    average_sg_approach: Optional[float] = None
    average_sg_around_green: Optional[float] = None
    average_sg_putting: Optional[float] = None
    fairway_hit_rate: Optional[float] = None
    gir_rate: Optional[float] = None
    best_sg_total: Optional[float] = None
    best_sg_round_at: Optional[datetime] = None
    last_round_at: Optional[datetime] = None


class ComparisonService:
    """比較機能サービス"""

    def __init__(self, db: firestore.Client, environment: str = "dev"):
        self.db = db
        self.env = environment
        self.round_repo = RoundRepository(db)
        self.round_holes_repo = RoundHolesRepository(db)
        self.journal_repo = JournalEntryRepository(db)
        self.training_repo = TrainingSessionRepository(db)
        self.stats_summary_repo = UserStatsSummaryRepository(db)
        self.user_repo = UserRepository(db)
        self._user_name_cache: Dict[str, str] = {}

    def _get_period_date_range(self, period: str) -> tuple[Optional[datetime], Optional[datetime]]:
        """期間から(開始日, 終了日)を計算"""
        now = datetime.utcnow()
        period_value = str(period).strip()

        if period_value == "last_month" or period_value == ComparisonPeriod.LAST_MONTH:
            return now - timedelta(days=30), None
        if period_value == "last_3_months" or period_value == ComparisonPeriod.LAST_3_MONTHS:
            return now - timedelta(days=90), None
        if period_value == "last_6_months" or period_value == ComparisonPeriod.LAST_6_MONTHS:
            return now - timedelta(days=180), None
        if period_value == "last_year" or period_value == ComparisonPeriod.LAST_YEAR:
            return now - timedelta(days=365), None
        
        # 年指定 (e.g. "2024", "2025", "2026", "2026年")
        normalized_year = period_value[:-1] if period_value.endswith("年") else period_value
        if normalized_year.isdigit() and len(normalized_year) == 4:
            year = int(normalized_year)
            return datetime(year, 1, 1), datetime(year, 12, 31, 23, 59, 59)
            
        # カスタム指定 (e.g. "custom:2024-01-01:2024-12-31")
        if period_value.startswith("custom:"):
            parts = period_value.split(":")
            if len(parts) == 3:
                try:
                    start_date = datetime.strptime(parts[1], "%Y-%m-%d")
                    end_date = datetime.strptime(parts[2], "%Y-%m-%d")
                    end_date = end_date.replace(hour=23, minute=59, second=59)
                    return start_date, end_date
                except ValueError:
                    pass
        return None, None

    @staticmethod
    def _safe_average(values: List[float]) -> Optional[float]:
        return sum(values) / len(values) if values else None

    @staticmethod
    def _safe_average_pga_style(values: List[tuple]) -> Optional[float]:
        """PGA方式のSG平均: 全SGの合計 ÷ ラウンド数（9H=0.5R, 18H=1.0R）"""
        if not values:
            return None
        total_sg = sum(sg for sg, _ in values)
        total_round_units = sum(round_unit for _, round_unit in values)
        if total_round_units == 0:
            return None
        return total_sg / total_round_units

    @staticmethod
    def _round_value(value: Optional[float], digits: int = 2) -> Optional[float]:
        if value is None:
            return None
        return round(value, digits)

    async def _get_user_display_name(self, user_id: str) -> str:
        if user_id in self._user_name_cache:
            return self._user_name_cache[user_id]

        user = await self.user_repo.get(user_id)
        name = (user.display_name or user.email or user_id) if user else user_id
        self._user_name_cache[user_id] = name
        return name

    async def _get_rounds_for_period(
        self,
        user_id: str,
        start_date: Optional[datetime],
        end_date: Optional[datetime] = None,
    ) -> List[Round]:
        if start_date or end_date:
            start_d = start_date.date() if start_date else date(2000, 1, 1)
            end_d = end_date.date() if end_date else datetime.utcnow().date()
            try:
                rounds = await self.round_repo.list_by_date_range(
                    user_id,
                    start_d,
                    end_d,
                    include_in_stats_only=True,
                )
            except FailedPrecondition:
                # 複合インデックス未作成時のフォールバック
                # completedラウンドを取得し、Python側で日付とinclude_in_statsを絞り込む
                fallback_rounds = await self.round_repo.list_by_user(user_id, status="completed")
                rounds = [
                    round_obj
                    for round_obj in fallback_rounds
                    if round_obj.include_in_stats
                    and round_obj.played_at
                    and start_d <= round_obj.played_at.date() <= end_d
                ]
        else:
            rounds = await self.round_repo.list_by_user(user_id, status="completed")

        return [round_obj for round_obj in rounds if round_obj.include_in_stats]

    async def _aggregate_round_metrics(
        self,
        user_id: str,
        start_date: Optional[datetime],
        end_date: Optional[datetime] = None,
        include_hole_metrics: bool = True,
    ) -> RoundMetrics:
        """
        ラウンド統計を集計する。
        
        注意: 
        - スコア統計（平均スコア、ベストスコア、平均パット）は18ホールのラウンドのみ対象
        - SG統計はPGA方式: 全SGの合計 ÷ ラウンド数（9H=0.5R, 18H=1.0R）
        """
        rounds = await self._get_rounds_for_period(user_id, start_date, end_date)
        if not rounds:
            return RoundMetrics()

        scores: List[int] = []
        putts: List[int] = []
        # PGA方式用: (SG値, ラウンド単位)のタプルのリスト
        sg_total: List[tuple] = []
        sg_off_tee: List[tuple] = []
        sg_approach: List[tuple] = []
        sg_around_green: List[tuple] = []
        sg_putting: List[tuple] = []

        best_score: Optional[int] = None
        best_sg_total: Optional[float] = None
        best_sg_round_at: Optional[datetime] = None
        last_round_at: Optional[datetime] = None
        fairway_hits = 0
        fairway_opportunities = 0
        gir_hits = 0
        gir_opportunities = 0

        for round_obj in rounds:
            if round_obj.played_at:
                if last_round_at is None or round_obj.played_at > last_round_at:
                    last_round_at = round_obj.played_at

            # ホール数を確認（18ホール以上のみスコア統計に含める）
            holes_played = round_obj.holes_played or 0
            is_full_round = holes_played >= 18

            # スコア統計は18ホールのラウンドのみ
            if is_full_round:
                if round_obj.total_strokes and round_obj.total_strokes > 0:
                    scores.append(round_obj.total_strokes)
                    if best_score is None or round_obj.total_strokes < best_score:
                        best_score = round_obj.total_strokes

                if round_obj.putts and round_obj.putts > 0:
                    putts.append(round_obj.putts)

            # SG統計はPGA方式: 全SGの合計 ÷ ラウンド数（9H=0.5R, 18H=1.0R）
            def append_stat_weighted(value: Optional[float], bucket: List[tuple], holes: int) -> None:
                if value is not None:
                    # ラウンド単位を計算（18H=1.0, 9H=0.5）
                    round_unit = 1.0 if holes >= 18 else 0.5
                    bucket.append((float(value), round_unit))

            append_stat_weighted(round_obj.sg_total, sg_total, holes_played)
            append_stat_weighted(round_obj.sg_off_tee, sg_off_tee, holes_played)
            append_stat_weighted(round_obj.sg_approach, sg_approach, holes_played)
            append_stat_weighted(round_obj.sg_around_green, sg_around_green, holes_played)
            append_stat_weighted(round_obj.sg_putting, sg_putting, holes_played)

            sg_value = float(round_obj.sg_total) if round_obj.sg_total is not None else None
            if sg_value is not None:
                if best_sg_total is None or sg_value > best_sg_total:
                    best_sg_total = sg_value
                    best_sg_round_at = round_obj.played_at

            if include_hole_metrics and round_obj.id:
                holes = await self.round_holes_repo.get_round_holes(round_obj.id)
                for hole in holes:
                    if hole.fairway_hit is not None:
                        fairway_opportunities += 1
                        if hole.fairway_hit:
                            fairway_hits += 1
                    if hole.green_in_regulation is not None:
                        gir_opportunities += 1
                        if hole.green_in_regulation:
                            gir_hits += 1

        return RoundMetrics(
            round_count=len(rounds),
            average_score=self._safe_average(scores),
            best_score=best_score,
            average_putts=self._safe_average(putts),
            average_sg_total=self._safe_average_pga_style(sg_total),
            average_sg_off_tee=self._safe_average_pga_style(sg_off_tee),
            average_sg_approach=self._safe_average_pga_style(sg_approach),
            average_sg_around_green=self._safe_average_pga_style(sg_around_green),
            average_sg_putting=self._safe_average_pga_style(sg_putting),
            fairway_hit_rate=(fairway_hits / fairway_opportunities * 100)
            if fairway_opportunities
            else None,
            gir_rate=(gir_hits / gir_opportunities * 100) if gir_opportunities else None,
            best_sg_total=best_sg_total,
            best_sg_round_at=best_sg_round_at,
            last_round_at=last_round_at,
        )

    def _aggregate_round_metrics_from_summary_entries(
        self,
        entries: List[UserStatsSummaryRound],
        start_date: Optional[datetime],
        end_date: Optional[datetime],
    ) -> Optional[RoundMetrics]:
        """stats_summaryのrecent_roundsからラウンド統計を作成（高速経路）。

        期間の開始日より古いデータしか保持していない場合は None を返し、
        呼び出し側で通常クエリへフォールバックする。
        """
        if not entries:
            return RoundMetrics()

        from datetime import timezone
        
        cmp_start_date = start_date
        cmp_end_date = end_date

        played_entries = [entry for entry in entries if entry.played_at]
        if cmp_start_date and played_entries:
            oldest_played_at = min(entry.played_at for entry in played_entries)
            
            # タイムゾーンの調整
            if oldest_played_at.tzinfo is not None and cmp_start_date.tzinfo is None:
                cmp_start_date = cmp_start_date.replace(tzinfo=timezone.utc)
            if cmp_end_date and oldest_played_at.tzinfo is not None and cmp_end_date.tzinfo is None:
                cmp_end_date = cmp_end_date.replace(tzinfo=timezone.utc)

            # キャッシュが開始日をカバーしていない可能性がある場合は正確性優先でフォールバック
            if oldest_played_at > cmp_start_date:
                return None

        filtered: List[UserStatsSummaryRound] = []
        for entry in entries:
            if not entry.played_at:
                continue
            
            played_at = entry.played_at
            
            # ループ前のcmp_start_date/end_dateのtzinfoがplayed_atと異なる場合の対応処理
            _sd = cmp_start_date
            _ed = cmp_end_date
            if played_at.tzinfo is not None:
                if _sd and _sd.tzinfo is None:
                    _sd = _sd.replace(tzinfo=timezone.utc)
                if _ed and _ed.tzinfo is None:
                    _ed = _ed.replace(tzinfo=timezone.utc)
            elif played_at.tzinfo is None:
                if _sd and _sd.tzinfo is not None:
                    _sd = _sd.replace(tzinfo=None)
                if _ed and _ed.tzinfo is not None:
                    _ed = _ed.replace(tzinfo=None)
            
            if _sd and played_at < _sd:
                continue
            if _ed and played_at > _ed:
                continue
            filtered.append(entry)

        if not filtered:
            return RoundMetrics()

        scores: List[int] = []
        putts: List[int] = []
        sg_total: List[tuple] = []
        sg_off_tee: List[tuple] = []
        sg_approach: List[tuple] = []
        sg_around_green: List[tuple] = []
        sg_putting: List[tuple] = []

        best_score: Optional[int] = None
        best_sg_total: Optional[float] = None
        best_sg_round_at: Optional[datetime] = None
        last_round_at: Optional[datetime] = None

        for entry in filtered:
            played_at = entry.played_at
            holes_played = entry.holes_played or 0
            is_full_round = holes_played >= 18

            if last_round_at is None or played_at > last_round_at:
                last_round_at = played_at

            if is_full_round:
                if entry.total_strokes and entry.total_strokes > 0:
                    scores.append(entry.total_strokes)
                    if best_score is None or entry.total_strokes < best_score:
                        best_score = entry.total_strokes

                if entry.putts and entry.putts > 0:
                    putts.append(entry.putts)

            def append_stat_weighted(value: Optional[float], bucket: List[tuple], holes: int) -> None:
                if value is not None:
                    round_unit = 1.0 if holes >= 18 else 0.5
                    bucket.append((float(value), round_unit))

            append_stat_weighted(entry.sg_total, sg_total, holes_played)
            append_stat_weighted(entry.sg_off_tee, sg_off_tee, holes_played)
            append_stat_weighted(entry.sg_approach, sg_approach, holes_played)
            append_stat_weighted(entry.sg_around_green, sg_around_green, holes_played)
            append_stat_weighted(entry.sg_putting, sg_putting, holes_played)

            if entry.sg_total is not None:
                sg_value = float(entry.sg_total)
                if best_sg_total is None or sg_value > best_sg_total:
                    best_sg_total = sg_value
                    best_sg_round_at = played_at

        return RoundMetrics(
            round_count=len(filtered),
            average_score=self._safe_average(scores),
            best_score=best_score,
            average_putts=self._safe_average(putts),
            average_sg_total=self._safe_average_pga_style(sg_total),
            average_sg_off_tee=self._safe_average_pga_style(sg_off_tee),
            average_sg_approach=self._safe_average_pga_style(sg_approach),
            average_sg_around_green=self._safe_average_pga_style(sg_around_green),
            average_sg_putting=self._safe_average_pga_style(sg_putting),
            # ホール単位情報はsummaryに持たないため計算しない
            fairway_hit_rate=None,
            gir_rate=None,
            best_sg_total=best_sg_total,
            best_sg_round_at=best_sg_round_at,
            last_round_at=last_round_at,
        )

    async def _fetch_journal_entries(
        self,
        user_id: str,
        start_date: Optional[datetime],
        end_date: Optional[datetime] = None,
    ) -> List[JournalEntry]:
        if start_date or end_date:
            start_d = start_date.date() if start_date else datetime.min.date()
            end_d = end_date.date() if end_date else datetime.utcnow().date()
            try:
                return await self.journal_repo.list_by_date_range(
                    user_id,
                    start_d,
                    end_d,
                )
            except FailedPrecondition:
                fallback_entries = await self.journal_repo.list_by_user(user_id)
                return [
                    entry
                    for entry in fallback_entries
                    if start_d <= entry.entry_date <= end_d
                ]
        return await self.journal_repo.list_by_user(user_id)

    async def _fetch_training_sessions(
        self,
        user_id: str,
        start_date: Optional[datetime],
        end_date: Optional[datetime] = None,
    ) -> List[TrainingSession]:
        start = start_date.date().isoformat() if start_date else None
        end = end_date.date().isoformat() if end_date else datetime.utcnow().date().isoformat()
        try:
            return await self.training_repo.list_by_user(
                user_id,
                start_date=start,
                end_date=end,
            )
        except FailedPrecondition:
            fallback_sessions = await self.training_repo.list_by_user(user_id)
            return [
                session
                for session in fallback_sessions
                if (not start or session.session_date >= start)
                and (not end or session.session_date <= end)
            ]

    def _estimate_period_days(
        self,
        start_date: Optional[datetime],
        end_date: date,
        activity_dates: Set[date],
    ) -> int:
        if start_date:
            return max(1, (end_date - start_date.date()).days + 1)
        if activity_dates:
            return max(1, (max(activity_dates) - min(activity_dates)).days + 1)
        return 7

    def _calculate_streak(self, activity_dates: Set[date]) -> int:
        if not activity_dates:
            return 0

        sorted_dates = sorted(activity_dates, reverse=True)
        streak = 0
        previous: Optional[date] = None

        for current in sorted_dates:
            if previous is None:
                streak = 1
                previous = current
                continue

            if previous == current:
                continue

            if (previous - current).days == 1:
                streak += 1
                previous = current
            else:
                break

        return streak

    async def compare_sg_stats(
        self,
        group_id: str,
        user_ids: List[str],
        period: str = 'all_time',
        lie_type: Optional[str] = None,
    ) -> List[SGComparisonEntry]:
        """SG統計の比較"""

        start_date, end_date = self._get_period_date_range(period)
        results: List[SGComparisonEntry] = []
        summary_map = await self.stats_summary_repo.get_for_users_batch(user_ids)

        for user_id in user_ids:
            username = await self._get_user_display_name(user_id)
            metrics: Optional[RoundMetrics] = None

            # all_timeはrecent_roundsのみでは不足しうるため従来計算を維持
            if start_date is not None:
                summary = summary_map.get(user_id)
                if not summary or not summary.recent_rounds:
                    # 既存ユーザーのキャッシュ未作成ケースを即時ウォームアップ
                    await self.round_repo.refresh_stats_cache(user_id)
                    summary = await self.stats_summary_repo.get_for_user(user_id)
                if summary and summary.recent_rounds:
                    metrics = self._aggregate_round_metrics_from_summary_entries(
                        summary.recent_rounds,
                        start_date,
                        end_date,
                    )

            if metrics is None:
                metrics = await self._aggregate_round_metrics(
                    user_id,
                    start_date,
                    end_date,
                    include_hole_metrics=False,
                )

            results.append(
                SGComparisonEntry(
                    user_id=user_id,
                    username=username,
                    round_count=metrics.round_count,
                    average_sg_total=self._round_value(metrics.average_sg_total),
                    average_sg_off_tee=self._round_value(metrics.average_sg_off_tee),
                    average_sg_approach=self._round_value(metrics.average_sg_approach),
                    average_sg_around_green=self._round_value(metrics.average_sg_around_green),
                    average_sg_putting=self._round_value(metrics.average_sg_putting),
                    best_round_sg_total=self._round_value(metrics.best_sg_total),
                    best_round_played_at=metrics.best_sg_round_at,
                    last_round_played_at=metrics.last_round_at,
                )
            )

        return results

    async def compare_rounds(
        self,
        group_id: str,
        user_ids: List[str],
        period: str = 'all_time',
    ) -> List[RoundComparisonEntry]:
        """ラウンド成績の比較"""

        start_date, end_date = self._get_period_date_range(period)
        results: List[RoundComparisonEntry] = []

        for user_id in user_ids:
            username = await self._get_user_display_name(user_id)
            metrics = await self._aggregate_round_metrics(user_id, start_date, end_date)

            avg_score = self._round_value(metrics.average_score, 1)
            avg_sg_total = self._round_value(metrics.average_sg_total)
            sg_off_tee = self._round_value(metrics.average_sg_off_tee)
            sg_approach = self._round_value(metrics.average_sg_approach)
            sg_around_green = self._round_value(metrics.average_sg_around_green)
            sg_putting = self._round_value(metrics.average_sg_putting)
            fairway_rate = self._round_value(metrics.fairway_hit_rate, 1)
            gir_rate = self._round_value(metrics.gir_rate, 1)
            avg_putts = self._round_value(metrics.average_putts, 1)

            results.append(
                RoundComparisonEntry(
                    user_id=user_id,
                    username=username,
                    average_score=avg_score if avg_score is not None else 0.0,
                    average_sg_total=avg_sg_total if avg_sg_total is not None else 0.0,
                    sg_off_tee=sg_off_tee if sg_off_tee is not None else 0.0,
                    sg_approach=sg_approach if sg_approach is not None else 0.0,
                    sg_around_green=sg_around_green if sg_around_green is not None else 0.0,
                    sg_putting=sg_putting if sg_putting is not None else 0.0,
                    fairway_hit_rate=fairway_rate if fairway_rate is not None else 0.0,
                    gir_rate=gir_rate if gir_rate is not None else 0.0,
                    round_count=metrics.round_count,
                    best_score=metrics.best_score,
                    average_putts=avg_putts,
                    last_round_played_at=metrics.last_round_at,
                )
            )

        return results

    async def compare_activity(
        self,
        group_id: str,
        user_ids: List[str],
        period: str = 'all_time',
    ) -> List[ActivityComparisonEntry]:
        """活動量の比較"""

        start_date, end_date = self._get_period_date_range(period)
        effective_end_date = end_date.date() if end_date else datetime.utcnow().date()
        results: List[ActivityComparisonEntry] = []

        for user_id in user_ids:
            username = await self._get_user_display_name(user_id)
            rounds = await self._get_rounds_for_period(user_id, start_date, end_date)
            journals = await self._fetch_journal_entries(user_id, start_date, end_date)
            training_sessions = await self._fetch_training_sessions(user_id, start_date, end_date)

            practice_sessions = sum(1 for entry in journals if entry.did_practice)
            practice_minutes = sum((entry.practice_minutes or 0) for entry in journals if entry.did_practice)
            putting_minutes = sum((entry.putting_minutes or 0) for entry in journals if entry.did_putting)
            practice_hours = (practice_minutes + putting_minutes) / 60.0

            training_minutes = sum(
                (entry.other_training_minutes or 0)
                for entry in journals
                if entry.did_other_training
            )
            training_hours = training_minutes / 60.0
            training_sessions_count = len(training_sessions)

            total_balls = sum((entry.practice_balls or 0) for entry in journals)

            activity_dates: Set[date] = set()
            for entry in journals:
                if entry.did_practice or entry.did_putting or entry.did_other_training or entry.did_round:
                    activity_dates.add(entry.entry_date)

            for session in training_sessions:
                try:
                    activity_dates.add(date.fromisoformat(session.session_date))
                except ValueError:
                    continue

            for round_obj in rounds:
                if round_obj.played_at:
                    activity_dates.add(round_obj.played_at.date())

            period_days = self._estimate_period_days(start_date, effective_end_date, activity_dates)
            weeks = max(1.0, period_days / 7)
            avg_weekly_practice = practice_sessions / weeks if practice_sessions else 0.0
            streak = self._calculate_streak(activity_dates)

            results.append(
                ActivityComparisonEntry(
                    user_id=user_id,
                    username=username,
                    round_count=len(rounds),
                    practice_sessions=practice_sessions,
                    practice_hours=self._round_value(practice_hours, 1) or 0.0,
                    training_sessions=training_sessions_count,
                    training_hours=self._round_value(training_hours, 1) or 0.0,
                    total_balls=total_balls,
                    avg_weekly_practice=self._round_value(avg_weekly_practice, 2) or 0.0,
                    consecutive_active_days=streak,
                )
            )

        return results
