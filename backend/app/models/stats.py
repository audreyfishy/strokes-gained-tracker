from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class UserStatsSummaryRound(BaseModel):
    """統計サマリー計算に使用する最新ラウンド情報。"""

    round_id: Optional[str] = Field(None, description="ラウンドID")
    played_at: Optional[datetime] = Field(None, description="プレー日")
    holes_played: Optional[int] = Field(None, description="プレーホール数（18, 9等）")
    total_strokes: Optional[int] = Field(None, alias="total_score", description="合計打数")
    to_par: Optional[int] = Field(None, description="対パー")
    putts: Optional[int] = Field(None, description="総パット数")
    sg_total: Optional[float] = Field(None, description="SG合計")
    sg_off_tee: Optional[float] = Field(None, description="SGティーショット")
    sg_approach: Optional[float] = Field(None, description="SGアプローチ")
    sg_around_green: Optional[float] = Field(None, description="SGアラウンド")
    sg_putting: Optional[float] = Field(None, description="SGパット")
    # ハーフベスト計算用：18ホールラウンドの場合の前半・後半スコア
    front_nine_strokes: Optional[int] = Field(None, description="前半（1-9H）の合計打数")
    back_nine_strokes: Optional[int] = Field(None, description="後半（10-18H）の合計打数")
    
    class Config:
        populate_by_name = True


class UserStatsSummary(BaseModel):
    """キャッシュ済みのユーザー統計サマリー。"""

    id: Optional[str] = Field(default=None, description="ドキュメントID")
    user_id: str = Field(..., description="Firebase UID")
    stats_by_limit: Dict[str, Dict[str, Any]] = Field(default_factory=dict, description="limit毎の統計サマリー")
    recent_rounds: List[UserStatsSummaryRound] = Field(
        default_factory=list,
        description="統計対象として保持している最新ラウンド",
    )
    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")

    class Config:
        json_schema_extra = {
            "example": {
                "user_id": "uid-123",
                "stats_by_limit": {
                    "10": {
                        "rounds_count": 5,
                        "avg_score": 78.2,
                    }
                },
                "recent_rounds": [
                    {
                        "round_id": "round-1",
                        "played_at": "2024-01-01T00:00:00Z",
                        "total_strokes": 78,
                        "sg_total": 0.5,
                    }
                ],
            }
        }
