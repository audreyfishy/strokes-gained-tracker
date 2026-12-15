"""
認証関連のAPIエンドポイント
"""
from fastapi import APIRouter, Depends
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.core.auth import get_current_user
from app.dependencies import get_firestore_client
from app.models.users import User

router = APIRouter(prefix="/auth", tags=["認証"])


@router.get("/me", response_model=User)
async def get_me(
    current_user: User = Depends(get_current_user),
) -> User:
    """
    現在ログインしているユーザー情報を取得

    Firebase AuthenticationのIDトークンから認証し、
    ユーザー情報を返します。

    Returns:
        ユーザー情報
    """
    print(f"[/auth/me] Returning user: {current_user.model_dump()}")
    return current_user


@router.get("/health")
async def auth_health() -> dict:
    """
    認証機能のヘルスチェック

    Returns:
        ステータス情報
    """
    return {
        "status": "healthy",
        "service": "authentication",
    }
