"""
コース関連のPydanticモデル
"""
from datetime import datetime
from decimal import Decimal
from typing import Optional, List

from pydantic import BaseModel, Field, field_validator


class Course(BaseModel):
    """
    ゴルフコース
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    name: str = Field(..., max_length=200, description="コース名")
    gora_course_id: Optional[str] = Field(None, max_length=32, description="楽天GORAコースID")
    short_name: str = Field(default="", max_length=32, description="略称")
    memo: str = Field(default="", description="メモ")
    country_code: str = Field(default="", max_length=8, description="国コード")
    prefecture_code: str = Field(default="", max_length=16, description="都道府県コード")
    prefecture: str = Field(default="", max_length=32, description="都道府県")
    postal_code: str = Field(default="", max_length=16, description="郵便番号")
    address: str = Field(default="", max_length=255, description="住所")
    address_note: str = Field(default="", max_length=255, description="住所補足")
    phone_number: str = Field(default="", max_length=32, description="電話番号")
    created_at: datetime = Field(default_factory=datetime.utcnow, description="作成日時")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")

    @property
    def display_name(self) -> str:
        """表示名"""
        return self.short_name or self.name

    class Config:
        json_schema_extra = {
            "example": {
                "name": "東京ゴルフクラブ",
                "short_name": "東京GC",
                "prefecture": "東京都",
                "address": "東京都練馬区1-2-3",
                "phone_number": "03-1234-5678",
            }
        }


class CourseCreate(BaseModel):
    """コース作成リクエスト"""
    name: str = Field(..., max_length=200)
    gora_course_id: Optional[str] = Field(None, max_length=32)
    short_name: str = Field(default="", max_length=32)
    memo: str = ""
    country_code: str = ""
    prefecture_code: str = ""
    prefecture: str = ""
    postal_code: str = ""
    address: str = ""
    address_note: str = ""
    phone_number: str = ""


class CourseUpdate(BaseModel):
    """コース更新リクエスト"""
    name: Optional[str] = Field(None, max_length=200)
    gora_course_id: Optional[str] = Field(None, max_length=32)
    short_name: Optional[str] = Field(None, max_length=32)
    memo: Optional[str] = None
    country_code: Optional[str] = None
    prefecture_code: Optional[str] = None
    prefecture: Optional[str] = None
    postal_code: Optional[str] = None
    address: Optional[str] = None
    address_note: Optional[str] = None
    phone_number: Optional[str] = None


class CourseLoop(BaseModel):
    """
    サブコース (IN/OUTコース)
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    course_id: str = Field(..., description="コースID")
    name: str = Field(..., max_length=100, description="コース名 (例: INコース)")
    short_name: str = Field(default="", max_length=32, description="略称 (例: IN)")
    order: int = Field(default=1, ge=1, description="表示順")
    holes_expected: int = Field(default=9, ge=1, le=18, description="ホール数")

    @property
    def display_name(self) -> str:
        """表示名"""
        return self.short_name or self.name

    class Config:
        json_schema_extra = {
            "example": {
                "course_id": "course-123",
                "name": "INコース",
                "short_name": "IN",
                "order": 1,
                "holes_expected": 9,
            }
        }


class CourseLoopCreate(BaseModel):
    """サブコース作成リクエスト"""
    name: str = Field(..., max_length=100)
    short_name: str = Field(default="", max_length=32)
    order: int = Field(default=1, ge=1)
    holes_expected: int = Field(default=9, ge=1, le=18)


class CourseHole(BaseModel):
    """
    ホール情報
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    course_id: str = Field(..., description="コースID")
    loop_id: Optional[str] = Field(None, description="サブコースID")
    number: int = Field(..., ge=1, le=18, description="ホール番号")
    par: int = Field(default=4, ge=3, le=6, description="パー")
    yardage: Optional[int] = Field(None, ge=30, le=850, description="ヤーデージ")

    class Config:
        json_schema_extra = {
            "example": {
                "course_id": "course-123",
                "loop_id": "loop-456",
                "number": 1,
                "par": 4,
                "yardage": 380,
            }
        }


class CourseHoleCreate(BaseModel):
    """ホール情報作成リクエスト"""
    loop_id: Optional[str] = None
    number: int = Field(..., ge=1, le=18)
    par: int = Field(default=4, ge=3, le=6)
    yardage: Optional[int] = Field(None, ge=30, le=850)


class CourseLoopTee(BaseModel):
    """
    ティー設定
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    loop_id: str = Field(..., description="サブコースID")
    name: str = Field(..., max_length=32, description="ティー名 (例: レギュラー)")
    color: str = Field(default="", max_length=16, description="カラーコード")
    rating: Optional[Decimal] = Field(None, description="コースレート")
    slope: Optional[int] = Field(None, ge=55, le=155, description="スロープレート")
    order: int = Field(default=1, ge=1, description="表示順")

    class Config:
        json_schema_extra = {
            "example": {
                "loop_id": "loop-456",
                "name": "レギュラー",
                "color": "#FFCC00",
                "rating": "71.5",
                "slope": 130,
                "order": 1,
            }
        }


class CourseLoopTeeCreate(BaseModel):
    """ティー設定作成リクエスト"""
    name: str = Field(..., max_length=32)
    color: str = Field(default="", max_length=16)
    rating: Optional[Decimal] = None
    slope: Optional[int] = Field(None, ge=55, le=155)
    order: int = Field(default=1, ge=1)


class CourseLoopTeeYardage(BaseModel):
    """
    ティー別ヤーデージ
    """
    id: Optional[str] = Field(None, description="ドキュメントID")
    tee_id: str = Field(..., description="ティー設定ID")
    hole_id: str = Field(..., description="ホールID")
    yardage: int = Field(..., ge=30, le=850, description="ヤーデージ")

    class Config:
        json_schema_extra = {
            "example": {
                "tee_id": "tee-789",
                "hole_id": "hole-012",
                "yardage": 380,
            }
        }


class CourseLoopTeeYardageCreate(BaseModel):
    """ティー別ヤーデージ作成リクエスト"""
    hole_id: str
    yardage: int = Field(..., ge=30, le=850)


# コース詳細レスポンス（リレーションを含む）
class CourseLoopWithHoles(CourseLoop):
    """ホール情報を含むサブコース"""
    holes: List[CourseHole] = Field(default_factory=list, description="ホール情報")
    tees: List[CourseLoopTee] = Field(default_factory=list, description="ティー設定")

    def par_total(self) -> int:
        """パー合計"""
        return sum(hole.par for hole in self.holes)


class CourseDetail(Course):
    """詳細情報を含むコース"""
    loops: List[CourseLoopWithHoles] = Field(default_factory=list, description="サブコース")

    def par_total(self) -> int:
        """パー合計"""
        return sum(loop.par_total() for loop in self.loops)

    def par_front(self) -> int:
        """フロント9のパー"""
        return self.loops[0].par_total() if self.loops else 0

    def par_back(self) -> int:
        """バック9のパー"""
        return self.loops[1].par_total() if len(self.loops) >= 2 else 0
