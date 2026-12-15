"""
トレーニング記録APIエンドポイント
"""
from __future__ import annotations

import traceback
from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.core.auth import get_current_user_id
from app.core.exceptions import ForbiddenException, NotFoundException
from app.dependencies import get_firestore_client
from app.models.training import (
    TrainingSession,
    TrainingSessionUpsertRequest,
)
from app.repositories.training_sessions import TrainingSessionRepository

router = APIRouter(prefix="/training", tags=["トレーニング"])


@router.get("/sessions", response_model=List[TrainingSession])
async def list_training_sessions(
    session_date: Optional[str] = Query(None, description="対象日 (YYYY-MM-DD)"),
    start_date: Optional[str] = Query(None, description="開始日 (YYYY-MM-DD)"),
    end_date: Optional[str] = Query(None, description="終了日 (YYYY-MM-DD)"),
    limit: Optional[int] = Query(90, ge=1, le=365, description="取得件数上限"),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[TrainingSession]:
    try:
        print(f"[Training API] list_training_sessions called for user_id={user_id}")
        repo = TrainingSessionRepository(db)
        sessions = await repo.list_by_user(
            user_id=user_id,
            session_date=session_date,
            start_date=start_date,
            end_date=end_date,
            limit=limit,
        )
        print(f"[Training API] Returning {len(sessions)} sessions")
        return sessions
    except Exception as e:
        print(f"[Training API] ERROR: {type(e).__name__}: {e}")
        print(f"[Training API] Traceback: {traceback.format_exc()}")
        raise


@router.post("/sessions", response_model=TrainingSession, status_code=201)
async def upsert_training_session(
    payload: TrainingSessionUpsertRequest,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> TrainingSession:
    repo = TrainingSessionRepository(db)

    existing: Optional[TrainingSession] = None
    if payload.id:
        existing = await repo.get(payload.id)
        if existing and existing.user_id != user_id:
            raise ForbiddenException("このトレーニングセッションを編集する権限がありません")

    if not existing:
        existing = await repo.get_by_session_date(user_id, payload.session_date)

    exercises_payload = [exercise.model_dump() for exercise in payload.exercises]

    if existing:
        updated = await repo.update(
            existing.id,
            {
                "session_date": payload.session_date,
                "exercises": exercises_payload,
            },
        )
        if not updated:
            raise NotFoundException("トレーニングセッションの更新に失敗しました")
        return updated

    session = TrainingSession(
        id=payload.id,
        user_id=user_id,
        session_date=payload.session_date,
        exercises=payload.exercises,
    )
    created = await repo.create(session, document_id=session.id)
    return created


@router.delete("/sessions/{session_id}", status_code=204)
async def delete_training_session(
    session_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    repo = TrainingSessionRepository(db)
    session = await repo.get(session_id)
    if not session:
        raise NotFoundException("トレーニングセッションが見つかりません")
    if session.user_id != user_id:
        raise ForbiddenException("このトレーニングセッションを削除する権限がありません")
    await repo.delete(session_id)
    return None
