"""
日誌関連のPydanticモデル
"""
from datetime import date, time, datetime
from enum import Enum
from typing import Optional, List

from pydantic import BaseModel, Field, field_validator


class JournalVisibility(str, Enum):
    """公開設定"""
    PUBLIC = "public"
    UNLISTED = "unlisted"
    PRIVATE = "private"

    @property
    def display_name(self) -> str:
        """表示名を返す"""
        return {
            JournalVisibility.PUBLIC: "公開",
            JournalVisibility.UNLISTED: "限定公開",
            JournalVisibility.PRIVATE: "非公開",
        }[self]


class RoundCategory(str, Enum):
    """ラウンドカテゴリ"""
    CLUB_PRACTICE = "club_practice"
    TOURNAMENT_PRACTICE = "tournament_practice"
    TOURNAMENT = "tournament"
    PRIVATE = "private"

    @property
    def display_name(self) -> str:
        """表示名を返す"""
        return {
            RoundCategory.CLUB_PRACTICE: "部活動",
            RoundCategory.TOURNAMENT_PRACTICE: "大会練習",
            RoundCategory.TOURNAMENT: "大会",
            RoundCategory.PRIVATE: "プライベート",
        }[self]


class MorningTrainingType(str, Enum):
    """朝練タイプ"""
    TPI = "tpi"
    RUN = "run"
    OTHER = "other"

    @property
    def display_name(self) -> str:
        """表示名を返す"""
        return {
            MorningTrainingType.TPI: "TPIトレーニング",
            MorningTrainingType.RUN: "4km走",
            MorningTrainingType.OTHER: "その他",
        }[self]


class TrainingGoal(str, Enum):
    """トレーニング目標"""
    HYPERTROPHY = "hypertrophy"
    MAX_STRENGTH = "max_strength"
    AEROBIC = "aerobic"
    ENDURANCE = "endurance"
    SPEED = "speed"
    MOBILITY = "mobility"

    @property
    def display_name(self) -> str:
        """表示名を返す"""
        return {
            TrainingGoal.HYPERTROPHY: "筋肥大",
            TrainingGoal.MAX_STRENGTH: "最大筋力の向上",
            TrainingGoal.AEROBIC: "有酸素持久力の向上",
            TrainingGoal.ENDURANCE: "筋持久力の向上",
            TrainingGoal.SPEED: "瞬発力・スピードの向上",
            TrainingGoal.MOBILITY: "柔軟性・可動性の向上",
        }[self]


class JournalEntry(BaseModel):
    """
    日誌エントリー
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    user_id: str = Field(..., description="ユーザーID (Firebase UID)")
    entry_date: date = Field(..., description="記録日")

    # 睡眠・体調（朝入力）
    sleep_start: Optional[time] = Field(None, description="就寝時刻")
    wake_time: Optional[time] = Field(None, description="起床時刻")
    resting_heart_rate: Optional[int] = Field(None, ge=30, le=200, description="安静時心拍")
    body_temperature: Optional[float] = Field(None, ge=35.0, le=42.0, description="体温(℃)")
    morning_weight: Optional[float] = Field(None, ge=20.0, le=200.0, description="体重(kg)")
    morning_fatigue: int = Field(default=3, ge=1, le=5, description="疲労度-朝 (1-5)")
    fatigue_level: int = Field(default=3, ge=1, le=5, description="疲労度 (1-5) - deprecated, use morning_fatigue")
    
    # 夜入力
    evening_fatigue: Optional[int] = Field(None, ge=1, le=5, description="疲労度-夜 (1-5)")
    body_notes: str = Field(default="", description="自覚的コンディショニング")
    
    # 入力完了フラグ
    morning_completed: bool = Field(default=False, description="朝入力完了")
    evening_completed: bool = Field(default=False, description="夜入力完了")

    # 練習
    did_practice: bool = Field(default=False, description="練習したか")
    practice_minutes: Optional[int] = Field(None, ge=0, description="練習時間 (分)")
    practice_balls: Optional[int] = Field(None, ge=0, description="練習球数")
    practice_content: str = Field(default="", description="練習内容")
    practice_intensity: Optional[int] = Field(None, ge=1, le=5, description="練習強度 (1-5)")

    # パット練習
    did_putting: bool = Field(default=False, description="パット練習したか")
    putting_minutes: Optional[int] = Field(None, ge=0, description="パット練習時間 (分)")
    putting_content: str = Field(default="", description="パット練習内容")
    putting_intensity: Optional[int] = Field(None, ge=1, le=5, description="パット練習強度 (1-5)")

    # ラウンド
    did_round: bool = Field(default=False, description="ラウンドしたか")
    round_holes: Optional[int] = Field(None, ge=1, le=36, description="プレーホール数")
    round_category: Optional[RoundCategory] = Field(None, description="ラウンドカテゴリ")
    round_intensity: Optional[int] = Field(None, ge=1, le=5, description="ラウンド強度 (1-5)")
    match_self_rating: Optional[int] = Field(None, ge=1, le=5, description="試合自己評価 (1-5)")

    # 朝練
    did_morning_training: bool = Field(default=False, description="朝練したか")
    morning_training_type: Optional[MorningTrainingType] = Field(None, description="朝練タイプ")

    # その他トレーニング
    did_other_training: bool = Field(default=False, description="その他トレーニングしたか")
    other_training_minutes: Optional[int] = Field(None, ge=0, description="トレーニング時間 (分)")
    other_training_goals: List[TrainingGoal] = Field(default_factory=list, description="トレーニング目標")
    other_training_intensity: Optional[int] = Field(None, ge=1, le=5, description="トレーニング強度 (1-5)")
    other_training_details: str = Field(default="", description="トレーニング詳細")

    # ゴルフコンディション
    golf_condition: Optional[int] = Field(None, ge=1, le=5, description="ゴルフコンディション (1-5)")

    # 公開設定
    visibility: JournalVisibility = Field(default=JournalVisibility.PRIVATE, description="公開設定")
    
    # Group sharing
    shared_to_groups: List[str] = Field(default_factory=list, description="共有先グループIDリスト")

    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")

    @field_validator("fatigue_level", "morning_fatigue", "evening_fatigue",
                      "practice_intensity", "putting_intensity",
                      "round_intensity", "match_self_rating", "other_training_intensity",
                      "golf_condition")
    @classmethod
    def validate_intensity_range(cls, v: Optional[int]) -> Optional[int]:
        """強度・評価値の範囲検証 (1-5)"""
        if v is not None and (v < 1 or v > 5):
            raise ValueError("値は1-5の範囲である必要があります")
        return v

    class Config:
        json_schema_extra = {
            "example": {
                "user_id": "firebase-uid-123",
                "entry_date": "2024-01-15",
                "sleep_start": "23:00:00",
                "wake_time": "06:30:00",
                "fatigue_level": 2,
                "body_notes": "体調良好",
                "did_practice": True,
                "practice_minutes": 90,
                "practice_balls": 100,
                "practice_content": "アプローチ中心",
                "practice_intensity": 4,
                "did_putting": True,
                "putting_minutes": 30,
                "putting_content": "3m以内のパット",
                "putting_intensity": 3,
                "did_round": False,
                "did_morning_training": True,
                "morning_training_type": "run",
                "did_other_training": True,
                "other_training_minutes": 45,
                "other_training_goals": ["max_strength", "mobility"],
                "other_training_intensity": 4,
                "other_training_details": "スクワット、ストレッチ",
                "golf_condition": 4,
                "visibility": "public",
            }
        }


class JournalEntryCreate(BaseModel):
    """日誌作成リクエスト"""
    entry_date: date

    # 朝入力：睡眠・体調
    sleep_start: Optional[time] = None
    wake_time: Optional[time] = None
    resting_heart_rate: Optional[int] = Field(None, ge=30, le=200)
    body_temperature: Optional[float] = Field(None, ge=35.0, le=42.0)
    morning_weight: Optional[float] = Field(None, ge=20.0, le=200.0)
    morning_fatigue: int = Field(default=3, ge=1, le=5)
    fatigue_level: int = Field(default=3, ge=1, le=5)  # deprecated
    
    # 夜入力
    evening_fatigue: Optional[int] = Field(None, ge=1, le=5)
    body_notes: str = ""
    
    # 入力完了フラグ
    morning_completed: bool = False
    evening_completed: bool = False

    # 練習
    did_practice: bool = False
    practice_minutes: Optional[int] = Field(None, ge=0)
    practice_balls: Optional[int] = Field(None, ge=0)
    practice_content: str = ""
    practice_intensity: Optional[int] = Field(None, ge=1, le=5)

    # パット練習
    did_putting: bool = False
    putting_minutes: Optional[int] = Field(None, ge=0)
    putting_content: str = ""
    putting_intensity: Optional[int] = Field(None, ge=1, le=5)

    # ラウンド
    did_round: bool = False
    round_holes: Optional[int] = Field(None, ge=1, le=72)
    round_category: Optional[RoundCategory] = None
    round_intensity: Optional[int] = Field(None, ge=1, le=5)
    match_self_rating: Optional[int] = Field(None, ge=1, le=5)

    # 朝練
    did_morning_training: bool = False
    morning_training_type: Optional[MorningTrainingType] = None

    # その他トレーニング
    did_other_training: bool = False
    other_training_minutes: Optional[int] = Field(None, ge=0)
    other_training_goals: List[TrainingGoal] = Field(default_factory=list)
    other_training_intensity: Optional[int] = Field(None, ge=1, le=5)
    other_training_details: str = ""

    # ゴルフコンディション
    golf_condition: Optional[int] = Field(None, ge=1, le=5)

    # 公開設定
    visibility: JournalVisibility = JournalVisibility.PRIVATE


class JournalEntryUpdate(BaseModel):
    """日誌更新リクエスト"""
    entry_date: Optional[date] = None

    # 朝入力：睡眠・体調
    sleep_start: Optional[time] = None
    wake_time: Optional[time] = None
    resting_heart_rate: Optional[int] = Field(None, ge=30, le=200)
    body_temperature: Optional[float] = Field(None, ge=35.0, le=42.0)
    morning_weight: Optional[float] = Field(None, ge=20.0, le=200.0)
    morning_fatigue: Optional[int] = Field(None, ge=1, le=5)
    fatigue_level: Optional[int] = Field(None, ge=1, le=5)  # deprecated
    
    # 夜入力
    evening_fatigue: Optional[int] = Field(None, ge=1, le=5)
    body_notes: Optional[str] = None
    
    # 入力完了フラグ
    morning_completed: Optional[bool] = None
    evening_completed: Optional[bool] = None

    # 練習
    did_practice: Optional[bool] = None
    practice_minutes: Optional[int] = Field(None, ge=0)
    practice_balls: Optional[int] = Field(None, ge=0)
    practice_content: Optional[str] = None
    practice_intensity: Optional[int] = Field(None, ge=1, le=5)

    # パット練習
    did_putting: Optional[bool] = None
    putting_minutes: Optional[int] = Field(None, ge=0)
    putting_content: Optional[str] = None
    putting_intensity: Optional[int] = Field(None, ge=1, le=5)

    # ラウンド
    did_round: Optional[bool] = None
    round_holes: Optional[int] = Field(None, ge=1, le=72)
    round_category: Optional[RoundCategory] = None
    round_intensity: Optional[int] = Field(None, ge=1, le=5)
    match_self_rating: Optional[int] = Field(None, ge=1, le=5)

    # 朝練
    did_morning_training: Optional[bool] = None
    morning_training_type: Optional[MorningTrainingType] = None

    # その他トレーニング
    did_other_training: Optional[bool] = None
    other_training_minutes: Optional[int] = Field(None, ge=0)
    other_training_goals: Optional[List[TrainingGoal]] = None
    other_training_intensity: Optional[int] = Field(None, ge=1, le=5)
    other_training_details: Optional[str] = None

    # ゴルフコンディション
    golf_condition: Optional[int] = Field(None, ge=1, le=5)

    # 公開設定
    visibility: Optional[JournalVisibility] = None
