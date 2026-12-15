"""
ラウンドホールデータをバッチ管理するリポジトリ
1ラウンド = 1ドキュメント の構造
"""
from typing import List, Optional
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.models.rounds import RoundHole
from app.utils.firestore_names import collection_ref


class RoundHolesRepository:
    """
    round_holes コレクション用のリポジトリ
    ドキュメントID = round_id
    ドキュメント構造: { holes: [RoundHole, ...] }
    """

    def __init__(self, db: FirestoreClient):
        self.db = db
        self.collection_name = "round_holes"

    def _get_collection(self):
        """環境変数を考慮したコレクション参照を取得"""
        return collection_ref(self.db, self.collection_name)

    async def get_round_holes(self, round_id: str) -> List[RoundHole]:
        """
        ラウンドの全ホールを取得

        Args:
            round_id: ラウンドID

        Returns:
            ホールのリスト（なければ空リスト）
        """
        import asyncio
        from concurrent.futures import ThreadPoolExecutor

        def _get():
            collection = self._get_collection()
            doc = collection.document(round_id).get()
            if not doc.exists:
                return []
            
            data = doc.to_dict() or {}
            holes_data = data.get('holes', [])
            
            # RoundHole オブジェクトに変換
            holes = []
            for hole_dict in holes_data:
                # round_id を追加（ドキュメントには含まれていないため）
                hole_dict['round_id'] = round_id
                # gir → green_in_regulation のマッピング
                if 'gir' in hole_dict and 'green_in_regulation' not in hole_dict:
                    hole_dict['green_in_regulation'] = hole_dict.pop('gir')
                holes.append(RoundHole(**hole_dict))
            
            return holes

        loop = asyncio.get_event_loop()
        with ThreadPoolExecutor() as executor:
            result = await loop.run_in_executor(executor, _get)
        
        return result

    async def save_round_holes(self, round_id: str, holes: List[RoundHole]) -> None:
        """
        ラウンドの全ホールを保存（上書き）

        Args:
            round_id: ラウンドID
            holes: ホールのリスト
        """
        import asyncio
        from concurrent.futures import ThreadPoolExecutor

        def _save():
            collection = self._get_collection()
            
            # RoundHole を辞書に変換
            holes_data = []
            for hole in holes:
                hole_dict = hole.model_dump()
                # round_id はドキュメントIDに含まれるので削除
                hole_dict.pop('round_id', None)
                # id も不要
                hole_dict.pop('id', None)
                holes_data.append(hole_dict)
            
            # ドキュメントを上書き
            collection.document(round_id).set({
                'holes': holes_data,
                'round_id': round_id,  # 検索用
            })

        loop = asyncio.get_event_loop()
        with ThreadPoolExecutor() as executor:
            await loop.run_in_executor(executor, _save)

    async def delete_round_holes(self, round_id: str) -> None:
        """
        ラウンドの全ホールを削除

        Args:
            round_id: ラウンドID
        """
        import asyncio
        from concurrent.futures import ThreadPoolExecutor

        def _delete():
            collection = self._get_collection()
            collection.document(round_id).delete()

        loop = asyncio.get_event_loop()
        with ThreadPoolExecutor() as executor:
            await loop.run_in_executor(executor, _delete)

    async def add_hole(self, round_id: str, hole: RoundHole) -> None:
        """
        ホールを1つ追加

        Args:
            round_id: ラウンドID
            hole: 追加するホール
        """
        # 既存のホールを取得
        existing_holes = await self.get_round_holes(round_id)
        
        # 同じhole_numberがあれば上書き、なければ追加
        updated = False
        for i, existing_hole in enumerate(existing_holes):
            if existing_hole.hole_number == hole.hole_number:
                existing_holes[i] = hole
                updated = True
                break
        
        if not updated:
            existing_holes.append(hole)
        
        # ソート（hole_number順）
        existing_holes.sort(key=lambda h: h.hole_number)
        
        # 保存
        await self.save_round_holes(round_id, existing_holes)

    async def update_hole(self, round_id: str, hole_number: int, updates: dict) -> None:
        """
        特定のホールを更新

        Args:
            round_id: ラウンドID
            hole_number: ホール番号
            updates: 更新する内容
        """
        holes = await self.get_round_holes(round_id)
        
        for hole in holes:
            if hole.hole_number == hole_number:
                for key, value in updates.items():
                    setattr(hole, key, value)
                break
        
        await self.save_round_holes(round_id, holes)

