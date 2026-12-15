"""
アカウントのメールアドレス・パスワードを安全に更新するAPI
"""
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from firebase_admin import auth as firebase_auth
from google.cloud.firestore_v1 import Client as FirestoreClient
from pydantic import BaseModel, EmailStr, Field

from app.config import get_settings
from app.core.auth import get_current_user
from app.dependencies import get_firestore_client
from app.models.users import User
from app.repositories.users import UserRepository


router = APIRouter(prefix="/account-security", tags=["アカウントセキュリティ"])
settings = get_settings()


class EmailChangeRequest(BaseModel):
    """メールアドレス変更リクエスト"""

    current_password: str = Field(..., min_length=6, max_length=128)
    new_email: EmailStr


class PasswordChangeRequest(BaseModel):
    """パスワード変更リクエスト"""

    current_password: str = Field(..., min_length=6, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)


class DisplayNameChangeRequest(BaseModel):
    """表示名変更リクエスト"""

    new_display_name: str = Field(..., min_length=1, max_length=50)


class SecurityActionResponse(BaseModel):
    """共通レスポンス"""

    success: bool = True
    message: str
    verification_link: Optional[str] = None


async def _verify_current_password(email: Optional[str], password: str) -> None:
    """Identity Toolkit経由で現在のパスワードを検証"""

    if not email:
        raise HTTPException(status_code=400, detail="メールアドレスが登録されていません")

    endpoint = (
        f"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword"
        f"?key={settings.firebase_api_key}"
    )

    payload = {
        "email": email,
        "password": password,
        "returnSecureToken": False,
    }

    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.post(endpoint, json=payload)

    if response.status_code == 200:
        return

    error_code = response.json().get("error", {}).get("message", "")

    if error_code in {"INVALID_PASSWORD", "EMAIL_NOT_FOUND"}:
        raise HTTPException(status_code=400, detail="現在のパスワードが正しくありません")
    if error_code == "TOO_MANY_ATTEMPTS_TRY_LATER":
        raise HTTPException(status_code=429, detail="試行回数が多すぎます。しばらくしてから再実行してください")

    raise HTTPException(status_code=502, detail="認証サーバーでエラーが発生しました")


@router.post("/change-email", response_model=SecurityActionResponse)
async def change_email(
    request: EmailChangeRequest,
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """メールアドレスを安全に更新"""

    normalized_current = (current_user.email or "").lower()
    normalized_new = request.new_email.lower()
    if normalized_current == normalized_new:
        raise HTTPException(status_code=400, detail="現在と異なるメールアドレスを指定してください")

    await _verify_current_password(current_user.email, request.current_password)

    try:
        firebase_auth.update_user(
            current_user.id,
            email=request.new_email,
            email_verified=False,
        )
    except firebase_auth.EmailAlreadyExistsError:
        raise HTTPException(status_code=409, detail="このメールアドレスは既に使用されています")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"メールアドレスの更新に失敗しました: {exc}")

    user_repo = UserRepository(db)
    await user_repo.update(current_user.id, {"email": request.new_email})

    verification_link: Optional[str] = None
    try:
        verification_link = firebase_auth.generate_email_verification_link(request.new_email)
    except Exception:
        # メール送信を別途行うため、リンク生成失敗は致命的ではない
        verification_link = None

    return SecurityActionResponse(
        message="メールアドレスを更新しました。再ログインして確認メールをチェックしてください。",
        verification_link=verification_link,
    )


@router.post("/change-password", response_model=SecurityActionResponse)
async def change_password(
    request: PasswordChangeRequest,
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """パスワードを安全に更新"""

    if request.current_password == request.new_password:
        raise HTTPException(status_code=400, detail="新しいパスワードは現在のパスワードと異なる必要があります")

    await _verify_current_password(current_user.email, request.current_password)

    try:
        firebase_auth.update_user(
            current_user.id,
            password=request.new_password,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"パスワードの更新に失敗しました: {exc}")

    user_repo = UserRepository(db)
    await user_repo.update(current_user.id, {"requires_password_change": False})

    return SecurityActionResponse(
        message="パスワードを更新しました。セキュリティのため再ログインしてください。",
    )


@router.post("/change-display-name", response_model=SecurityActionResponse)
async def change_display_name(
    request: DisplayNameChangeRequest,
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """表示名を更新"""
    
    new_name = request.new_display_name.strip()
    if not new_name:
        raise HTTPException(status_code=400, detail="表示名を入力してください")
    
    if len(new_name) > 50:
        raise HTTPException(status_code=400, detail="表示名は50文字以内で入力してください")
    
    try:
        # Firestoreのユーザー情報を更新
        user_repo = UserRepository(db)
        await user_repo.update(current_user.id, {"display_name": new_name})
        
        # Firebaseのdisplay_nameも更新
        firebase_auth.update_user(current_user.id, display_name=new_name)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"表示名の更新に失敗しました: {exc}")
    
    return SecurityActionResponse(
        message="表示名を更新しました。",
    )
