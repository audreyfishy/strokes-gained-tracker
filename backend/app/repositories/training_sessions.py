"""
トレーニングセッションリポジトリ
"""
from __future__ import annotations

from typing import List, Optional

from google.cloud.firestore_v1 import Client as FirestoreClient

from app.models.training import TrainingSession
from app.repositories.base import BaseRepository


class TrainingSessionRepository(BaseRepository[TrainingSession]):
    """トレーニングセッションのCRUDを扱うリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "training_sessions", TrainingSession)

    async def list_by_user(
        self,
        user_id: str,
        session_date: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        limit: Optional[int] = None,
    ) -> List[TrainingSession]:
        # session_date で単一日付を取得する場合は専用メソッドを使う
        if session_date:
            result = await self.get_by_session_date(user_id, session_date)
            return [result] if result else []

        filters = [("user_id", "==", user_id)]

        if start_date:
            filters.append(("session_date", ">=", start_date))
        if end_date:
            filters.append(("session_date", "<=", end_date))

        return await self.list(
            filters=filters,
            order_by="-session_date",
            limit=limit,
        )

    async def get_by_session_date(self, user_id: str, session_date: str) -> Optional[TrainingSession]:
        # user_idでフィルタしてから、session_dateでソートしてlimit=1で取得
        # クライアント側でsession_dateをフィルタ
        items = await self.list(
            filters=[
                ("user_id", "==", user_id),
            ],
            order_by="-session_date",
            limit=100,  # 最大100件取得
        )
        # session_dateでフィルタ
        for item in items:
            if item.session_date == session_date:
                return item
        return None
