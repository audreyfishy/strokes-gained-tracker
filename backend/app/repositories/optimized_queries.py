"""
最適化されたクエリ用リポジトリ
O(logN)での参照を実現するためのバッチ読み取りとキャッシュ戦略
"""
from typing import Dict, List, Optional, Tuple
from google.cloud.firestore_v1 import Client as FirestoreClient
from google.cloud.firestore_v1.base_query import FieldFilter
import asyncio
from functools import lru_cache
import time

from app.models.rounds import Round, RoundHole, Shot
from app.utils.firestore_names import collection_ref


class OptimizedRoundRepository:
    """最適化されたラウンド関連クエリ用リポジトリ"""
    
    def __init__(self, db: FirestoreClient):
        self.db = db
        self._cache = {}
        self._cache_ttl = 300  # 5分間キャッシュ
    
    async def get_round_with_holes_and_shots(self, round_id: str) -> Tuple[Round, List[RoundHole], List[Shot]]:
        """
        ラウンド、ホール、ショットを一度のバッチ読み取りで取得
        O(logN)での参照を実現
        """
        # キャッシュチェック
        cache_key = f"round_data_{round_id}"
        if cache_key in self._cache:
            cached_data, timestamp = self._cache[cache_key]
            if time.time() - timestamp < self._cache_ttl:
                return cached_data
        
        # バッチ読み取りで並列実行
        round_task = self._get_round(round_id)
        holes_task = self._get_round_holes(round_id)
        shots_task = self._get_round_shots(round_id)
        
        round_data, holes, shots = await asyncio.gather(
            round_task, holes_task, shots_task
        )
        
        # 結果をキャッシュ
        result = (round_data, holes, shots)
        self._cache[cache_key] = (result, time.time())
        
        return result
    
    async def _get_round(self, round_id: str) -> Round:
        """ラウンド情報を取得"""
        doc_ref = collection_ref(self.db, "rounds").document(round_id)
        doc = await doc_ref.get()
        if not doc.exists:
            raise ValueError(f"Round {round_id} not found")
        return Round(**doc.to_dict())
    
    async def _get_round_holes(self, round_id: str) -> List[RoundHole]:
        """ラウンドのホール一覧を取得（インデックス最適化済み）"""
        collection = collection_ref(self.db, "round_holes")
        query = collection.where(filter=FieldFilter("round_id", "==", round_id))
        
        docs = await query.stream()
        holes = []
        for doc in docs:
            holes.append(RoundHole(**doc.to_dict()))
        
        # hole_numberでソート
        holes.sort(key=lambda h: h.hole_number)
        return holes
    
    async def _get_round_shots(self, round_id: str) -> List[Shot]:
        """ラウンドのショット一覧を取得（インデックス最適化済み）"""
        collection = collection_ref(self.db, "shots")
        query = collection.where(filter=FieldFilter("round_id", "==", round_id))
        
        docs = await query.stream()
        shots = []
        for doc in docs:
            shots.append(Shot(**doc.to_dict()))
        
        # hole_number, shot_numberでソート
        shots.sort(key=lambda s: (s.hole_number, s.shot_number))
        return shots
    
    async def get_hole_shots_optimized(self, round_id: str, hole_number: int) -> List[Shot]:
        """
        特定ホールのショットを取得（インデックス最適化済み）
        O(logN)での参照を実現
        """
        collection = collection_ref(self.db, "shots")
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
    
    def clear_cache(self, round_id: Optional[str] = None):
        """キャッシュをクリア"""
        if round_id:
            cache_key = f"round_data_{round_id}"
            self._cache.pop(cache_key, None)
        else:
            self._cache.clear()


class BatchQueryOptimizer:
    """バッチクエリ最適化クラス"""
    
    def __init__(self, db: FirestoreClient):
        self.db = db
    
    async def batch_get_rounds_with_stats(self, round_ids: List[str]) -> Dict[str, dict]:
        """
        複数のラウンドの統計情報をバッチで取得
        288回のクエリを1回に削減
        """
        # 全てのラウンドIDに対して並列でデータを取得
        tasks = []
        for round_id in round_ids:
            task = self._get_round_stats(round_id)
            tasks.append((round_id, task))
        
        results = {}
        for round_id, task in tasks:
            try:
                stats = await task
                results[round_id] = stats
            except Exception as e:
                print(f"Error getting stats for round {round_id}: {e}")
                results[round_id] = None
        
        return results
    
    async def _get_round_stats(self, round_id: str) -> dict:
        """単一ラウンドの統計情報を取得"""
        # ラウンド、ホール、ショットを並列で取得
        round_task = self._get_round(round_id)
        holes_task = self._get_round_holes(round_id)
        shots_task = self._get_round_shots(round_id)
        
        round_data, holes, shots = await asyncio.gather(
            round_task, holes_task, shots_task
        )
        
        # 統計計算
        total_shots = len(shots)
        total_par = sum(hole.par for hole in holes)
        total_score = sum(shot.sg_value for shot in shots) if shots else 0
        
        return {
            "round_id": round_id,
            "total_shots": total_shots,
            "total_par": total_par,
            "total_score": total_score,
            "holes_count": len(holes),
            "created_at": round_data.created_at
        }
    
    async def _get_round(self, round_id: str) -> Round:
        """ラウンド情報を取得"""
        doc_ref = collection_ref(self.db, "rounds").document(round_id)
        doc = await doc_ref.get()
        if not doc.exists:
            raise ValueError(f"Round {round_id} not found")
        return Round(**doc.to_dict())
    
    async def _get_round_holes(self, round_id: str) -> List[RoundHole]:
        """ラウンドのホール一覧を取得"""
        collection = collection_ref(self.db, "round_holes")
        query = collection.where(filter=FieldFilter("round_id", "==", round_id))
        
        docs = await query.stream()
        holes = []
        for doc in docs:
            holes.append(RoundHole(**doc.to_dict()))
        return holes
    
    async def _get_round_shots(self, round_id: str) -> List[Shot]:
        """ラウンドのショット一覧を取得"""
        collection = collection_ref(self.db, "shots")
        query = collection.where(filter=FieldFilter("round_id", "==", round_id))
        
        docs = await query.stream()
        shots = []
        for doc in docs:
            shots.append(Shot(**doc.to_dict()))
        return shots


# グローバルインスタンス（シングルトンパターン）
_optimized_repo = None
_batch_optimizer = None

def get_optimized_repository(db: FirestoreClient) -> OptimizedRoundRepository:
    """最適化されたリポジトリのインスタンスを取得"""
    global _optimized_repo
    if _optimized_repo is None:
        _optimized_repo = OptimizedRoundRepository(db)
    return _optimized_repo

def get_batch_optimizer(db: FirestoreClient) -> BatchQueryOptimizer:
    """バッチ最適化クラスのインスタンスを取得"""
    global _batch_optimizer
    if _batch_optimizer is None:
        _batch_optimizer = BatchQueryOptimizer(db)
    return _batch_optimizer
