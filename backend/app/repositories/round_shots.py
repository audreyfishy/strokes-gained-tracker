"""
ラウンドショット関連のリポジトリ（バッチ操作対応）
shotsを一つのドキュメントにまとめて管理
"""
from typing import List, Optional, Dict, Any
from datetime import datetime
from decimal import Decimal

from google.cloud.firestore_v1 import Client as FirestoreClient
from google.cloud.firestore_v1.base_query import FieldFilter

from app.models.rounds import Shot
from app.utils.firestore_names import collection_ref


class RoundShotsRepository:
    """ラウンドショットリポジトリ（バッチ操作対応）"""
    
    def __init__(self, db: FirestoreClient):
        self.db = db
        self.collection_name = "round_shots"
    
    def _get_collection(self):
        """環境変数を考慮したコレクション参照を取得"""
        return collection_ref(self.db, self.collection_name)
    
    def _parse_shot_data(self, round_id: str, shot_data: dict) -> Shot:
        """生のショット辞書をShotモデルに変換"""
        shot_data['id'] = shot_data.get('id', f"{round_id}_{shot_data['hole_number']}_{shot_data['shot_number']}")
        shot_data['round_id'] = round_id

        # Decimalフィールドの変換
        if 'distance_remaining' in shot_data and shot_data['distance_remaining'] is not None:
            if isinstance(shot_data['distance_remaining'], (int, float, str)):
                shot_data['distance_remaining'] = Decimal(str(shot_data['distance_remaining']))
            elif not isinstance(shot_data['distance_remaining'], Decimal):
                shot_data['distance_remaining'] = Decimal(str(shot_data['distance_remaining']))

        if 'sg_value' in shot_data and shot_data['sg_value'] is not None:
            if isinstance(shot_data['sg_value'], (int, float, str)):
                shot_data['sg_value'] = Decimal(str(shot_data['sg_value']))
            elif not isinstance(shot_data['sg_value'], Decimal):
                shot_data['sg_value'] = Decimal(str(shot_data['sg_value']))

        return Shot(**shot_data)

    async def get_round_shots(self, round_id: str) -> List[Shot]:
        """
        ラウンドの全ショットを取得

        Args:
            round_id: ラウンドID

        Returns:
            ショットのリスト
        """
        try:
            doc_ref = self._get_collection().document(round_id)
            doc = doc_ref.get()  # Firestore get() is synchronous, not async

            if not doc.exists:
                return []

            data = doc.to_dict()
            shots_data = data.get('shots', [])

            shots = [self._parse_shot_data(round_id, sd) for sd in shots_data]
            shots.sort(key=lambda s: (s.hole_number, s.shot_number))
            return shots
        except Exception as e:
            print(f"Error in get_round_shots for {round_id}: {e}")
            return []

    async def get_round_shots_batch(self, round_ids: List[str]) -> Dict[str, List[Shot]]:
        """
        複数ラウンドのショットをFirestore get_allで一括取得（パフォーマンス最適化）

        Args:
            round_ids: ラウンドIDリスト

        Returns:
            {round_id: [Shot, ...], ...}
        """
        if not round_ids:
            return {}

        try:
            collection = self._get_collection()
            doc_refs = [collection.document(rid) for rid in round_ids]
            # get_allは1回のRPCで複数ドキュメントを取得でき、asyncio.gatherより圧倒的に高速
            docs = self.db.get_all(doc_refs)

            result: Dict[str, List[Shot]] = {}
            for doc in docs:
                rid = doc.id
                if not doc.exists:
                    result[rid] = []
                    continue
                data = doc.to_dict()
                shots_data = data.get('shots', [])
                shots = [self._parse_shot_data(rid, sd) for sd in shots_data]
                shots.sort(key=lambda s: (s.hole_number, s.shot_number))
                result[rid] = shots
            return result
        except Exception as e:
            print(f"Error in get_round_shots_batch: {e}")
            # フォールバック: 空辞書を返して個別取得に任せる
            return {}
    
    async def get_hole_shots(self, round_id: str, hole_number: int) -> List[Shot]:
        """
        特定ホールのショットを取得
        
        Args:
            round_id: ラウンドID
            hole_number: ホール番号
            
        Returns:
            ショットのリスト
        """
        all_shots = await self.get_round_shots(round_id)
        return [shot for shot in all_shots if shot.hole_number == hole_number]
    
    async def save_round_shots(self, round_id: str, shots: List[Shot]) -> bool:
        """
        ラウンドの全ショットを保存（バッチ操作）
        
        Args:
            round_id: ラウンドID
            shots: ショットのリスト
            
        Returns:
            成功した場合True
        """
        try:
            # ショットデータを辞書形式に変換し、Decimalをfloatに変換
            shots_data = []
            for shot in shots:
                shot_dict = shot.dict()
                # idフィールドとround_idフィールドを除去（ドキュメントIDで管理）
                shot_dict.pop('id', None)
                shot_dict.pop('round_id', None)
                # Decimalをfloatに変換
                for key, value in shot_dict.items():
                    if isinstance(value, Decimal):
                        shot_dict[key] = float(value)
                shots_data.append(shot_dict)
            
            # ドキュメントに保存
            doc_ref = self._get_collection().document(round_id)
            doc_ref.set({
                'round_id': round_id,
                'shots': shots_data,
                'updated_at': datetime.utcnow(),
                'shots_count': len(shots_data)
            }, merge=True)
            
            return True
        except Exception as e:
            print(f"Error saving round shots: {e}")
            return False
    
    async def add_shot(self, round_id: str, shot: Shot) -> bool:
        """
        ショットを追加
        
        Args:
            round_id: ラウンドID
            shot: 追加するショット
            
        Returns:
            成功した場合True
        """
        # 既存のショットを取得
        existing_shots = await self.get_round_shots(round_id)
        
        # 新しいショットを追加
        existing_shots.append(shot)
        
        # 保存
        return await self.save_round_shots(round_id, existing_shots)
    
    async def update_shot(self, round_id: str, shot: Shot) -> bool:
        """
        ショットを更新
        
        Args:
            round_id: ラウンドID
            shot: 更新するショット
            
        Returns:
            成功した場合True
        """
        # 既存のショットを取得
        existing_shots = await self.get_round_shots(round_id)
        
        # 該当するショットを更新
        for i, existing_shot in enumerate(existing_shots):
            if (existing_shot.hole_number == shot.hole_number and 
                existing_shot.shot_number == shot.shot_number):
                existing_shots[i] = shot
                break
        
        # 保存
        return await self.save_round_shots(round_id, existing_shots)
    
    async def delete_shot(self, round_id: str, hole_number: int, shot_number: int) -> bool:
        """
        ショットを削除し、残りのショットのshot_numberを再割り当て

        Args:
            round_id: ラウンドID
            hole_number: ホール番号
            shot_number: ショット番号

        Returns:
            成功した場合True
        """
        # 既存のショットを取得
        existing_shots = await self.get_round_shots(round_id)

        # 該当するショットを削除
        existing_shots = [
            shot for shot in existing_shots
            if not (shot.hole_number == hole_number and shot.shot_number == shot_number)
        ]

        # 同じホールの残りのショットのshot_numberを再割り当て
        hole_shots = [shot for shot in existing_shots if shot.hole_number == hole_number]
        hole_shots.sort(key=lambda s: s.shot_number)  # shot_numberでソート

        for i, shot in enumerate(hole_shots, 1):
            shot.shot_number = i

        # 保存
        return await self.save_round_shots(round_id, existing_shots)
    
    async def delete_round_shots(self, round_id: str) -> bool:
        """
        ラウンドの全ショットを削除
        
        Args:
            round_id: ラウンドID
            
        Returns:
            成功した場合True
        """
        try:
            doc_ref = self._get_collection().document(round_id)
            await doc_ref.delete()
            return True
        except Exception as e:
            print(f"Error deleting round shots: {e}")
            return False
    
    async def batch_save_shots(self, round_id: str, shots: List[Shot]) -> bool:
        """
        複数のショットをバッチで保存
        
        Args:
            round_id: ラウンドID
            shots: ショットのリスト
            
        Returns:
            成功した場合True
        """
        return await self.save_round_shots(round_id, shots)
    
    async def get_rounds_with_shots(self, round_ids: List[str]) -> Dict[str, List[Shot]]:
        """
        複数のラウンドのショットを一括取得
        
        Args:
            round_ids: ラウンドIDのリスト
            
        Returns:
            ラウンドIDをキーとしたショットの辞書
        """
        results = {}
        
        # 並列で各ラウンドのショットを取得
        import asyncio
        tasks = []
        for round_id in round_ids:
            task = self.get_round_shots(round_id)
            tasks.append((round_id, task))
        
        for round_id, task in tasks:
            try:
                shots = await task
                results[round_id] = shots
            except Exception as e:
                print(f"Error getting shots for round {round_id}: {e}")
                results[round_id] = []
        
        return results
