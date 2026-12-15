"""
仮アカウント設定用のAPIエンドポイント
"""
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from firebase_admin import auth as firebase_auth
from firebase_admin.exceptions import FirebaseError
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.core.auth import get_current_user
from app.dependencies import get_firestore_client
from app.models.users import User
from app.repositories.users import UserRepository

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/temporary-account", tags=["仮アカウント"])


class UpdateEmailAndPasswordRequest(BaseModel):
    """メールアドレスとパスワード更新リクエスト"""
    new_email: EmailStr
    new_password: str
    new_display_name: Optional[str] = None


@router.post("/complete-setup")
async def complete_account_setup(
    request: UpdateEmailAndPasswordRequest,
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """
    仮アカウントの設定を完了する
    
    メールアドレスとパスワードを更新し、is_temporary_accountフラグをFalseに設定する
    
    対象ユーザー:
    - 仮アカウント (is_temporary_account=True)
    - パスワード変更必須 (requires_password_change=True)
    - sgtracker.local ドメインのメールアドレスを持つユーザー
    """
    # sgtracker.local ドメインのユーザーかどうか
    is_local_domain_user = current_user.email and current_user.email.endswith("@sgtracker.local")
    
    # 仮アカウントでもパスワード変更必須でもなく、sgtracker.localでもない場合はエラー
    if not current_user.is_temporary_account and not current_user.requires_password_change and not is_local_domain_user:
        raise HTTPException(status_code=400, detail="この操作は仮アカウントまたは再設定が必要なアカウントのみ実行できます")
    
    # パスワードの長さチェック（Firebase Authは6文字以上を要求）
    if len(request.new_password) < 6:
        raise HTTPException(status_code=400, detail="パスワードは6文字以上で設定してください")
    
    logger.info(f"[complete-setup] Starting for user: {current_user.id}, email: {current_user.email}")
    logger.info(f"[complete-setup] New email: {request.new_email}")
    
    try:
        # Firebase Admin SDKでメールアドレスとパスワードを更新
        update_params = {
            "email": request.new_email,
            "password": request.new_password,
            "email_verified": True,  # 管理者が作成したアカウントなのでメール確認済みとする
        }
        
        # 表示名が指定されている場合は追加
        if request.new_display_name:
            update_params["display_name"] = request.new_display_name.strip()
        
        logger.info(f"[complete-setup] Calling firebase_auth.update_user for uid: {current_user.id}")
        firebase_auth.update_user(current_user.id, **update_params)
        logger.info(f"[complete-setup] Firebase Auth update succeeded")
        
        # Firestoreでis_temporary_accountをFalseに、メールアドレスも更新
        firestore_update = {
            "email": request.new_email,
            "is_temporary_account": False,
            "requires_password_change": False,
        }
        
        # 表示名も更新
        if request.new_display_name:
            firestore_update["display_name"] = request.new_display_name.strip()
        
        user_repo = UserRepository(db)
        updated_user = await user_repo.update(current_user.id, firestore_update)
        logger.info(f"[complete-setup] Firestore update succeeded")
        
        return {
            "success": True,
            "message": "アカウント設定が完了しました",
            "user": updated_user
        }
        
    except firebase_auth.EmailAlreadyExistsError:
        logger.error(f"[complete-setup] Email already exists: {request.new_email}")
        raise HTTPException(status_code=409, detail="このメールアドレスは既に使用されています")
    except firebase_auth.InvalidPasswordError as e:
        logger.error(f"[complete-setup] Invalid password: {e}")
        raise HTTPException(status_code=400, detail="パスワードが要件を満たしていません。6文字以上で設定してください")
    except FirebaseError as e:
        logger.error(f"[complete-setup] Firebase error: {type(e).__name__}: {e.code} - {e.message}")
        if "EMAIL_EXISTS" in str(e):
            raise HTTPException(status_code=409, detail="このメールアドレスは既に使用されています")
        elif "WEAK_PASSWORD" in str(e):
            raise HTTPException(status_code=400, detail="パスワードが弱すぎます。6文字以上で設定してください")
        raise HTTPException(status_code=500, detail=f"アカウント設定に失敗しました: {e.message}")
    except Exception as e:
        logger.error(f"[complete-setup] Unexpected error: {type(e).__name__}: {e}")
        import traceback
        logger.error(f"[complete-setup] Traceback: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=f"アカウント設定に失敗しました: {str(e)}")
