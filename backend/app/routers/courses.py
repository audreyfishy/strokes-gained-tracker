"""
コース管理のAPIエンドポイント
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.core.auth import get_current_user_id, get_optional_current_user, get_admin_user
from app.core.exceptions import NotFoundException
from app.dependencies import get_firestore_client
from app.models.courses import (
    Course,
    CourseCreate,
    CourseUpdate,
    CourseDetail,
    CourseLoop,
    CourseLoopCreate,
    CourseHole,
    CourseHoleCreate,
    CourseLoopTee,
    CourseLoopTeeCreate,
)
from app.repositories.courses import (
    CourseRepository,
    CourseLoopRepository,
    CourseHoleRepository,
    CourseLoopTeeRepository,
)
from app.services.course_data import get_course_data_service, CourseDataService

router = APIRouter(prefix="/courses", tags=["コース"])


@router.get("")
async def list_courses(
    q: Optional[str] = Query(None, description="検索クエリ（名前）"),
    prefecture: Optional[str] = Query(None, description="都道府県"),
    limit: int = Query(20, ge=1, le=100),
):
    """コース一覧を取得（JSONデータから）"""
    # JSONデータから検索
    course_service = get_course_data_service()
    courses = course_service.search_courses(query=q or "", limit=limit)
    return courses


@router.post("", response_model=Course, status_code=201)
async def create_course(
    course_data: CourseCreate,
    admin_user = Depends(get_admin_user),
    db: FirestoreClient = Depends(get_firestore_client),
) -> Course:
    """新規コースを作成（管理者のみ）"""
    course_repo = CourseRepository(db)
    
    course = Course(**course_data.model_dump())
    created_course = await course_repo.create(course)
    
    return created_course


@router.get("/{course_id}")
async def get_course(
    course_id: str,
    course_service: CourseDataService = Depends(get_course_data_service),
):
    """コースの詳細を取得（サブコース、ホール情報を含む）"""
    course = course_service.get_course_by_id(course_id)

    if not course:
        raise NotFoundException("コースが見つかりません")

    return course


@router.patch("/{course_id}", response_model=Course)
async def update_course(
    course_id: str,
    course_update: CourseUpdate,
    admin_user = Depends(get_admin_user),
    db: FirestoreClient = Depends(get_firestore_client),
) -> Course:
    """コースを更新（管理者のみ）"""
    course_repo = CourseRepository(db)
    
    updates = course_update.model_dump(exclude_none=True)
    updated_course = await course_repo.update(course_id, updates)
    
    if not updated_course:
        raise NotFoundException("コースが見つかりません")
    
    return updated_course


@router.delete("/{course_id}", status_code=204)
async def delete_course(
    course_id: str,
    admin_user = Depends(get_admin_user),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """コースを削除（管理者のみ）"""
    course_repo = CourseRepository(db)
    
    success = await course_repo.delete(course_id)
    
    if not success:
        raise NotFoundException("コースが見つかりません")


# サブコース（ループ）
@router.get("/{course_id}/loops", response_model=List[CourseLoop])
async def list_loops(
    course_id: str,
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[CourseLoop]:
    """サブコース一覧を取得"""
    loop_repo = CourseLoopRepository(db)
    loops = await loop_repo.list_by_course(course_id)
    return loops


@router.post("/{course_id}/loops", response_model=CourseLoop, status_code=201)
async def create_loop(
    course_id: str,
    loop_data: CourseLoopCreate,
    admin_user = Depends(get_admin_user),
    db: FirestoreClient = Depends(get_firestore_client),
) -> CourseLoop:
    """サブコースを作成（管理者のみ）"""
    # コースの存在確認
    course_repo = CourseRepository(db)
    course = await course_repo.get(course_id)
    
    if not course:
        raise NotFoundException("コースが見つかりません")
    
    loop_repo = CourseLoopRepository(db)
    loop = CourseLoop(course_id=course_id, **loop_data.model_dump())
    created_loop = await loop_repo.create(loop)
    
    return created_loop


# ホール
@router.get("/{course_id}/loops/{loop_id}/holes", response_model=List[CourseHole])
async def list_holes(
    course_id: str,
    loop_id: str,
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[CourseHole]:
    """ホール一覧を取得"""
    hole_repo = CourseHoleRepository(db)
    holes = await hole_repo.list_by_loop(loop_id)
    return holes


@router.post("/{course_id}/loops/{loop_id}/holes", response_model=CourseHole, status_code=201)
async def create_hole(
    course_id: str,
    loop_id: str,
    hole_data: CourseHoleCreate,
    admin_user = Depends(get_admin_user),
    db: FirestoreClient = Depends(get_firestore_client),
) -> CourseHole:
    """ホールを作成（管理者のみ）"""
    # ループの存在確認
    loop_repo = CourseLoopRepository(db)
    loop = await loop_repo.get(loop_id)
    
    if not loop or loop.course_id != course_id:
        raise NotFoundException("サブコースが見つかりません")
    
    hole_repo = CourseHoleRepository(db)
    hole = CourseHole(
        course_id=course_id,
        loop_id=loop_id,
        **hole_data.model_dump()
    )
    created_hole = await hole_repo.create(hole)
    
    return created_hole


# ティー
@router.get("/{course_id}/loops/{loop_id}/tees")
async def list_tees(
    course_id: str,
    loop_id: str,
    course_service: CourseDataService = Depends(get_course_data_service),
):
    """ティー設定一覧を取得（JSONデータから）"""
    tees = course_service.get_loop_tees(course_id, loop_id)
    return tees


@router.post("/{course_id}/loops/{loop_id}/tees", response_model=CourseLoopTee, status_code=201)
async def create_tee(
    course_id: str,
    loop_id: str,
    tee_data: CourseLoopTeeCreate,
    admin_user = Depends(get_admin_user),
    db: FirestoreClient = Depends(get_firestore_client),
) -> CourseLoopTee:
    """ティー設定を作成（管理者のみ）"""
    # ループの存在確認
    loop_repo = CourseLoopRepository(db)
    loop = await loop_repo.get(loop_id)
    
    if not loop or loop.course_id != course_id:
        raise NotFoundException("サブコースが見つかりません")
    
    tee_repo = CourseLoopTeeRepository(db)
    tee = CourseLoopTee(loop_id=loop_id, **tee_data.model_dump())
    created_tee = await tee_repo.create(tee)
    
    return created_tee
