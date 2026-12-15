"""
公開(ゲスト)アクセス用のAPIエンドポイント
認証不要でアクセス可能
"""
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.core.exceptions import NotFoundException
from app.dependencies import get_firestore_client
from app.models.rounds import Round, RoundHole, Shot
from app.repositories.rounds import (
    RoundRepository,
    RoundHoleRepository,
    RoundRepository,
    RoundHoleRepository,
)
from app.repositories.round_shots import RoundShotsRepository
from app.repositories.users import UserRepository

router = APIRouter(prefix="/public/rounds", tags=["公開ラウンド"])


async def get_round_by_share_token(
    db: FirestoreClient,
    share_token: str
) -> Round:
    """
    共有トークンでラウンドを取得
    
    Args:
        db: Firestoreクライアント
        share_token: 共有トークン
        
    Returns:
        Round: ラウンドオブジェクト
        
    Raises:
        NotFoundException: トークンが無効または見つからない
        HTTPException: 公開設定により閲覧不可
    """
    from app.models.rounds import Visibility
    
    round_repo = RoundRepository(db)
    
    # share_tokenでラウンドを検索
    rounds = await round_repo.list_by_share_token(share_token)
    
    if not rounds or len(rounds) == 0:
        raise NotFoundException("共有リンクが無効です")
    
    round_obj = rounds[0]
    
    # 公開設定をチェック - privateの場合はアクセス拒否
    if round_obj.visibility == Visibility.PRIVATE:
        raise HTTPException(
            status_code=403,
            detail="このラウンドは非公開に設定されています。オーナーが公開設定を変更したため、共有リンクは無効になりました。"
        )
    
    # ユーザー名を取得して付加
    if not round_obj.user_name:
        user_repo = UserRepository(db)
        owner = await user_repo.get(round_obj.user_id)
        if owner:
            round_obj.user_name = owner.display_name or owner.email or "Unknown"
    
    return round_obj


@router.get("/share/{share_token}", response_model=Round)
async def get_shared_round(
    share_token: str,
    db: FirestoreClient = Depends(get_firestore_client),
) -> Round:
    """
    共有トークンでラウンドの詳細を取得（認証不要）
    
    このエンドポイントはゲストユーザーが共有リンクからラウンドを閲覧するために使用されます。
    認証は不要ですが、有効な共有トークンが必要です。
    """
    return await get_round_by_share_token(db, share_token)


@router.get("/share/{share_token}/holes", response_model=List[RoundHole])
async def get_shared_round_holes(
    share_token: str,
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[RoundHole]:
    """
    共有トークンでラウンドのホール別スコアを取得（認証不要）
    """
    # まず、トークンが有効かを確認
    round_obj = await get_round_by_share_token(db, share_token)
    
    # ホールデータを取得
    hole_repo = RoundHoleRepository(db)
    holes = await hole_repo.list_by_round(round_obj.id)
    return holes


@router.get("/share/{share_token}/shots", response_model=List[Shot])
async def get_shared_round_shots(
    share_token: str,
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[Shot]:
    """
    共有トークンでラウンドのショットデータを取得（認証不要）
    """
    # まず、トークンが有効かを確認
    round_obj = await get_round_by_share_token(db, share_token)
    
    # ショットデータを取得
    shot_repo = RoundShotsRepository(db)
    shots = await shot_repo.get_round_shots(round_obj.id)
    return shots
