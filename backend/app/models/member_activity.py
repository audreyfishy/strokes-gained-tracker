from typing import List, Optional
from pydantic import BaseModel, Field
from datetime import datetime


class MemberActivitySummary(BaseModel):
    """メンバーの活動サマリー"""
    user_id: str = Field(..., description="ユーザーID")
    display_name: str = Field(..., description="表示名")
    last_round_date: Optional[str] = Field(None, description="最終ラウンド日付")
    last_journal_date: Optional[str] = Field(None, description="最終日誌記録日付")


class MemberActivityResponse(BaseModel):
    """メンバー活動レスポンス"""
    members: List[MemberActivitySummary] = Field(..., description="メンバー活動リスト")
