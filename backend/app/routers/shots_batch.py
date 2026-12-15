"""
ショット管理のバッチ対応APIエンドポイント
"""
from typing import List

from fastapi import APIRouter, Depends
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.core.auth import get_current_user_id
from app.core.exceptions import NotFoundException, ForbiddenException
from app.dependencies import get_firestore_client
from app.models.rounds import Shot, ShotCreate
from app.repositories.rounds import RoundRepository, ShotRepository
from app.services.strokes_gained import calculate_shot_sg, normalize_lie

router = APIRouter(prefix="/rounds", tags=["ショット（バッチ対応）"])


@router.get("/{round_id}/shots/batch", response_model=List[Shot])
async def get_round_shots_batch(
    round_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """
    ラウンドの全ショットを取得（バッチ対応版）
    """
    # ラウンドの存在確認とアクセス権限チェック
    round_repo = RoundRepository(db)
    round_data = await round_repo.get(round_id)
    if not round_data:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_data.user_id != user_id:
        raise ForbiddenException("このラウンドにアクセスする権限がありません")
    
    # バッチ対応でショットを取得
    shot_repo = ShotRepository(db)
    return await shot_repo.list_by_round_batch(round_id)


@router.get("/{round_id}/holes/{hole_number}/shots/batch", response_model=List[Shot])
async def get_hole_shots_batch(
    round_id: str,
    hole_number: int,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """
    特定ホールのショットを取得（バッチ対応版）
    """
    # ラウンドの存在確認とアクセス権限チェック
    round_repo = RoundRepository(db)
    round_data = await round_repo.get(round_id)
    if not round_data:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_data.user_id != user_id:
        raise ForbiddenException("このラウンドにアクセスする権限がありません")
    
    # バッチ対応でショットを取得
    shot_repo = ShotRepository(db)
    return await shot_repo.list_by_hole_batch(round_id, hole_number)


@router.post("/{round_id}/shots/batch", response_model=dict)
async def save_round_shots_batch(
    round_id: str,
    shots: List[ShotCreate],
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """
    ラウンドの全ショットを保存（バッチ操作）
    SG値はバックエンドで再計算される
    """
    # ラウンドの存在確認とアクセス権限チェック
    round_repo = RoundRepository(db)
    round_data = await round_repo.get(round_id)
    if not round_data:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_data.user_id != user_id:
        raise ForbiddenException("このラウンドにアクセスする権限がありません")
    
    # ShotCreateをShotに変換（一旦sg_value=0で作成）
    shot_objects = []
    for shot_data in shots:
        shot_obj = Shot(
            hole_number=shot_data.hole_number,
            shot_number=shot_data.shot_number,
            club=shot_data.club,
            distance_remaining=shot_data.distance_remaining,
            lie=shot_data.lie,
            penalty=shot_data.penalty,
            holed=shot_data.holed,
            sg_value=0  # 後で再計算
        )
        shot_objects.append(shot_obj)
    
    # ホール別にグループ化してSGを再計算
    holes_shots = {}
    for shot in shot_objects:
        if shot.hole_number not in holes_shots:
            holes_shots[shot.hole_number] = []
        holes_shots[shot.hole_number].append(shot)
    
    # 各ホールのショットをshot_numberでソートしてSG再計算
    for hole_number, hole_shots in holes_shots.items():
        hole_shots.sort(key=lambda s: s.shot_number)
        
        for i, shot in enumerate(hole_shots):
            next_shot = hole_shots[i + 1] if i + 1 < len(hole_shots) else None
            
            # 次のショットの情報を取得
            if next_shot:
                next_distance = next_shot.distance_remaining or 0
                next_lie = next_shot.lie or 'green'
                holed = False
            else:
                next_distance = 0
                next_lie = 'green'
                holed = True
            
            # SG計算
            sg_result = calculate_shot_sg(
                hole_number=shot.hole_number,
                stroke_number=shot.shot_number,
                current_distance=shot.distance_remaining or 0,
                current_lie=normalize_lie(shot.lie) if shot.lie else 'fairway',
                next_distance=next_distance,
                next_lie=normalize_lie(next_lie),
                holed=holed,
                penalty=shot.penalty or ""
            )
            
            shot.sg_value = sg_result['sg_total']
    
    # バッチ保存
    shot_repo = ShotRepository(db)
    success = await shot_repo.save_round_shots_batch(round_id, shot_objects)
    
    if not success:
        raise Exception("ショットの保存に失敗しました")
    
    # ラウンド統計を再計算
    from app.services.round_stats import recalculate_round_stats
    await recalculate_round_stats(db, round_id, user_id)
    
    return {"message": f"{len(shot_objects)}件のショットを保存しました", "count": len(shot_objects)}


@router.post("/{round_id}/shots/batch/add", response_model=dict)
async def add_shot_batch(
    round_id: str,
    shot: ShotCreate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """
    ショットを追加（バッチ対応版）
    """
    # ラウンドの存在確認とアクセス権限チェック
    round_repo = RoundRepository(db)
    round_data = await round_repo.get(round_id)
    if not round_data:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_data.user_id != user_id:
        raise ForbiddenException("このラウンドにアクセスする権限がありません")
    
    # ShotCreateをShotに変換
    shot_obj = Shot(
        hole_number=shot.hole_number,
        shot_number=shot.shot_number,
        club=shot.club,
        distance_remaining=shot.distance_remaining,
        lie=shot.lie,
        penalty=shot.penalty,
        holed=shot.holed,
        sg_value=shot.sg_value or 0
    )
    
    # バッチ追加
    shot_repo = ShotRepository(db)
    success = await shot_repo.add_shot_batch(round_id, shot_obj)
    
    if not success:
        raise Exception("ショットの追加に失敗しました")
    
    # ラウンド統計を再計算
    from app.services.round_stats import recalculate_round_stats
    await recalculate_round_stats(db, round_id, user_id)
    
    return {"message": "ショットを追加しました"}


@router.put("/{round_id}/shots/batch/update", response_model=dict)
async def update_shot_batch(
    round_id: str,
    shot: ShotCreate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """
    ショットを更新（バッチ対応版）
    """
    # ラウンドの存在確認とアクセス権限チェック
    round_repo = RoundRepository(db)
    round_data = await round_repo.get(round_id)
    if not round_data:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_data.user_id != user_id:
        raise ForbiddenException("このラウンドにアクセスする権限がありません")
    
    # ShotCreateをShotに変換
    shot_obj = Shot(
        hole_number=shot.hole_number,
        shot_number=shot.shot_number,
        club=shot.club,
        distance_remaining=shot.distance_remaining,
        lie=shot.lie,
        penalty=shot.penalty,
        holed=shot.holed,
        sg_value=shot.sg_value or 0
    )
    
    # バッチ更新
    shot_repo = ShotRepository(db)
    success = await shot_repo.update_shot_batch(round_id, shot_obj)
    
    if not success:
        raise Exception("ショットの更新に失敗しました")
    
    # ラウンド統計を再計算
    from app.services.round_stats import recalculate_round_stats
    await recalculate_round_stats(db, round_id, user_id)
    
    return {"message": "ショットを更新しました"}


@router.delete("/{round_id}/shots/batch/delete", response_model=dict)
async def delete_shot_batch(
    round_id: str,
    hole_number: int,
    shot_number: int,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """
    ショットを削除（バッチ対応版）
    """
    # ラウンドの存在確認とアクセス権限チェック
    round_repo = RoundRepository(db)
    round_data = await round_repo.get(round_id)
    if not round_data:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_data.user_id != user_id:
        raise ForbiddenException("このラウンドにアクセスする権限がありません")
    
    # バッチ削除
    shot_repo = ShotRepository(db)
    success = await shot_repo.delete_shot_batch(round_id, hole_number, shot_number)
    
    if not success:
        raise Exception("ショットの削除に失敗しました")
    
    # ラウンド統計を再計算
    from app.services.round_stats import recalculate_round_stats
    await recalculate_round_stats(db, round_id, user_id)
    
    return {"message": "ショットを削除しました"}
