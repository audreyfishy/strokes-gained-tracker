from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from google.cloud.firestore_v1 import Client as FirestoreClient

from app.models.stats import UserStatsSummary
from app.repositories.base import BaseRepository


class UserStatsSummaryRepository(BaseRepository[UserStatsSummary]):
    """ユーザー統計サマリーのキャッシュを扱うリポジトリ。"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "stats_summary", UserStatsSummary)

    async def get_for_user(self, user_id: str) -> Optional[UserStatsSummary]:
        return await self.get(user_id)

    async def get_for_users_batch(self, user_ids: List[str]) -> Dict[str, Optional[UserStatsSummary]]:
        """複数ユーザーの統計サマリーを一括取得（Firestoreバッチ読み取り最適化）
        
        Firestore無料枠: 1日50,000読み取り
        バッチ取得により、N人の取得が1リクエスト（複数ドキュメント）になる
        """
        if not user_ids:
            return {}
        
        result: Dict[str, Optional[UserStatsSummary]] = {}
        
        # Firestoreのget_allで一括取得（最大500件まで）
        # 500件を超える場合は分割
        batch_size = 500
        for i in range(0, len(user_ids), batch_size):
            batch_ids = user_ids[i:i + batch_size]
            
            # ドキュメント参照のリストを作成
            doc_refs = [
                self._get_collection().document(uid)
                for uid in batch_ids
            ]
            
            # 一括取得
            docs = self.db.get_all(doc_refs)
            
            # 結果をマップに変換
            docs_list = list(docs)
            for doc in docs_list:
                model = self._doc_to_model(doc)
                result[doc.id] = model
            
            # 取得できなかったIDにはNoneを設定
            for uid in batch_ids:
                if uid not in result:
                    result[uid] = None
        
        return result

    async def get_limit_entry(self, user_id: str, limit_key: str) -> Optional[Dict[str, Any]]:
        summary = await self.get_for_user(user_id)
        if not summary:
            return None
        return summary.stats_by_limit.get(limit_key)

    async def upsert_limit_entry(self, user_id: str, limit_key: str, data: Dict[str, Any]) -> UserStatsSummary:
        existing = await self.get_for_user(user_id)
        if existing:
            stats_by_limit = existing.stats_by_limit.copy()
            stats_by_limit[limit_key] = data
            return await self.update(
                user_id,
                {
                    "stats_by_limit": stats_by_limit,
                    "updated_at": datetime.utcnow(),
                },
            )

        model = UserStatsSummary(
            id=user_id,
            user_id=user_id,
            stats_by_limit={limit_key: data},
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow(),
        )
        return await self.create(model, document_id=user_id)
