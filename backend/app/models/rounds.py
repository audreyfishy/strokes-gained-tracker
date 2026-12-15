"""
ラウンド・ストロークゲインド関連のPydanticモデル
"""
from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field, field_validator, field_serializer


class Visibility(str, Enum):
    """公開設定"""
    PUBLIC = "public"
    UNLISTED = "unlisted"
    PRIVATE = "private"

    @property
    def display_name(self) -> str:
        """表示名を返す"""
        return {
            Visibility.PUBLIC: "公開",
            Visibility.UNLISTED: "限定公開",
            Visibility.PRIVATE: "非公開",
        }[self]


class StrokesGainedReference(BaseModel):
    """
    ストロークゲインド参照値
    PGAツアー平均などの基準値
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    lie: str = Field(..., description="ライの種類 (Tee, Fairway, Rough, Sand, Recovery, Green, Holed)")
    unit: str = Field(default="yds", description="距離の単位")
    distance: Decimal = Field(..., description="距離", ge=0)
    expected_strokes: Decimal = Field(..., description="期待打数", ge=0)
    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")

    @field_validator("lie")
    @classmethod
    def validate_lie(cls, v: str) -> str:
        """ライの種類を検証"""
        valid_lies = ["Tee", "Fairway", "Rough", "Sand", "Recovery", "Green", "Holed"]
        if v not in valid_lies:
            raise ValueError(f"lie は {valid_lies} のいずれかである必要があります")
        return v

    @field_serializer('distance', 'expected_strokes')
    def serialize_decimal(self, value: Decimal, _info) -> float:
        """Decimal値をfloatに変換"""
        return float(value)

    class Config:
        json_schema_extra = {
            "example": {
                "lie": "Fairway",
                "unit": "yds",
                "distance": "150.0",
                "expected_strokes": "2.85",
            }
        }


class Shot(BaseModel):
    """
    ショット記録
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    round_id: Optional[str] = Field(None, description="ラウンドID(round_shotsコレクションでは不要)")
    hole_number: int = Field(..., ge=1, le=18, description="ホール番号")
    shot_number: int = Field(..., ge=1, description="ショット番号")
    club: str = Field(default="", description="使用クラブ")
    distance_remaining: Optional[int] = Field(None, description="残り距離", ge=0)
    lie: str = Field(default="", description="ライの種類")
    tee_shot_result: Optional[str] = Field(None, description="ティーショット結果 (fairway/rough_left/rough_right/rough_short/rough_over/bunker/hazard)")
    penalty: str = Field(default="", description="ペナルティ")
    sg_value: Decimal = Field(default=Decimal("0"), description="SG値")
    holed: bool = Field(default=False, description="ホールアウトしたか")
    ball_position: Optional[Dict[str, Any]] = Field(None, description="ボール位置情報 (ピンに対する角度またはターゲットに対するオフセット)")

    @field_serializer('sg_value')
    def serialize_sg_value(self, value: Decimal, _info) -> float:
        """SG値をfloatに変換"""
        return float(value)

    class Config:
        json_schema_extra = {
            "example": {
                "round_id": "round-123",
                "hole_number": 1,
                "shot_number": 1,
                "club": "ドライバー",
                "distance_remaining": "180.0",
                "lie": "Tee",
                "sg_value": "0.15",
            }
        }


class ShotCreate(BaseModel):
    """ショット作成リクエスト"""
    hole_number: int = Field(..., ge=1, le=18)
    shot_number: int = Field(..., ge=1)
    club: str = ""
    distance_remaining: Optional[int] = Field(None, gt=0, description="残り距離（0ydは入力できません）")
    lie: str = ""
    tee_shot_result: Optional[str] = None
    penalty: str = ""
    holed: bool = Field(default=False, description="ホールアウトしたか")
    ball_position: Optional[Dict[str, Any]] = Field(None, description="ボール位置情報 (ピンに対する角度またはターゲットに対するオフセット)")


class RoundHole(BaseModel):
    """
    ホール別スコア
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    round_id: str = Field(..., description="ラウンドID")
    hole_number: int = Field(..., ge=1, le=18, description="ホール番号")
    par: int = Field(..., ge=3, le=6, description="パー")
    yardage: int = Field(default=0, ge=0, description="ヤーデージ（ヤード）")
    strokes: int = Field(default=0, ge=0, description="打数")
    putts: int = Field(default=0, ge=0, description="パット数")
    fairway_hit: Optional[bool] = Field(None, description="フェアウェイキープ")
    green_in_regulation: Optional[bool] = Field(None, description="パーオン")

    class Config:
        json_schema_extra = {
            "example": {
                "round_id": "round-123",
                "hole_number": 1,
                "par": 4,
                "yardage": 380,
                "strokes": 5,
                "putts": 2,
                "fairway_hit": True,
                "green_in_regulation": False,
            }
        }


class RoundHoleCreate(BaseModel):
    """ホールスコア作成リクエスト"""
    hole_number: int = Field(..., ge=1, le=18)
    par: int = Field(..., ge=3, le=6)
    strokes: int = Field(..., ge=1)
    putts: int = Field(default=0, ge=0)
    fairway_hit: Optional[bool] = None
    green_in_regulation: Optional[bool] = None


class RoundHoleUpdate(BaseModel):
    """ホールスコア更新リクエスト"""
    hole_number: int = Field(..., ge=1, le=18)
    par: Optional[int] = Field(None, ge=3, le=6)
    yardage: Optional[int] = Field(None, ge=0)


class Round(BaseModel):
    """
    ラウンド成績
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    user_id: str = Field(..., description="ユーザーID (Firebase UID)")
    user_name: Optional[str] = Field(None, description="ユーザー名（表示用）")
    course_id: Optional[str] = Field(None, description="コースID")
    course_name: Optional[str] = Field(None, description="コース名")
    round_name: str = Field(default="", description="ラウンド名")
    notes: str = Field(default="", max_length=200, description="メモ")
    played_at: datetime = Field(..., description="プレー日")
    first_loop_id: Optional[str] = Field(None, description="前半ループID")
    first_loop_name: Optional[str] = Field(None, description="前半ループ名")
    second_loop_id: Optional[str] = Field(None, description="後半ループID")
    second_loop_name: Optional[str] = Field(None, description="後半ループ名")
    total_strokes: int = Field(default=0, ge=0, description="合計打数")  # ショット入力完了後に更新
    to_par: int = Field(default=0, description="対パー")  # ショット入力完了後に更新
    adjusted_gross_score: Optional[int] = Field(None, ge=0, description="調整後グロススコア")

    @field_validator("played_at", mode="before")
    @classmethod
    def convert_date_to_datetime(cls, v):
        """dateをdatetimeに変換"""
        if isinstance(v, date) and not isinstance(v, datetime):
            return datetime.combine(v, datetime.min.time())
        if isinstance(v, str):
            # ISO形式の文字列をパース
            try:
                return datetime.fromisoformat(v.replace('Z', '+00:00'))
            except ValueError:
                # 日付のみの文字列の場合
                return datetime.fromisoformat(v + 'T00:00:00')
        return v
    course_rating: Optional[Decimal] = Field(None, description="コースレート")
    slope_rating: Optional[int] = Field(None, ge=55, le=155, description="スロープレート")
    course_par: Optional[int] = Field(None, ge=30, le=90, description="コースパー")
    tee_id: Optional[str] = Field(None, description="ティーID")
    tee_name: str = Field(default="", description="ティー名")

    # Strokes Gained stats
    sg_total: Decimal = Field(default=Decimal("0"), description="SG合計")
    sg_off_tee: Decimal = Field(default=Decimal("0"), description="SGティーショット")
    sg_approach: Decimal = Field(default=Decimal("0"), description="SGアプローチ")
    sg_around_green: Decimal = Field(default=Decimal("0"), description="SGアラウンド")
    sg_putting: Decimal = Field(default=Decimal("0"), description="SGパット")

    # SG値をfloatとしてシリアライズ（フロントエンドでnumberとして扱えるようにする）
    @field_serializer('sg_total', 'sg_off_tee', 'sg_approach', 'sg_around_green', 'sg_putting', 'course_rating')
    def serialize_decimal_values(self, value: Optional[Decimal], _info) -> Optional[float]:
        """Decimal値をfloatに変換してJSON出力"""
        return float(value) if value is not None else None

    # Stats
    putts: int = Field(default=0, ge=0, description="総パット数")
    fairways_hit: int = Field(default=0, ge=0, description="フェアウェイキープ数")
    holes_played: int = Field(default=18, ge=1, le=18, description="プレーホール数")

    # Settings
    status: str = Field(default="draft", description="ステータス (draft/completed)")
    include_in_stats: bool = Field(default=True, description="統計に含める")
    visibility: Visibility = Field(default=Visibility.PUBLIC, description="公開設定")
    is_competition: bool = Field(default=False, description="試合ラウンドかどうか（True=試合、False=練習）")
    
    # Club selection
    selected_clubs: List[str] = Field(default_factory=list, description="使用クラブリスト")
    
    # Group sharing
    shared_to_groups: List[str] = Field(default_factory=list, description="共有先グループIDリスト")
    
    # Guest sharing via temporary token
    share_token: Optional[str] = Field(None, description="ゲスト共有用の一時トークン")
    additional_share_tokens: List[str] = Field(default_factory=list, description="過去に発行された追加の共有トークン（上書きされた古いトークンの救済用）")

    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")

    @property
    def score_display(self) -> str:
        """スコア表示用文字列"""
        if self.to_par == 0:
            return "±0"
        prefix = "+" if self.to_par > 0 else ""
        return f"{prefix}{self.to_par}"

    @property
    def handicap_adjusted_score(self) -> int:
        """ハンディキャップ調整済みスコア"""
        return self.adjusted_gross_score or self.total_strokes

    class Config:
        json_schema_extra = {
            "example": {
                "user_id": "firebase-uid-123",
                "course_id": "course-abc",
                "round_name": "月例競技",
                "played_at": "2024-01-15",
                "total_strokes": 85,
                "to_par": 13,
                "tee_name": "レギュラーティー",
                "sg_total": "-1.5",
                "sg_putting": "0.2",
                "putts": 32,
                "fairways_hit": 8,
                "holes_played": 18,
                "visibility": "public",
            }
        }


class RoundsListResponse(BaseModel):
    """ラウンド一覧レスポンス"""

    items: List[Round]
    total: int = Field(..., ge=0, description="条件に一致する総件数")
    has_more: bool = Field(default=False, description="次ページのデータが存在するか")


class RoundCreate(BaseModel):
    """ラウンド作成リクエスト"""
    course_id: Optional[str] = None
    course_name: Optional[str] = None
    round_name: str = ""
    notes: str = Field(default="", max_length=200)
    played_at: datetime
    first_loop_id: Optional[str] = None
    first_loop_name: Optional[str] = None
    second_loop_id: Optional[str] = None
    second_loop_name: Optional[str] = None
    total_strokes: int = Field(default=0, ge=0)  # ショット入力完了後に更新
    to_par: int = Field(default=0)  # ショット入力完了後に更新
    adjusted_gross_score: Optional[int] = Field(None, ge=0)
    course_rating: Optional[Decimal] = None
    slope_rating: Optional[int] = Field(None, ge=55, le=155)
    course_par: Optional[int] = Field(None, ge=30, le=90)
    tee_id: Optional[str] = None
    tee_name: str = ""
    putts: int = Field(default=0, ge=0)
    fairways_hit: int = Field(default=0, ge=0)
    holes_played: int = Field(default=18, ge=1, le=18)
    status: str = Field(default="draft")
    include_in_stats: bool = True
    visibility: Visibility = Visibility.PUBLIC
    is_competition: bool = Field(default=False, description="試合ラウンドかどうか")
    selected_clubs: List[str] = Field(default_factory=list, description="使用クラブリスト")
    hole_pars: Optional[Dict[str, int]] = Field(None, description="各ホールのパー (手動入力用)")

    @field_validator("played_at", mode="before")
    @classmethod
    def convert_date_to_datetime(cls, v):
        """dateをdatetimeに変換"""
        if isinstance(v, date) and not isinstance(v, datetime):
            return datetime.combine(v, datetime.min.time())
        if isinstance(v, str):
            try:
                return datetime.fromisoformat(v.replace('Z', '+00:00'))
            except ValueError:
                return datetime.fromisoformat(v + 'T00:00:00')
        return v


class RoundUpdate(BaseModel):
    """ラウンド更新リクエスト"""
    course_id: Optional[str] = None
    course_name: Optional[str] = None
    round_name: Optional[str] = None
    notes: Optional[str] = Field(None, max_length=200)
    played_at: Optional[datetime] = None
    first_loop_id: Optional[str] = None
    first_loop_name: Optional[str] = None
    second_loop_id: Optional[str] = None
    second_loop_name: Optional[str] = None
    total_strokes: Optional[int] = Field(None, ge=18)
    to_par: Optional[int] = None

    @field_validator("played_at", mode="before")
    @classmethod
    def convert_date_to_datetime(cls, v):
        """dateをdatetimeに変換"""
        if v is None:
            return None
        if isinstance(v, date) and not isinstance(v, datetime):
            return datetime.combine(v, datetime.min.time())
        if isinstance(v, str):
            try:
                return datetime.fromisoformat(v.replace('Z', '+00:00'))
            except ValueError:
                return datetime.fromisoformat(v + 'T00:00:00')
        return v
    adjusted_gross_score: Optional[int] = Field(None, ge=18)
    course_rating: Optional[Decimal] = None
    slope_rating: Optional[int] = Field(None, ge=55, le=155)
    course_par: Optional[int] = Field(None, ge=30, le=90)
    tee_id: Optional[str] = None
    tee_name: Optional[str] = None
    putts: Optional[int] = Field(None, ge=0)
    fairways_hit: Optional[int] = Field(None, ge=0)
    holes_played: Optional[int] = Field(None, ge=1, le=18)
    status: Optional[str] = None
    include_in_stats: Optional[bool] = None
    visibility: Optional[Visibility] = None
    is_competition: Optional[bool] = None
    share_token: Optional[str] = None
    additional_share_tokens: Optional[List[str]] = None


class UserSGStat(BaseModel):
    """
    ユーザーSG統計
    距離別・ライ別の平均SG値
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    user_id: str = Field(..., description="ユーザーID (Firebase UID)")
    category: str = Field(..., description="カテゴリ (shot, putt)")
    lie: str = Field(default="all", description="ライの種類")
    unit: str = Field(default="yds", description="距離の単位")
    range_start: Decimal = Field(..., description="距離範囲開始", ge=0)
    range_end: Optional[Decimal] = Field(None, description="距離範囲終了", ge=0)
    label: str = Field(..., description="ラベル")
    sample_count: int = Field(default=0, ge=0, description="サンプル数")
    sg_total: Decimal = Field(default=Decimal("0"), description="SG合計")
    sg_average: Decimal = Field(default=Decimal("0"), description="SG平均")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")

    @field_validator("category")
    @classmethod
    def validate_category(cls, v: str) -> str:
        """カテゴリを検証"""
        if v not in ["shot", "putt"]:
            raise ValueError("category は 'shot' または 'putt' である必要があります")
        return v

    @field_validator("lie")
    @classmethod
    def validate_lie(cls, v: str) -> str:
        """ライの種類を検証"""
        valid_lies = ["all", "Tee", "Fairway", "Rough", "Sand", "Recovery", "Green"]
        if v not in valid_lies:
            raise ValueError(f"lie は {valid_lies} のいずれかである必要があります")
        return v

    @field_serializer('range_start', 'range_end', 'sg_total', 'sg_average')
    def serialize_decimal_values(self, value: Optional[Decimal], _info) -> Optional[float]:
        """Decimal値をfloatに変換"""
        return float(value) if value is not None else None

    def formatted_average(self) -> str:
        """フォーマット済みの平均値"""
        if self.sg_average is None:
            return "NA"
        rounded = round(float(self.sg_average), 2)
        if rounded == 0:
            return "±0.00"
        prefix = "+" if rounded > 0 else ""
        return f"{prefix}{rounded:.2f}"

    class Config:
        json_schema_extra = {
            "example": {
                "user_id": "firebase-uid-123",
                "category": "shot",
                "lie": "Fairway",
                "unit": "yds",
                "range_start": "100.0",
                "range_end": "150.0",
                "label": "100-150y",
                "sample_count": 25,
                "sg_total": "2.5",
                "sg_average": "0.10",
            }
        }
