"""
日誌関連のリポジトリ
"""
from typing import Optional, List
from datetime import date, datetime, timezone

from google.cloud.firestore_v1 import Client as FirestoreClient

from app.models.journals import JournalEntry, JournalVisibility
from app.repositories.base import BaseRepository


class JournalEntryRepository(BaseRepository[JournalEntry]):
    """日誌エントリーリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "journal_entries", JournalEntry)

    async def list_by_user(
        self,
        user_id: str,
        limit: Optional[int] = None,
        offset: Optional[int] = None,
        visibility: Optional[JournalVisibility] = None,
    ) -> List[JournalEntry]:
        """
        ユーザーの日誌一覧を取得

        Args:
            user_id: ユーザーID
            limit: 取得件数制限
            offset: オフセット
            visibility: 公開設定でフィルタ

        Returns:
            日誌のリスト
        """
        filters = [("user_id", "==", user_id)]

        if visibility:
            filters.append(("visibility", "==", visibility.value))

        return await self.list(
            filters=filters,
            order_by="-entry_date",
            limit=limit,
            offset=offset,
        )

    async def get_by_date(
        self,
        user_id: str,
        entry_date: date,
    ) -> Optional[JournalEntry]:
        """
        特定の日付の日誌を取得

        Args:
            user_id: ユーザーID
            entry_date: 記録日

        Returns:
            日誌、存在しない場合None
        """
        entries = await self.list(
            filters=[
                ("user_id", "==", user_id),
                ("entry_date", "==", entry_date),
            ],
            limit=1,
        )
        return entries[0] if entries else None

    async def list_by_date_range(
        self,
        user_id: str,
        start_date: date,
        end_date: date,
    ) -> List[JournalEntry]:
        """
        日付範囲で日誌一覧を取得

        Args:
            user_id: ユーザーID
            start_date: 開始日
            end_date: 終了日

        Returns:
            日誌のリスト
        """
        # dateをdatetimeに変換（Firestoreはdatetimeを期待）
        start_datetime = datetime.combine(start_date, datetime.min.time(), tzinfo=timezone.utc)
        end_datetime = datetime.combine(end_date, datetime.max.time(), tzinfo=timezone.utc)
        
        return await self.list(
            filters=[
                ("user_id", "==", user_id),
                ("entry_date", ">=", start_datetime),
                ("entry_date", "<=", end_datetime),
            ],
            order_by="-entry_date",
        )

    async def list_with_practice(
        self,
        user_id: str,
        limit: Optional[int] = None,
    ) -> List[JournalEntry]:
        """
        練習記録がある日誌一覧を取得

        Args:
            user_id: ユーザーID
            limit: 取得件数制限

        Returns:
            日誌のリスト
        """
        # Firestoreでは複数のbooleanフィルタが制限されているため、
        # 全件取得後にPython側でフィルタ
        all_entries = await self.list_by_user(user_id, limit=limit)

        return [
            entry
            for entry in all_entries
            if entry.did_practice or entry.did_putting or entry.did_other_training
        ]

    async def list_with_rounds(
        self,
        user_id: str,
        limit: Optional[int] = None,
    ) -> List[JournalEntry]:
        """
        ラウンド記録がある日誌一覧を取得

        Args:
            user_id: ユーザーID
            limit: 取得件数制限

        Returns:
            日誌のリスト
        """
        return await self.list(
            filters=[
                ("user_id", "==", user_id),
                ("did_round", "==", True),
            ],
            order_by="-entry_date",
            limit=limit,
        )

    async def get_practice_stats(
        self,
        user_id: str,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
    ) -> dict:
        """
        練習統計を取得

        Args:
            user_id: ユーザーID
            start_date: 開始日 (Noneの場合全期間)
            end_date: 終了日 (Noneの場合全期間)

        Returns:
            統計情報の辞書
        """
        if start_date and end_date:
            entries = await self.list_by_date_range(user_id, start_date, end_date)
        else:
            entries = await self.list_by_user(user_id)

        practice_days = sum(1 for e in entries if e.did_practice)
        putting_days = sum(1 for e in entries if e.did_putting)
        round_days = sum(1 for e in entries if e.did_round)
        training_days = sum(1 for e in entries if e.did_other_training)

        total_practice_minutes = sum(
            e.practice_minutes or 0 for e in entries if e.did_practice
        )
        total_putting_minutes = sum(
            e.putting_minutes or 0 for e in entries if e.did_putting
        )
        total_practice_balls = sum(
            e.practice_balls or 0 for e in entries if e.did_practice
        )

        return {
            "total_entries": len(entries),
            "practice_days": practice_days,
            "putting_days": putting_days,
            "round_days": round_days,
            "training_days": training_days,
            "total_practice_minutes": total_practice_minutes,
            "total_putting_minutes": total_putting_minutes,
            "total_practice_balls": total_practice_balls,
            "avg_practice_minutes": (
                total_practice_minutes / practice_days if practice_days > 0 else 0
            ),
            "avg_putting_minutes": (
                total_putting_minutes / putting_days if putting_days > 0 else 0
            ),
        }

    async def list_public_entries(
        self,
        limit: Optional[int] = 20,
        offset: Optional[int] = None,
    ) -> List[JournalEntry]:
        """
        公開日誌一覧を取得

        Args:
            limit: 取得件数制限
            offset: オフセット

        Returns:
            日誌のリスト
        """
        return await self.list(
            filters=[("visibility", "==", JournalVisibility.PUBLIC.value)],
            order_by="-entry_date",
            limit=limit,
            offset=offset,
        )
