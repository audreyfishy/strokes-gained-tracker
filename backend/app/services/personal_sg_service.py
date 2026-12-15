import asyncio
from typing import List, Dict, Any
from google.cloud.firestore_v1 import Client as FirestoreClient
from ..repositories.rounds import RoundRepository, ShotRepository
from .strokes_gained import load_sg_reference_data, normalize_lie
from app.utils.firestore_names import collection_name

class PersonalSGService:
    def __init__(self, db: FirestoreClient):
        self.db = db
        self.round_repo = RoundRepository(db)
        self.shot_repo = ShotRepository(db)

    async def recalculate_personal_curve(self, user_id: str) -> None:
        """
        ユーザーの全完了ラウンドのショットを集計し、PGAリファレンスに沿った
        パーソナルカーブを計算してFirestoreにキャッシュする。
        """
        # 1. PGAリファレンスデータを取得 (Lie -> List[(dist, exp_strokes)])
        ref_data = load_sg_reference_data()
        
        # 2. ユーザーの全完了ラウンドを取得
        rounds = await self.round_repo.list_by_user(user_id=user_id, status="completed")
        
        async def fetch_shots(r_id):
            return await self.shot_repo.round_shots_repo.get_round_shots(r_id)
            
        tasks = [fetch_shots(r.id) for r in rounds]
        results = await asyncio.gather(*tasks)
        
        # ショットをライごとに分類
        user_shots_by_lie = {}
        for shots in results:
            for s in shots:
                if s.distance_remaining is not None:
                    n_lie = normalize_lie(s.lie)
                    if n_lie not in user_shots_by_lie:
                        user_shots_by_lie[n_lie] = []
                    user_shots_by_lie[n_lie].append({
                        "distance": float(s.distance_remaining),
                        "sg": float(s.sg_value)
                    })
                    
        # 3. PGAリファレンスの各ポイントに対して、ユーザーの平均SGを計算
        personal_curve = []
        
        for lie, ref_points in ref_data.items():
            # ref_points は (distance, expected_strokes) のリストで、距離順にソート済みと仮定
            if lie not in user_shots_by_lie:
                continue
                
            u_shots = user_shots_by_lie[lie]
            
            for i, (ref_dist, _) in enumerate(ref_points):
                # 集計ウィンドウを決定 (隣のポイントとの中間まで)
                # 最小側
                if i == 0:
                    if len(ref_points) > 1:
                        next_dist = ref_points[i+1][0]
                        d_max = (ref_dist + next_dist) / 2
                    else:
                        d_max = ref_dist + 20 # fallback
                    d_min = 0
                else:
                    prev_dist = ref_points[i-1][0]
                    d_min = (prev_dist + ref_dist) / 2
                    
                    # 最大側
                    if i == len(ref_points) - 1:
                        d_max = 9999 # infinity
                    else:
                        next_dist = ref_points[i+1][0]
                        d_max = (ref_dist + next_dist) / 2
                
                # ウィンドウ内のショットを抽出
                subset = [s for s in u_shots if d_min <= s["distance"] < d_max]
                
                if subset:
                    avg_sg = sum(s["sg"] for s in subset) / len(subset)
                    personal_curve.append({
                        "lie": lie,
                        "distance": ref_dist,
                        "sg": avg_sg,
                        "count": len(subset)
                    })
                else:
                    # データがない場合もエントリは作るが count: 0 とする
                    personal_curve.append({
                        "lie": lie,
                        "distance": ref_dist,
                        "sg": 0.0,
                        "count": 0
                    })

        # 4. キャッシュに保存
        # users/{user_id}/system/personal_sg
        doc_ref = self.db.collection(collection_name("users")).document(user_id).collection("system").document("personal_sg")
        doc_ref.set({"curve": personal_curve})
        print(f"[PersonalSGService] Updated personal SG cache for user {user_id}")
