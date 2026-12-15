"""
トレーニング記録関連のPydanticモデル
"""
from __future__ import annotations

from datetime import datetime
from typing import List, Optional
from uuid import uuid4

from pydantic import BaseModel, Field


class TrainingExercise(BaseModel):
    """トレーニング種目の記録"""

    id: str = Field(default_factory=lambda: uuid4().hex, description="エクササイズID")
    exercise_name: str = Field(..., description="種目名")
    exercise_reading: Optional[str] = Field(None, description="読み仮名（ひらがな）")
    reps: str = Field(..., description="回数（文字列入力対応）")
    weight: Optional[str] = Field(None, description="重量 (kg)")
    notes: Optional[str] = Field(None, description="メモ")
    recorded_at: datetime = Field(..., description="記録日時 (ISO datetime)")


class TrainingSession(BaseModel):
    """トレーニングセッション (1日単位)"""

    id: Optional[str] = Field(default_factory=lambda: uuid4().hex, description="セッションID")
    user_id: str = Field(..., description="ユーザーID")
    session_date: str = Field(..., description="セッション日付 YYYY-MM-DD")
    exercises: List[TrainingExercise] = Field(default_factory=list, description="種目一覧")
    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")


class TrainingSessionUpsertRequest(BaseModel):
    """トレーニングセッションの作成・更新リクエスト"""

    id: Optional[str] = Field(None, description="既存セッションID")
    session_date: str = Field(..., description="セッション日付 YYYY-MM-DD")
    exercises: List[TrainingExercise] = Field(default_factory=list, description="種目一覧")


class TrainingSessionListQuery(BaseModel):
    """クエリパラメータのバリデーション用"""

    start_date: Optional[str] = None
    end_date: Optional[str] = None
    session_date: Optional[str] = None
    limit: Optional[int] = Field(default=90, ge=1, le=365)
