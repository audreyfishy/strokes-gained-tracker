"""
ユーザー目標管理のAPIエンドポイント
"""
from typing import Optional
from fastapi import APIRouter, Depends
from google.cloud.firestore_v1 import Client as FirestoreClient
from pydantic import BaseModel, Field

from app.core.auth import get_current_user_id
from app.dependencies import get_firestore_client

router = APIRouter(prefix="/user", tags=["ユーザー"])


class UserGoals(BaseModel):
    """ユーザーの目標"""
    long_term: Optional[str] = Field(None, max_length=500, description="長期目標")
    mid_term: Optional[str] = Field(None, max_length=500, description="中期目標")
    short_term: Optional[str] = Field(None, max_length=500, description="短期目標")


@router.get("/goals", response_model=UserGoals)
async def get_user_goals(
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> UserGoals:
    """現在のユーザーの目標を取得"""
    from app.utils.firestore_names import collection_name
    
    doc_ref = db.collection(collection_name("user_goals")).document(user_id)
    doc = doc_ref.get()
    
    if doc.exists:
        data = doc.to_dict()
        return UserGoals(**data)
    else:
        # 目標が未設定の場合は空のオブジェクトを返す
        return UserGoals()


@router.put("/goals", response_model=UserGoals)
async def update_user_goals(
    goals: UserGoals,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> UserGoals:
    """現在のユーザーの目標を更新"""
    from datetime import datetime
    from app.utils.firestore_names import collection_name
    
    doc_ref = db.collection(collection_name("user_goals")).document(user_id)
    
    data = goals.model_dump(exclude_none=True)
    data["updated_at"] = datetime.utcnow()
    
    # ドキュメントが存在しない場合は作成
    doc = doc_ref.get()
    if not doc.exists:
        data["user_id"] = user_id
        data["created_at"] = datetime.utcnow()
    
    doc_ref.set(data, merge=True)
    
    return goals
