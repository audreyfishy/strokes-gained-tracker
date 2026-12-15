"""
ユーザー管理のAPIエンドポイント
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.core.auth import get_current_user, get_current_user_id
from app.core.exceptions import NotFoundException, ForbiddenException
from app.dependencies import get_firestore_client
from app.models.users import (
    User,
    UserUpdate,
    UserClubPreference,
    UserClubPreferenceUpdate,
    UserMembership,
    MembershipActivationRequest,
    MembershipActivationCodeRedeem,
)
from app.repositories.users import (
    UserRepository,
    UserClubPreferenceRepository,
    UserMembershipRepository,
    MembershipActivationCodeRepository,
)

router = APIRouter(prefix="/users", tags=["ユーザー"])


@router.get("/me", response_model=User)
async def get_current_user_info(
    current_user: User = Depends(get_current_user),
) -> User:
    """現在のユーザー情報を取得"""
    return current_user


@router.patch("/me", response_model=User)
async def update_current_user(
    user_update: UserUpdate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> User:
    """現在のユーザー情報を更新"""
    user_repo = UserRepository(db)
    
    updates = user_update.model_dump(exclude_none=True)
    updated_user = await user_repo.update(user_id, updates)
    
    if not updated_user:
        raise NotFoundException("ユーザーが見つかりません")
    
    return updated_user


# クラブプリセット
@router.get("/me/clubs", response_model=UserClubPreference)
async def get_club_preferences(
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> UserClubPreference:
    """クラブプリセットを取得"""
    pref_repo = UserClubPreferenceRepository(db)
    preferences = await pref_repo.get_by_user_id(user_id)
    
    if not preferences:
        # 存在しない場合は空のプリセットを作成
        preferences = UserClubPreference(user_id=user_id, clubs=[])
        preferences = await pref_repo.create(preferences)
    
    return preferences


@router.put("/me/clubs", response_model=UserClubPreference)
async def update_club_preferences(
    clubs_update: UserClubPreferenceUpdate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> UserClubPreference:
    """クラブプリセットを更新"""
    pref_repo = UserClubPreferenceRepository(db)
    preferences = await pref_repo.set_clubs(user_id, clubs_update.clubs)
    return preferences


# メンバーシップ
@router.get("/me/membership", response_model=UserMembership)
async def get_membership(
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> UserMembership:
    """メンバーシップ情報を取得"""
    membership_repo = UserMembershipRepository(db)
    membership = await membership_repo.get_or_create(user_id)
    return membership


@router.post("/me/membership/activate", response_model=UserMembership)
async def activate_membership(
    activation: MembershipActivationRequest,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> UserMembership:
    """メンバーシップをアクティベート"""
    membership_repo = UserMembershipRepository(db)
    
    membership = await membership_repo.activate(
        user_id=user_id,
        plan=activation.plan,
        expires_at=activation.expires_at,
        auto_renew=activation.auto_renew,
    )
    
    return membership


@router.post("/me/membership/redeem", response_model=UserMembership)
async def redeem_activation_code(
    redeem_request: MembershipActivationCodeRedeem,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> UserMembership:
    """アクティベーションコードを使用"""
    code_repo = MembershipActivationCodeRepository(db)
    membership_repo = UserMembershipRepository(db)
    
    # コードを取得
    activation_code = await code_repo.get_by_code(redeem_request.code)
    
    if not activation_code:
        raise NotFoundException("アクティベーションコードが見つかりません")
    
    if not activation_code.is_active():
        raise ForbiddenException("このアクティベーションコードは使用できません")
    
    # メンバーシップをアクティベート
    membership = await membership_repo.activate(
        user_id=user_id,
        plan=activation_code.plan,
    )
    
    # 使用回数をインクリメント
    await code_repo.increment_use_count(activation_code.id)
    
    return membership
