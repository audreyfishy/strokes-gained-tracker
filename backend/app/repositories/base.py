"""
ベースリポジトリクラス
Firestoreとの共通CRUD操作を提供
"""
from typing import TypeVar, Generic, Optional, List, Dict, Any, Type
from datetime import datetime
import os

from google.cloud.firestore_v1 import Client as FirestoreClient, DocumentSnapshot
from pydantic import BaseModel


T = TypeVar("T", bound=BaseModel)


class BaseRepository(Generic[T]):
    """
    Firestore用ベースリポジトリ
    """

    def __init__(
        self,
        db: FirestoreClient,
        collection_name: str,
        model_class: Type[T],
    ):
        """
        Args:
            db: Firestoreクライアント
            collection_name: ベースコレクション名 (例: "rounds")
            model_class: Pydanticモデルクラス
        """
        self.db = db
        self.base_collection_name = collection_name
        self.model_class = model_class

    def _get_collection_name(self) -> str:
        """環境変数に基づいてコレクション名を取得"""
        from app.utils.firestore_names import collection_name
        return collection_name(self.base_collection_name)

    def _get_collection(self):
        """環境変数を考慮したコレクション参照を取得"""
        return self.db.collection(self._get_collection_name())

    def _doc_to_model(self, doc: DocumentSnapshot) -> Optional[T]:
        """
        Firestoreドキュメントをモデルインスタンスに変換

        Args:
            doc: Firestoreドキュメントスナップショット

        Returns:
            モデルインスタンス、存在しない場合None
        """
        if not doc.exists:
            return None

        data = doc.to_dict()
        if data is None:
            return None

        # IDを追加
        data["id"] = doc.id

        # FirestoreのSG値をDecimalに変換（文字列やfloatで保存されている場合に対応）
        from decimal import Decimal
        sg_fields = ['sg_total', 'sg_off_tee', 'sg_approach', 'sg_around_green', 'sg_putting']
        for field in sg_fields:
            if field in data and data[field] is not None:
                try:
                    # 文字列、float、intのいずれもDecimalに変換
                    data[field] = Decimal(str(data[field]))
                except (ValueError, TypeError):
                    # 変換できない場合はデフォルト値
                    data[field] = Decimal("0")

        return self.model_class(**data)

    def _model_to_dict(self, model: T, exclude_none: bool = False) -> Dict[str, Any]:
        """
        モデルインスタンスをFirestore用辞書に変換

        Args:
            model: モデルインスタンス
            exclude_none: Noneの値を除外するか

        Returns:
            辞書データ
        """
        data = model.model_dump(exclude={"id"}, exclude_none=exclude_none)

        return {k: self._convert_for_firestore(v) for k, v in data.items()}

    def _convert_for_firestore(self, value: Any) -> Any:
        """値をFirestoreでサポートされている型に変換"""
        if value is None:
            return None

        from datetime import date, time, datetime
        from enum import Enum
        from decimal import Decimal

        type_name = type(value).__name__

        if isinstance(value, datetime) or type_name == 'datetime':
            return value
        elif isinstance(value, date) or type_name == 'date':
            return datetime.combine(value, datetime.min.time())
        elif isinstance(value, time) or type_name == 'time':
            return value.strftime("%H:%M:%S")
        elif isinstance(value, Decimal) or type_name == 'Decimal':
            return float(value)
        elif isinstance(value, Enum):
            return value.value
        elif isinstance(value, dict):
            return {k: self._convert_for_firestore(v) for k, v in value.items()}
        elif isinstance(value, (list, set, tuple)):
            return [self._convert_for_firestore(item) for item in value]

        return value

    async def _run_in_executor(self, func, *args, **kwargs):
        """同期関数をスレッドプールで実行"""
        import asyncio
        from functools import partial
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(None, partial(func, *args, **kwargs))

    async def create(self, model: T, document_id: Optional[str] = None) -> T:
        """
        新規ドキュメント作成
        """
        data = self._model_to_dict(model, exclude_none=True)

        # タイムスタンプを設定
        now = datetime.utcnow()
        if "created_at" not in data or data["created_at"] is None:
            data["created_at"] = now
        if "updated_at" not in data or data["updated_at"] is None:
            data["updated_at"] = now

        def _create_impl():
            if document_id:
                doc_ref = self._get_collection().document(document_id)
                doc_ref.set(data)
                return doc_ref
            else:
                _, doc_ref = self._get_collection().add(data)
                return doc_ref

        doc_ref = await self._run_in_executor(_create_impl)
        
        # 作成したドキュメントを取得して返す
        # Note: get() is also blocking, so run it in executor
        def _get_impl():
            return doc_ref.get()

        created_doc = await self._run_in_executor(_get_impl)
        return self._doc_to_model(created_doc)

    async def get(self, document_id: str) -> Optional[T]:
        """
        ドキュメントをIDで取得
        """
        def _get_impl():
            doc_ref = self._get_collection().document(document_id)
            return doc_ref.get()

        doc = await self._run_in_executor(_get_impl)
        return self._doc_to_model(doc)

    async def get_all(self, document_ids: List[str]) -> List[T]:
        """
        複数のドキュメントをIDで一括取得
        """
        if not document_ids:
            return []

        def _get_all_impl():
            doc_refs = [self._get_collection().document(did) for did in document_ids]
            # Firestoreのget_allはドキュメントスナップショットのリストを返す
            return self.db.get_all(doc_refs)

        docs = await self._run_in_executor(_get_all_impl)

        results = []
        for doc in docs:
            model = self._doc_to_model(doc)
            if model:
                results.append(model)
        
        return results

    async def update(self, document_id: str, updates: Dict[str, Any]) -> Optional[T]:
        """
        ドキュメントを更新
        """
        def _update_impl():
            doc_ref = self._get_collection().document(document_id)
            # ドキュメントが存在するか確認
            doc = doc_ref.get()
            if not doc.exists:
                return None, None
            
            # updated_atを自動設定
            updates["updated_at"] = datetime.utcnow()
            # Firestore用に型変換
            converted_updates = {k: self._convert_for_firestore(v) for k, v in updates.items()}
            
            doc_ref.update(converted_updates)
            return doc_ref.get(), None # None is dummy for second return value to match pattern if needed

        result_doc, _ = await self._run_in_executor(_update_impl)
        
        if result_doc is None:
            return None

        return self._doc_to_model(result_doc)

    async def delete(self, document_id: str) -> bool:
        """
        ドキュメントを削除
        """
        def _delete_impl():
            doc_ref = self._get_collection().document(document_id)
            # ドキュメントが存在するか確認
            doc = doc_ref.get()
            if not doc.exists:
                return False
            doc_ref.delete()
            return True

        return await self._run_in_executor(_delete_impl)

    async def list(
        self,
        filters: Optional[List[tuple]] = None,
        order_by: Optional[str] = None,
        limit: Optional[int] = None,
        offset: Optional[int] = None,
    ) -> List[T]:
        """
        ドキュメント一覧を取得
        """
        # クエリ構築は同期実行でも高速なのでここで実施
        query = self._get_collection()

        # フィルタ適用
        if filters:
            for field, operator, value in filters:
                # フィルタ値もFirestoreでサポートされている型に変換
                query = query.where(field, operator, self._convert_for_firestore(value))

        # ソート適用
        if order_by:
            if order_by.startswith("-"):
                # 降順
                query = query.order_by(order_by[1:], direction="DESCENDING")
            else:
                # 昇順
                query = query.order_by(order_by)

        # オフセット適用
        if offset:
            query = query.offset(offset)

        # 件数制限適用
        if limit:
            query = query.limit(limit)

        def _list_impl():
            # クエリ実行（ブロッキング）
            docs = query.stream()
            return list(docs)

        # スレッドプールで実行
        docs_list = await self._run_in_executor(_list_impl)

        # モデルに変換
        results = []
        for doc in docs_list:
            model = self._doc_to_model(doc)
            if model:
                results.append(model)

        return results

    async def count(self, filters: Optional[List[tuple]] = None) -> int:
        """
        条件に一致するドキュメント数を取得
        """
        # クエリ構築
        query = self._get_collection()

        # フィルタ適用
        if filters:
            for field, operator, value in filters:
                query = query.where(field, operator, self._convert_for_firestore(value))

        def _count_impl():
            # ドキュメント数を取得（streamはブロッキング）
            docs = query.stream()
            return sum(1 for _ in docs)

        return await self._run_in_executor(_count_impl)

    async def exists(self, document_id: str) -> bool:
        """
        ドキュメントが存在するか確認
        """
        def _exists_impl():
            doc_ref = self._get_collection().document(document_id)
            doc = doc_ref.get()
            return doc.exists

        return await self._run_in_executor(_exists_impl)
