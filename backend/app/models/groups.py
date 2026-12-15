"""
グループ比較関連のPydanticモデル
"""
import secrets
import string
from datetime import datetime
from enum import Enum
from typing import Optional, List, Dict, Any

from pydantic import BaseModel, Field


class ContentType(str, Enum):
    """共有コンテンツのタイプ"""
    ROUND = "round"
    JOURNAL = "journal"
    SG_STATS = "sg_stats"
    TRAINING = "training"

    @property
    def display_name(self) -> str:
        """表示名を返す"""
        return {
            ContentType.ROUND: "ラウンド",
            ContentType.JOURNAL: "日誌",
            ContentType.SG_STATS: "SG統計",
            ContentType.TRAINING: "トレーニング",
        }[self]


class ActivityType(str, Enum):
    """アクティビティタイプ"""
    MEMBER_JOINED = "member_joined"
    CONTENT_SHARED = "content_shared"
    ACHIEVEMENT = "achievement"
    COMMENT_ADDED = "comment_added"

    @property
    def display_name(self) -> str:
        """表示名を返す"""
        return {
            ActivityType.MEMBER_JOINED: "メンバー参加",
            ActivityType.CONTENT_SHARED: "コンテンツ共有",
            ActivityType.ACHIEVEMENT: "実績達成",
            ActivityType.COMMENT_ADDED: "コメント投稿",
        }[self]


class GroupRole(str, Enum):
    """グループ内の役割"""
    ADMIN = "admin"
    MEMBER = "member"

    @property
    def display_name(self) -> str:
        """表示名を返す"""
        return {
            GroupRole.ADMIN: "管理者",
            GroupRole.MEMBER: "メンバー",
        }[self]


def generate_invite_token(length: int = 24) -> str:
    """招待トークンを生成 (URLで問題になりにくい英数字のみを使用)"""
    alphabet = string.ascii_letters + string.digits
    return ''.join(secrets.choice(alphabet) for _ in range(length))

class SGComparisonGroup(BaseModel):
    """
    SG比較グループ
    複数ユーザーのSG統計を比較するためのグループ
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    owner_id: str = Field(..., description="オーナーのユーザーID (Firebase UID)")
    name: str = Field(..., max_length=128, description="グループ名")
    invite_token: str = Field(
        default_factory=generate_invite_token,
        description="招待トークン"
    )
    active_invite_tokens: List[str] = Field(default_factory=list, description="有効な招待トークン一覧")
    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    goals: Dict[str, str] = Field(default_factory=dict, description="グループ目標 (long_term, mid_term, short_term)")
    member_ids: List[str] = Field(default_factory=list, description="メンバーのユーザーID一覧（非正規化）")

    @staticmethod
    def generate_invite_token() -> str:
        """後方互換性または手動呼び出し用"""
        return generate_invite_token()

    class Config:
        json_schema_extra = {
            "example": {
                "owner_id": "firebase-uid-123",
                "name": "大学ゴルフ部",
                "invite_token": "abcdef123456ghijkl789",
            }
        }


class SGComparisonGroupCreate(BaseModel):
    """グループ作成リクエスト"""
    name: str = Field(..., max_length=128)


class SGComparisonGroupUpdate(BaseModel):
    """グループ更新リクエスト"""
    name: Optional[str] = Field(None, max_length=128)
    goals: Optional[Dict[str, str]] = Field(None, description="グループ目標 (long_term, mid_term, short_term)")


class GroupMembership(BaseModel):
    """
    グループメンバーシップ
    ユーザーとグループの所属関係
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    group_id: str = Field(..., description="グループID")
    user_id: str = Field(..., description="ユーザーID (Firebase UID)")
    role: GroupRole = Field(default=GroupRole.MEMBER, description="役割")
    joined_at: datetime = Field(default_factory=datetime.utcnow, description="参加日時")
    exclude_from_rankings: bool = Field(default=False, description="ランキングから除外するかどうか")

    class Config:
        json_schema_extra = {
            "example": {
                "group_id": "group-456",
                "user_id": "firebase-uid-123",
                "role": "member",
                "exclude_from_rankings": False,
            }
        }


class GroupMembershipCreate(BaseModel):
    """メンバーシップ作成リクエスト"""
    role: GroupRole = GroupRole.MEMBER
    exclude_from_rankings: bool = False


class GroupMembershipUpdate(BaseModel):
    """メンバーシップ更新リクエスト"""
    role: Optional[GroupRole] = None
    exclude_from_rankings: Optional[bool] = None


class GroupJoinRequest(BaseModel):
    """グループ参加リクエスト"""
    invite_token: str = Field(..., description="招待トークン")


class GroupSharedContent(BaseModel):
    """
    グループ共有コンテンツ
    グループに共有されたコンテンツの参照を管理
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    group_id: str = Field(..., description="グループID")
    user_id: str = Field(..., description="投稿者のユーザーID")
    content_type: ContentType = Field(..., description="コンテンツタイプ")
    content_id: str = Field(..., description="元のコンテンツID（round_id, journal_entry_idなど）")
    title: str = Field(default="", max_length=200, description="タイトル")
    description: str = Field(default="", max_length=500, description="説明")
    shared_at: datetime = Field(default_factory=datetime.utcnow, description="共有日時")
    
    # メタデータ（各コンテンツタイプごとに異なる）
    metadata: Dict[str, Any] = Field(default_factory=dict, description="コンテンツメタデータ")
    
    # リアクション
    like_count: int = Field(default=0, ge=0, description="いいね数")
    comment_count: int = Field(default=0, ge=0, description="コメント数")

    class Config:
        json_schema_extra = {
            "example": {
                "group_id": "group-123",
                "user_id": "user-456",
                "content_type": "round",
                "content_id": "round-789",
                "title": "月例競技ラウンド",
                "description": "○○カントリークラブでの月例競技結果",
                "metadata": {
                    "course_name": "○○カントリークラブ",
                    "total_strokes": 85,
                    "to_par": 13,
                    "sg_total": -1.5,
                    "played_at": "2024-01-15"
                },
                "like_count": 5,
                "comment_count": 3
            }
        }


class GroupSharedContentCreate(BaseModel):
    """共有コンテンツ作成リクエスト"""
    content_type: ContentType
    content_id: str
    title: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=500)
    metadata: Dict[str, Any] = Field(default_factory=dict)


class GroupActivity(BaseModel):
    """
    グループアクティビティ
    グループ内のアクティビティフィードを生成
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    group_id: str = Field(..., description="グループID")
    user_id: str = Field(..., description="アクション実行者のユーザーID")
    activity_type: ActivityType = Field(..., description="アクティビティタイプ")
    content_id: Optional[str] = Field(None, description="関連コンテンツID")
    description: str = Field(..., description="アクティビティの説明文")
    metadata: Dict[str, Any] = Field(default_factory=dict, description="追加メタデータ")
    created_at: datetime = Field(default_factory=datetime.utcnow, description="発生日時")

    class Config:
        json_schema_extra = {
            "example": {
                "group_id": "group-123",
                "user_id": "user-456",
                "activity_type": "content_shared",
                "content_id": "shared-789",
                "description": "山田太郎さんがラウンドを共有しました",
                "metadata": {
                    "content_type": "round",
                    "title": "月例競技ラウンド"
                }
            }
        }


class RankingCategory(str, Enum):
    """ランキングカテゴリ"""
    SG_TOTAL = "sg_total"
    SG_OFF_TEE = "sg_off_tee"
    SG_APPROACH = "sg_approach"
    SG_AROUND_GREEN = "sg_around_green"
    SG_PUTTING = "sg_putting"
    AVG_SCORE = "avg_score"
    BEST_SCORE = "best_score"
    BEST_HALF_SCORE = "best_half_score"
    ROUND_COUNT = "round_count"
    PRACTICE_TIME = "practice_time"
    TRAINING_TIME = "training_time"
    PRACTICE_BALLS = "practice_balls"
    JOURNAL_COUNT = "journal_count"  # 日誌記録数
    HANDICAP_INDEX = "handicap_index"

    @property
    def display_name(self) -> str:
        """表示名を返す"""
        return {
            RankingCategory.SG_TOTAL: "SG Total",
            RankingCategory.SG_OFF_TEE: "SG Off the Tee",
            RankingCategory.SG_APPROACH: "SG Approach",
            RankingCategory.SG_AROUND_GREEN: "SG Around Green",
            RankingCategory.SG_PUTTING: "SG Putting",
            RankingCategory.AVG_SCORE: "平均スコア",
            RankingCategory.BEST_SCORE: "ベストスコア",
            RankingCategory.BEST_HALF_SCORE: "ハーフベスト",
            RankingCategory.ROUND_COUNT: "ラウンド数",
            RankingCategory.PRACTICE_TIME: "練習時間",
            RankingCategory.TRAINING_TIME: "トレーニング時間",
            RankingCategory.PRACTICE_BALLS: "練習球数",
            RankingCategory.JOURNAL_COUNT: "日誌記録数",
            RankingCategory.HANDICAP_INDEX: "ハンディキャップ",
        }[self]

    @property
    def unit(self) -> str:
        """単位を返す"""
        return {
            RankingCategory.SG_TOTAL: "",
            RankingCategory.SG_OFF_TEE: "",
            RankingCategory.SG_APPROACH: "",
            RankingCategory.SG_AROUND_GREEN: "",
            RankingCategory.SG_PUTTING: "",
            RankingCategory.AVG_SCORE: "",
            RankingCategory.BEST_SCORE: "",
            RankingCategory.BEST_HALF_SCORE: "",
            RankingCategory.ROUND_COUNT: "ラウンド",
            RankingCategory.PRACTICE_TIME: "時間",
            RankingCategory.TRAINING_TIME: "時間",
            RankingCategory.PRACTICE_BALLS: "球",
            RankingCategory.JOURNAL_COUNT: "日",
            RankingCategory.HANDICAP_INDEX: "",
        }[self]


class RankingPeriod(str, Enum):
    """ランキング集計期間"""
    WEEKLY = "weekly"        # 直近7日間
    MONTHLY = "monthly"      # 直近30日間
    YEARLY = "yearly"        # 直近365日間
    ALL_TIME = "all_time"    # 全期間
    LAST_5_ROUNDS = "last_5_rounds"    # 直近5ラウンド
    LAST_10_ROUNDS = "last_10_rounds"  # 直近10ラウンド
    LAST_20_ROUNDS = "last_20_rounds"  # 直近20ラウンド
    LAST_1_ROUND = "last_1_round"  # 直近1ラウンド

    @property
    def display_name(self) -> str:
        """表示名を返す"""
        return {
            RankingPeriod.WEEKLY: "週間（直近7日）",
            RankingPeriod.MONTHLY: "月間（直近30日）",
            RankingPeriod.YEARLY: "年間（直近365日）",
            RankingPeriod.ALL_TIME: "全期間",
            RankingPeriod.LAST_5_ROUNDS: "直近5ラウンド",
            RankingPeriod.LAST_10_ROUNDS: "直近10ラウンド",
            RankingPeriod.LAST_20_ROUNDS: "直近20ラウンド",
            RankingPeriod.LAST_1_ROUND: "直近1ラウンド",
        }[self]

    @property
    def days(self) -> Optional[int]:
        """日数を返す（全期間・ラウンド指定の場合はNone）"""
        return {
            RankingPeriod.WEEKLY: 7,
            RankingPeriod.MONTHLY: 30,
            RankingPeriod.YEARLY: 365,
            RankingPeriod.ALL_TIME: None,
            RankingPeriod.LAST_5_ROUNDS: None,
            RankingPeriod.LAST_10_ROUNDS: None,
            RankingPeriod.LAST_20_ROUNDS: None,
            RankingPeriod.LAST_1_ROUND: None,
        }[self]

    @property
    def rounds(self) -> Optional[int]:
        """ラウンド数を返す（ラウンド指定でない場合はNone）"""
        return {
            RankingPeriod.WEEKLY: None,
            RankingPeriod.MONTHLY: None,
            RankingPeriod.YEARLY: None,
            RankingPeriod.ALL_TIME: None,
            RankingPeriod.LAST_5_ROUNDS: 5,
            RankingPeriod.LAST_10_ROUNDS: 10,
            RankingPeriod.LAST_20_ROUNDS: 20,
            RankingPeriod.LAST_1_ROUND: 1,
        }[self]


class RankingEntry(BaseModel):
    """ランキングエントリ（1ユーザーの順位情報）"""
    rank: int = Field(..., ge=1, description="順位")
    user_id: str = Field(..., description="ユーザーID")
    user_name: str = Field(..., description="ユーザー名")
    value: float = Field(..., description="値（スコア、SG値、時間など）")
    sample_count: int = Field(default=0, ge=0, description="サンプル数（ラウンド数など）")
    metadata: Dict[str, Any] = Field(default_factory=dict, description="追加情報")

    class Config:
        json_schema_extra = {
            "example": {
                "rank": 1,
                "user_id": "user-123",
                "user_name": "山田太郎",
                "value": 2.5,
                "sample_count": 10,
                "metadata": {}
            }
        }


class GroupRanking(BaseModel):
    """
    グループランキング
    特定のカテゴリ・期間でのグループメンバーのランキング
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    group_id: str = Field(..., description="グループID")
    category: RankingCategory = Field(..., description="ランキングカテゴリ")
    period: RankingPeriod = Field(..., description="集計期間")
    rankings: List[RankingEntry] = Field(default_factory=list, description="ランキングリスト")
    calculated_at: datetime = Field(default_factory=datetime.utcnow, description="計算日時")
    min_sample_count: int = Field(default=3, ge=0, description="最小サンプル数")

    class Config:
        json_schema_extra = {
            "example": {
                "group_id": "group-123",
                "category": "sg_total",
                "period": "monthly",
                "rankings": [
                    {
                        "rank": 1,
                        "user_id": "user-456",
                        "user_name": "山田太郎",
                        "value": 2.5,
                        "sample_count": 10
                    },
                    {
                        "rank": 2,
                        "user_id": "user-789",
                        "user_name": "佐藤花子",
                        "value": 1.8,
                        "sample_count": 8
                    }
                ],
                "min_sample_count": 3
            }
        }


# ========== Phase 3: 比較機能モデル ==========

class ComparisonPeriod(str, Enum):
    """比較期間"""
    LAST_MONTH = "last_month"
    LAST_3_MONTHS = "last_3_months"
    LAST_6_MONTHS = "last_6_months"
    LAST_YEAR = "last_year"
    ALL_TIME = "all_time"


class SGComparisonEntry(BaseModel):
    """SG統計比較エントリー"""
    user_id: str = Field(..., description="ユーザーID")
    username: str = Field(..., description="ユーザー名")
    round_count: int = Field(default=0, description="対象ラウンド数")
    average_sg_total: Optional[float] = Field(None, description="平均SG Total")
    average_sg_off_tee: Optional[float] = Field(None, description="平均SG Off the Tee")
    average_sg_approach: Optional[float] = Field(None, description="平均SG Approach")
    average_sg_around_green: Optional[float] = Field(None, description="平均SG Around the Green")
    average_sg_putting: Optional[float] = Field(None, description="平均SG Putting")
    best_round_sg_total: Optional[float] = Field(None, description="ベストラウンドのSG Total")
    best_round_played_at: Optional[datetime] = Field(None, description="ベストSGラウンドの日付")
    last_round_played_at: Optional[datetime] = Field(None, description="最新ラウンドの日付")

    class Config:
        json_schema_extra = {
            "example": {
                "user_id": "user-123",
                "username": "山田太郎",
                "round_count": 8,
                "average_sg_total": 0.85,
                "average_sg_off_tee": 0.3,
                "average_sg_approach": 0.25,
                "average_sg_around_green": 0.1,
                "average_sg_putting": 0.2,
                "best_round_sg_total": 2.1,
                "best_round_played_at": "2024-06-01T00:00:00Z",
                "last_round_played_at": "2024-07-15T00:00:00Z"
            }
        }


class RoundComparisonEntry(BaseModel):
    """ラウンド成績比較エントリー"""
    user_id: str = Field(..., description="ユーザーID")
    username: str = Field(..., description="ユーザー名")
    average_score: float = Field(..., description="平均スコア")
    average_sg_total: float = Field(..., description="平均SG Total")
    sg_off_tee: float = Field(default=0.0, description="SG Off the Tee")
    sg_approach: float = Field(default=0.0, description="SG Approach")
    sg_around_green: float = Field(default=0.0, description="SG Around Green")
    sg_putting: float = Field(default=0.0, description="SG Putting")
    fairway_hit_rate: float = Field(default=0.0, description="フェアウェイキープ率")
    gir_rate: float = Field(default=0.0, description="GIR率")
    round_count: int = Field(default=0, description="ラウンド数")
    best_score: Optional[int] = Field(None, description="ベストスコア")
    average_putts: Optional[float] = Field(None, description="平均パット数")
    last_round_played_at: Optional[datetime] = Field(None, description="最新ラウンド")
    
    class Config:
        json_schema_extra = {
            "example": {
                "user_id": "user-123",
                "username": "山田太郎",
                "average_score": 82.5,
                "average_sg_total": 2.5,
                "sg_off_tee": 0.8,
                "sg_approach": 0.9,
                "sg_around_green": 0.3,
                "sg_putting": 0.5,
                "fairway_hit_rate": 0.65,
                "gir_rate": 0.55,
                "round_count": 10,
                "best_score": 78,
                "average_putts": 31.2,
                "last_round_played_at": "2024-07-15T00:00:00Z"
            }
        }


class ActivityComparisonEntry(BaseModel):
    """活動量比較エントリー"""
    user_id: str = Field(..., description="ユーザーID")
    username: str = Field(..., description="ユーザー名")
    round_count: int = Field(default=0, description="ラウンド数")
    practice_sessions: int = Field(default=0, description="練習セッション数")
    practice_hours: float = Field(default=0.0, description="練習時間（時間）")
    training_sessions: int = Field(default=0, description="トレーニングセッション数")
    training_hours: float = Field(default=0.0, description="トレーニング時間（時間）")
    total_balls: int = Field(default=0, description="総打球数")
    avg_weekly_practice: float = Field(default=0.0, description="週平均練習回数")
    consecutive_active_days: int = Field(default=0, description="連続アクティブ日数")
    
    class Config:
        json_schema_extra = {
            "example": {
                "user_id": "user-123",
                "username": "山田太郎",
                "round_count": 10,
                "practice_sessions": 12,
                "practice_hours": 15.5,
                "training_sessions": 6,
                "training_hours": 8.0,
                "total_balls": 2000,
                "avg_weekly_practice": 3.1,
                "consecutive_active_days": 5
            }
        }


# ========== Phase 4: コメント・いいね機能モデル ==========

class Comment(BaseModel):
    """コメント"""
    id: Optional[str] = Field(None, description="コメントID")
    group_id: str = Field(..., description="グループID")
    content_id: str = Field(..., description="コンテンツID（共有されたラウンドや日誌のID）")
    user_id: str = Field(..., description="コメント投稿者のユーザーID")
    username: str = Field(..., description="コメント投稿者のユーザー名")
    text: str = Field(..., min_length=1, max_length=500, description="コメント本文")
    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")
    
    class Config:
        json_schema_extra = {
            "example": {
                "id": "comment-123",
                "group_id": "group-456",
                "content_id": "content-789",
                "user_id": "user-abc",
                "username": "山田太郎",
                "text": "素晴らしいスコアですね！",
                "created_at": "2025-11-07T10:00:00Z"
            }
        }


class Like(BaseModel):
    """いいね"""
    id: Optional[str] = Field(None, description="いいねID")
    group_id: str = Field(..., description="グループID")
    content_id: str = Field(..., description="コンテンツID")
    user_id: str = Field(..., description="いいねしたユーザーID")
    username: str = Field(..., description="いいねしたユーザー名")
    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    
    class Config:
        json_schema_extra = {
            "example": {
                "id": "like-123",
                "group_id": "group-456",
                "content_id": "content-789",
                "user_id": "user-abc",
                "username": "山田太郎",
                "created_at": "2025-11-07T10:00:00Z"
            }
        }
