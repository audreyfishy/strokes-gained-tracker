"""
ユーザー関連のPydanticモデル
"""
import re
import uuid
from datetime import datetime
from enum import Enum
from typing import Optional, List, Annotated

from pydantic import BaseModel, Field, EmailStr, field_validator, AfterValidator


def validate_email_or_local(v: str) -> str:
    """メールアドレスのバリデーション（.localドメインも許可）"""
    # 基本的なメール形式のチェック（.localドメインも許可）
    email_pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
    if not re.match(email_pattern, v):
        raise ValueError('有効なメールアドレス形式ではありません')
    return v


# .localドメインも許可するメール型
FlexibleEmail = Annotated[str, AfterValidator(validate_email_or_local)]


class MembershipPlan(str, Enum):
    """メンバーシッププラン"""
    FREE = "free"
    PREMIUM = "premium"

    @property
    def level(self) -> int:
        """プランのレベルを返す"""
        return {
            MembershipPlan.FREE: 0,
            MembershipPlan.PREMIUM: 10,
        }[self]

    @property
    def display_name(self) -> str:
        """表示名を返す"""
        return {
            MembershipPlan.FREE: "無料会員",
            MembershipPlan.PREMIUM: "有料会員",
        }[self]


class User(BaseModel):
    """
    ユーザーモデル
    Firebase Authenticationと連携
    """
    id: str = Field(..., description="Firebase UID")
    email: FlexibleEmail = Field(..., description="メールアドレス")
    display_name: Optional[str] = Field(None, description="表示名")
    student_number: Optional[int] = Field(None, description="学生番号")
    school_year: Optional[int] = Field(None, description="学年")
    grade: Optional[int] = Field(None, description="学年(互換)")
    photo_url: Optional[str] = Field(None, description="プロフィール画像URL")
    is_admin: bool = Field(default=False, description="管理者権限")
    is_temporary_account: bool = Field(default=False, description="仮アカウントフラグ")
    requires_password_change: bool = Field(
        default=False,
        description="初回ログイン時にパスワード変更を要求するフラグ",
    )
    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")
    last_login_at: Optional[datetime] = Field(None, description="最終ログイン日時")
    last_activity_at: Optional[datetime] = Field(None, description="最終アクティビティ日時")
    last_round_date: Optional[str] = Field(None, description="最終ラウンド日付 (YYYY-MM-DD)")
    last_journal_date: Optional[str] = Field(None, description="最終日誌日付 (YYYY-MM-DD)")

    class Config:
        json_schema_extra = {
            "example": {
                "id": "firebase-uid-123",
                "email": "user@example.com",
                "display_name": "ゴルファー太郎",
                "photo_url": "https://example.com/photo.jpg",
            }
        }


class UserCreate(BaseModel):
    """ユーザー作成リクエスト"""
    id: str = Field(..., description="Firebase UID")
    email: FlexibleEmail
    display_name: Optional[str] = None
    student_number: Optional[int] = None
    school_year: Optional[int] = None
    grade: Optional[int] = None
    photo_url: Optional[str] = None
    is_temporary_account: bool = Field(default=False, description="仮アカウントフラグ")
    requires_password_change: bool = Field(
        default=False,
        description="初回ログイン時にパスワード変更を要求するフラグ",
    )


class UserUpdate(BaseModel):
    """ユーザー更新リクエスト"""
    display_name: Optional[str] = None
    student_number: Optional[int] = None
    school_year: Optional[int] = None
    grade: Optional[int] = None
    photo_url: Optional[str] = None
    is_temporary_account: Optional[bool] = None
    requires_password_change: Optional[bool] = None


class UserClubPreference(BaseModel):
    """
    ユーザーのクラブプリセット設定
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    user_id: str = Field(..., description="ユーザーID (Firebase UID)")
    clubs: List[str] = Field(default_factory=list, description="クラブのリスト")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")

    class Config:
        json_schema_extra = {
            "example": {
                "user_id": "firebase-uid-123",
                "clubs": ["ドライバー", "3W", "5W", "4I", "5I", "6I", "7I", "8I", "9I", "PW", "AW", "SW", "パター"],
            }
        }


class UserClubPreferenceUpdate(BaseModel):
    """クラブプリセット更新リクエスト"""
    clubs: List[str]


class UserMembership(BaseModel):
    """
    ユーザーメンバーシップ
    """
    user_id: str = Field(..., description="ユーザーID (Firebase UID)")
    plan: MembershipPlan = Field(default=MembershipPlan.FREE, description="プラン")
    activated_at: Optional[datetime] = Field(None, description="アクティベート日時")
    expires_at: Optional[datetime] = Field(None, description="有効期限")
    auto_renew: bool = Field(default=False, description="自動更新")
    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")

    @property
    def is_premium(self) -> bool:
        """プレミアム会員かどうか"""
        return self.plan == MembershipPlan.PREMIUM

    @property
    def is_active(self) -> bool:
        """メンバーシップが有効かどうか"""
        if self.expires_at is None:
            return True
        return datetime.utcnow() < self.expires_at

    @property
    def display_plan(self) -> str:
        """プラン表示名"""
        return self.plan.display_name

    class Config:
        json_schema_extra = {
            "example": {
                "user_id": "firebase-uid-123",
                "plan": "premium",
                "activated_at": "2024-01-01T00:00:00Z",
                "expires_at": "2025-01-01T00:00:00Z",
                "auto_renew": True,
            }
        }


class MembershipActivationRequest(BaseModel):
    """メンバーシップアクティベーションリクエスト"""
    plan: Optional[MembershipPlan] = None
    expires_at: Optional[datetime] = None
    auto_renew: Optional[bool] = None


class MembershipActivationCode(BaseModel):
    """
    メンバーシップアクティベーションコード
    """
    id: str = Field(default_factory=lambda: uuid.uuid4().hex, description="コードID")
    code: str = Field(default_factory=lambda: uuid.uuid4().hex, description="アクティベーションコード")
    plan: MembershipPlan = Field(default=MembershipPlan.PREMIUM, description="プラン")
    note: str = Field(default="", description="メモ")
    max_uses: int = Field(default=1, ge=1, description="最大使用回数")
    use_count: int = Field(default=0, ge=0, description="使用回数")
    expires_at: Optional[datetime] = Field(None, description="有効期限")
    created_by: Optional[str] = Field(None, description="作成者のユーザーID")
    last_redeemed_at: Optional[datetime] = Field(None, description="最終使用日時")
    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")

    @field_validator("max_uses")
    @classmethod
    def validate_max_uses(cls, v: int) -> int:
        """max_usesが1以上であることを検証"""
        if v < 1:
            raise ValueError("max_uses は1以上に設定してください")
        return v

    def is_active(self) -> bool:
        """コードが有効かどうか"""
        if self.expires_at and datetime.utcnow() > self.expires_at:
            return False
        return self.use_count < self.max_uses

    class Config:
        json_schema_extra = {
            "example": {
                "code": "abc123def456",
                "plan": "premium",
                "note": "キャンペーンコード",
                "max_uses": 10,
                "use_count": 3,
                "expires_at": "2025-12-31T23:59:59Z",
            }
        }


class MembershipActivationCodeCreate(BaseModel):
    """アクティベーションコード作成リクエスト"""
    plan: MembershipPlan = MembershipPlan.PREMIUM
    note: str = ""
    max_uses: int = Field(default=1, ge=1)
    expires_at: Optional[datetime] = None


class MembershipActivationCodeRedeem(BaseModel):
    """アクティベーションコード使用リクエスト"""
    code: str = Field(..., description="アクティベーションコード")
