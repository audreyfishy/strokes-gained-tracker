"""
ラウンド統計計算サービス
"""
from decimal import Decimal
from typing import List, Optional, Dict
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.models.rounds import Round, RoundHole, Shot
from app.repositories.rounds import RoundRepository, RoundHoleRepository, ShotRepository
from app.services.strokes_gained import normalize_lie


async def recalculate_round_stats(db: FirestoreClient, round_id: str, user_id: str) -> Round:
    """
    ラウンドの統計情報を再計算して更新する
    
    Args:
        db: Firestoreクライアント
        round_id: ラウンドID
        user_id: ユーザーID (権限チェック用)
        
    Returns:
        更新されたラウンドオブジェクト
    """
    round_repo = RoundRepository(db)
    hole_repo = RoundHoleRepository(db)
    shot_repo = ShotRepository(db)
    
    # ラウンド取得
    round_obj = await round_repo.get(round_id)
    if not round_obj:
        raise ValueError(f"Round {round_id} not found")
    
    if round_obj.user_id != user_id:
        raise ValueError("Permission denied")
        
    # ホール取得
    holes = await hole_repo.list_by_round(round_id)
    if not holes:
        # ホールがない場合は何もしない（または初期化？）
        return round_obj
        
    holes.sort(key=lambda h: h.hole_number)
    
    # ショット取得
    shots = await shot_repo.round_shots_repo.get_round_shots(round_id)
    
    # ショットをホールごとにグループ化
    shots_by_hole: Dict[int, List[Shot]] = {}
    for s in shots:
        if s.hole_number not in shots_by_hole:
            shots_by_hole[s.hole_number] = []
        shots_by_hole[s.hole_number].append(s)
        
    # 統計計算
    total_strokes = 0
    total_putts = 0
    total_fairways = 0
    sg_total = Decimal("0")
    sg_off_tee = Decimal("0")
    sg_approach = Decimal("0")
    sg_around_green = Decimal("0")
    sg_putting = Decimal("0")
    
    holes_played = 0
    updated_holes = []
    
    for hole in holes:
        h_shots = shots_by_hole.get(hole.hole_number, [])
        if not h_shots:
            updated_holes.append(hole)
            continue
            
        h_shots.sort(key=lambda s: s.shot_number)
        
        # ストローク数 = ショット数 + ペナルティ数
        penalties = sum(1 for s in h_shots if s.penalty)
        strokes = len(h_shots) + penalties
        
        # パット数
        putts = sum(1 for s in h_shots if normalize_lie(s.lie) == 'green')
        
        # フェアウェイキープ
        fairway_hit = False
        if hole.par >= 4:
            first_shot = next((s for s in h_shots if s.shot_number == 1), None)
            if first_shot:
                if first_shot.tee_shot_result == 'fairway':
                    fairway_hit = True
                elif not first_shot.tee_shot_result:
                    # 次のショットのライから推測
                    next_shot = next((s for s in h_shots if s.shot_number == 2), None)
                    if next_shot and normalize_lie(next_shot.lie) == 'fairway':
                        fairway_hit = True
        
        # SG集計
        for s in h_shots:
            val = s.sg_value
            sg_total += val
            
            lie = normalize_lie(s.lie)
            dist = float(s.distance_remaining) if s.distance_remaining else 0
            
            if s.shot_number == 1 and hole.par >= 4:
                sg_off_tee += val
            elif lie == 'green':
                sg_putting += val
            elif dist <= 30:
                sg_around_green += val
            else:
                sg_approach += val
                
        # ホール情報の更新
        hole.strokes = strokes
        hole.putts = putts
        if hole.par >= 4:
            hole.fairway_hit = fairway_hit
            
        updated_holes.append(hole)
        
        total_strokes += strokes
        total_putts += putts
        if fairway_hit:
            total_fairways += 1
        holes_played += 1
        
    # 対パー計算
    # プレイしたホールのパー合計
    played_hole_numbers = set(shots_by_hole.keys())
    total_par = sum(h.par for h in holes if h.hole_number in played_hole_numbers)
    to_par = total_strokes - total_par
    
    # ラウンド更新
    updates = {
        "total_strokes": total_strokes,
        "to_par": to_par,
        "putts": total_putts,
        "fairways_hit": total_fairways,
        "holes_played": holes_played,
        "sg_total": float(sg_total),
        "sg_off_tee": float(sg_off_tee),
        "sg_approach": float(sg_approach),
        "sg_around_green": float(sg_around_green),
        "sg_putting": float(sg_putting),
        "status": "completed",
    }
    
    updated_round = await round_repo.update(round_id, updates)
    
    # ホール情報の一括更新
    # Pydanticモデルを辞書に変換
    holes_data = [h.model_dump(exclude={'id'}) for h in updated_holes]
    await hole_repo.batch_repo.save_round_holes(round_id, updated_holes)
    
    # キャッシュ更新
    await round_repo.refresh_stats_cache(user_id)
    
    return updated_round
