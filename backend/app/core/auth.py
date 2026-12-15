"""
Firebase認証ユーティリティ
"""
from typing import Optional
import logging
import os

from fastapi import Depends, Header
from firebase_admin import auth
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.core.constants import ADMIN_EMAIL, is_app_admin_email
from app.core.exceptions import UnauthorizedException
from app.dependencies import get_firestore_client
from app.models.users import User
from app.repositories.users import UserRepository

logger = logging.getLogger(__name__)


async def verify_firebase_token(
    authorization: Optional[str] = Header(None),
    x_dev_user: Optional[str] = Header(None, alias="X-Dev-User"),
) -> dict:
    """
    Firebase IDトークンを検証。

    Development convenience: when FIRESTORE_ENV=dev, a request may include the
    X-Dev-User header to impersonate a user UID locally (no token required).

    Args:
        authorization: Authorizationヘッダー (Bearer {token})
        x_dev_user: X-Dev-User ヘッダー（dev モード専用のショートカット）

    Returns:
        デコードされたトークン（uid, emailなどを含む）または擬似トークン辞書

    Raises:
        UnauthorizedException: トークンが無効な場合
    """
    FIRESTORE_ENV = os.getenv("FIRESTORE_ENV", "prod")

    # Dev-mode impersonation
    if FIRESTORE_ENV == "dev" and x_dev_user:
        logger.info("Using X-Dev-User impersonation (dev mode) uid=%s", x_dev_user)
        return {"uid": x_dev_user}

    if not authorization:
        raise UnauthorizedException("Authorizationヘッダーが必要です")

    # "Bearer " プレフィックスを削除
    if not authorization.startswith("Bearer "):
        raise UnauthorizedException("不正なAuthorizationヘッダー形式です")

    token = authorization.replace("Bearer ", "")

    try:
        # Firebase Admin SDKでトークンを検証
        decoded_token = auth.verify_id_token(token)
        return decoded_token
    except auth.InvalidIdTokenError:
        logger.warning("Invalid Firebase ID token")
        raise UnauthorizedException("無効な認証トークンです")
    except auth.ExpiredIdTokenError:
        logger.warning("Expired Firebase ID token")
        raise UnauthorizedException("認証トークンの有効期限が切れています")
    except Exception as e:
        logger.error(f"Token verification error: {e}")
        raise UnauthorizedException("認証トークンの検証に失敗しました")


async def get_current_user_id(
    decoded_token: dict = Depends(verify_firebase_token),
) -> str:
    """
    現在のユーザーIDを取得

    Args:
        decoded_token: デコードされたFirebaseトークン

    Returns:
        ユーザーID (Firebase UID)
    """
    return decoded_token["uid"]


async def get_current_user(
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> User:
    """
    現在のユーザー情報を取得

    Args:
        user_id: ユーザーID
        db: Firestoreクライアント

    Returns:
        ユーザー情報

    Raises:
        UnauthorizedException: ユーザーが見つからない場合
    """
    user_repo = UserRepository(db)
    user = await user_repo.get(user_id)

    if not user:
        # ユーザーが存在しない場合は、Firebase Authから情報を取得して作成
        try:
            firebase_user = auth.get_user(user_id)
            is_admin = is_app_admin_email(firebase_user.email)
            user = User(
                id=user_id,
                email=firebase_user.email,
                display_name=firebase_user.display_name,
                photo_url=firebase_user.photo_url,
                is_admin=is_admin,
            )
            # Firestoreに保存
            user = await user_repo.create(user, document_id=user_id)
            logger.info(f"Created new user: {user_id}")
        except Exception as e:
            logger.error(f"Failed to get or create user {user_id}: {e}")
            raise UnauthorizedException("ユーザー情報の取得に失敗しました")

    user = await _ensure_admin_flag(user, user_repo)

    # sgtracker.local ドメインのメールアドレスを持つユーザーは強制的にパスワード変更を要求
    user = _ensure_requires_password_change_for_local_domain(user)

    # デバッグ: ユーザーデータをログ出力
    logger.info(f"[get_current_user] User data: {user.model_dump()}")
    logger.info(f"[get_current_user] is_temporary_account: {user.is_temporary_account}")
    logger.info(f"[get_current_user] requires_password_change: {user.requires_password_change}")

    # 最終アクティビティ時刻を更新（スロットリングあり）
    await user_repo.update_last_activity(user_id)

    return user


def _ensure_requires_password_change_for_local_domain(user: User) -> User:
    """
    sgtracker.local ドメインのメールアドレスを持つユーザーに対して
    requires_password_change フラグを true に設定する。
    
    これらのユーザーはメール再送信ができないため、
    メールアドレスとパスワードの変更を強制する。
    """
    if user.email and user.email.endswith("@sgtracker.local"):
        if not user.requires_password_change:
            return user.model_copy(update={"requires_password_change": True})
    return user


async def get_optional_current_user(
    authorization: Optional[str] = Header(None),
    x_dev_user: Optional[str] = Header(None, alias="X-Dev-User"),
    db: FirestoreClient = Depends(get_firestore_client),
) -> Optional[User]:
    """
    現在のユーザー情報を取得（オプショナル）
    認証が必須でないエンドポイント用

    Args:
        authorization: Authorizationヘッダー
        db: Firestoreクライアント

    Returns:
        ユーザー情報、認証されていない場合None
    """
    FIRESTORE_ENV = os.getenv("FIRESTORE_ENV", "prod")

    # Dev-mode impersonation if no Authorization provided
    if FIRESTORE_ENV == "dev" and not authorization and x_dev_user:
        try:
            user_id = x_dev_user
            user_repo = UserRepository(db)
            user = await user_repo.get(user_id)
            if not user:
                # create minimal user
                user = User(id=user_id, email=f"{user_id}@dev.local", display_name=user_id, photo_url=None)
                user = await user_repo.create(user, document_id=user_id)
            return await _ensure_admin_flag(user, user_repo)
        except Exception as e:
            logger.warning(f"Dev optional auth failed: {e}")
            return None

    if not authorization:
        return None

    try:
        decoded_token = await verify_firebase_token(authorization)
        user_id = decoded_token["uid"]

        user_repo = UserRepository(db)
        user = await user_repo.get(user_id)

        if not user:
            # ユーザーが存在しない場合は作成
            firebase_user = auth.get_user(user_id)
            is_admin = is_app_admin_email(firebase_user.email)
            user = User(
                id=user_id,
                email=firebase_user.email,
                display_name=firebase_user.display_name,
                photo_url=firebase_user.photo_url,
                is_admin=is_admin,
            )
            user = await user_repo.create(user, document_id=user_id)
            return await _ensure_admin_flag(user, user_repo)

        return await _ensure_admin_flag(user, user_repo)
    except Exception as e:
        logger.warning(f"Optional auth failed: {e}")
        return None


async def _ensure_admin_flag(user: User, user_repo: UserRepository) -> User:
    should_be_admin = is_app_admin_email(user.email)
    if user.is_admin == should_be_admin:
        return user

    updated_user = await user_repo.update(user.id, {"is_admin": should_be_admin})
    if updated_user:
        return updated_user

    return user.model_copy(update={"is_admin": should_be_admin})


async def get_admin_user(
    user: User = Depends(get_current_user),
) -> User:
    """
    管理者権限を持つユーザー情報を取得

    Args:
        user: 現在のユーザー

    Returns:
        管理者ユーザー情報

    Raises:
        UnauthorizedException: 管理者権限がない場合
    """
    if not user.is_admin:
        raise UnauthorizedException("この操作には管理者権限が必要です")
    
    return user
