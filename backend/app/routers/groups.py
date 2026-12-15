"""
グループ比較のAPIエンドポイント
"""
from typing import List, Optional, Dict
from datetime import date

import asyncio
from fastapi.concurrency import run_in_threadpool
from fastapi import APIRouter, Depends, Query, HTTPException
from google.cloud.firestore_v1 import Client as FirestoreClient
from pydantic import BaseModel, Field

from app.utils.firestore_names import collection_name
from app.core.auth import get_current_user_id
from app.core.constants import is_app_admin_email
from app.core.exceptions import NotFoundException, ForbiddenException, BadRequestException
from app.dependencies import get_firestore_client
from app.models.groups import (
    SGComparisonGroup,
    SGComparisonGroupCreate,
    SGComparisonGroupUpdate,
    GroupMembership,
    GroupMembershipUpdate,
    GroupJoinRequest,
    GroupRole,
    GroupSharedContent,
    GroupSharedContentCreate,
    GroupActivity,
    ContentType,
    ActivityType,
    GroupRanking,
    RankingCategory,
    RankingPeriod,
    ComparisonPeriod,
    SGComparisonEntry,
    RoundComparisonEntry,
    ActivityComparisonEntry,
)
from app.repositories.groups import (
    SGComparisonGroupRepository,
    GroupMembershipRepository,
    GroupSharedContentRepository,
    GroupActivityRepository,
    GroupRankingRepository,
)
from app.repositories.rounds import RoundRepository
from app.repositories.journals import JournalEntryRepository
from app.repositories.users import UserRepository
from app.services.rankings import RankingCalculationService

router = APIRouter(prefix="/groups", tags=["グループ"])

# ランキング更新の同時実行制限
_ranking_refresh_in_progress: Dict[str, bool] = {}


# レスポンスモデル
class GroupWithUserRole(BaseModel):
    """ユーザーの役割を含むグループ情報"""
    id: Optional[str] = Field(None, description="グループID")
    owner_id: str = Field(..., description="オーナーのユーザーID")
    name: str = Field(..., description="グループ名")
    invite_token: str = Field(..., description="招待トークン")
    created_at: str = Field(..., description="作成日時")
    updated_at: Optional[str] = Field(None, description="更新日時")
    goals: Optional[dict] = Field(None, description="グループ目標")
    user_role: str = Field(..., description="このグループでの現在のユーザーの役割")

class GroupMemberWithUserInfo(BaseModel):
    """ユーザー情報を含むグループメンバー"""
    id: Optional[str] = Field(None, description="メンバーシップID")
    group_id: str = Field(..., description="グループID")
    user_id: str = Field(..., description="ユーザーID")
    role: str = Field(..., description="役割")
    joined_at: str = Field(..., description="参加日時")
    display_name: Optional[str] = Field(None, description="表示名")
    student_number: Optional[int] = Field(None, description="学生番号")
    school_year: Optional[int] = Field(None, description="学年")
    email: Optional[str] = Field(None, description="メールアドレス")
    exclude_from_rankings: bool = Field(default=False, description="ランキング除外")


@router.get("", response_model=List[GroupWithUserRole])
async def list_my_groups(
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[GroupWithUserRole]:
    """自分が所属するグループ一覧を取得（役割情報付き）"""
    from google.api_core.exceptions import FailedPrecondition
    
    membership_repo = GroupMembershipRepository(db)
    group_repo = SGComparisonGroupRepository(db)
    
    try:
        # 所属しているグループのメンバーシップを取得
        memberships = await membership_repo.list_by_user(user_id)
        
        # 各グループの情報を取得し、役割情報を追加
        groups = []
        seen_group_ids = set()
        for membership in memberships:
            # すでに処理済みのグループはスキップ
            if membership.group_id in seen_group_ids:
                continue
            seen_group_ids.add(membership.group_id)
            
            group = await group_repo.get(membership.group_id)
            if group:
                groups.append(GroupWithUserRole(
                    id=group.id,
                    owner_id=group.owner_id,
                    name=group.name,
                    invite_token=group.invite_token,
                    created_at=group.created_at.isoformat() if hasattr(group.created_at, 'isoformat') else str(group.created_at),
                    updated_at=group.updated_at.isoformat() if hasattr(group, 'updated_at') and group.updated_at and hasattr(group.updated_at, 'isoformat') else None,
                    goals=group.goals if hasattr(group, 'goals') else None,
                    user_role=membership.role.value if hasattr(membership.role, 'value') else str(membership.role)
                ))
        
        return groups
    except FailedPrecondition as e:
        error_msg = str(e)
        if "index is currently building" in error_msg or "requires an index" in error_msg:
            # インデックス構築中は空配列を返す
            return []
        raise


@router.post("", response_model=SGComparisonGroup, status_code=201)
async def create_group(
    group_data: SGComparisonGroupCreate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> SGComparisonGroup:
    """新規グループを作成"""
    group_repo = SGComparisonGroupRepository(db)
    membership_repo = GroupMembershipRepository(db)
    
    # グループを作成
    group = SGComparisonGroup(
        owner_id=user_id,
        **group_data.model_dump(),
    )
    created_group = await group_repo.create(group)
    
    # 作成者を管理者として追加
    await membership_repo.add_member(
        group_id=created_group.id,
        user_id=user_id,
        role=GroupRole.ADMIN,
    )
    
    return created_group


@router.get("/{group_id}", response_model=SGComparisonGroup)
async def get_group(
    group_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> SGComparisonGroup:
    """グループの詳細を取得"""
    group_repo = SGComparisonGroupRepository(db)
    membership_repo = GroupMembershipRepository(db)
    
    group = await group_repo.get(group_id)
    
    if not group:
        raise NotFoundException("グループが見つかりません")
    
    # メンバーかどうか確認
    is_member = await membership_repo.is_member(group_id, user_id)
    if not is_member:
        raise ForbiddenException("このグループにアクセスする権限がありません")
    
    return group


@router.patch("/{group_id}", response_model=SGComparisonGroup)
async def update_group(
    group_id: str,
    group_update: SGComparisonGroupUpdate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> SGComparisonGroup:
    """グループを更新"""
    group_repo = SGComparisonGroupRepository(db)
    membership_repo = GroupMembershipRepository(db)
    user_repo = UserRepository(db)
    
    group = await group_repo.get(group_id)
    
    if not group:
        raise NotFoundException("グループが見つかりません")
    
    # グループ管理者かアプリ管理者のみ更新可能
    user = await user_repo.get(user_id)
    is_app_admin = bool(user) and is_app_admin_email(user.email)
    is_admin = await membership_repo.is_admin(group_id, user_id)
    
    if not is_admin and not is_app_admin:
        raise ForbiddenException("このグループを更新する権限がありません")
    
    updates = group_update.model_dump(exclude_none=True)
    updated_group = await group_repo.update(group_id, updates)
    
    return updated_group


@router.delete("/{group_id}", status_code=204)
async def delete_group(
    group_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """グループを削除"""
    group_repo = SGComparisonGroupRepository(db)
    membership_repo = GroupMembershipRepository(db)
    
    group = await group_repo.get(group_id)
    
    if not group:
        raise NotFoundException("グループが見つかりません")
    
    # オーナーのみ削除可能
    if group.owner_id != user_id:
        raise ForbiddenException("このグループを削除する権限がありません")
    
    # メンバーシップを全て削除
    await membership_repo.delete_by_group(group_id)
    
    # グループを削除
    await group_repo.delete(group_id)


# メンバーシップ管理
@router.get("/{group_id}/members", response_model=List[GroupMemberWithUserInfo])
async def list_members(
    group_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[GroupMemberWithUserInfo]:
    """グループメンバー一覧を取得（ユーザー情報付き）"""
    membership_repo = GroupMembershipRepository(db)
    user_repo = UserRepository(db)
    
    # メンバーかどうか確認
    is_member = await membership_repo.is_member(group_id, user_id)
    if not is_member:
        raise ForbiddenException("このグループにアクセスする権限がありません")
    
    members = await membership_repo.list_by_group(group_id)
    
    # ユーザー情報をまとめて取得（N+1クエリを回避）
    user_ids = [member.user_id for member in members]
    users_map = await user_repo.get_batch(user_ids)
    
    # 結果を作成
    result = []
    for member in members:
        user_info = users_map.get(member.user_id)
        result.append(GroupMemberWithUserInfo(
            id=member.id,
            group_id=member.group_id,
            user_id=member.user_id,
            role=member.role.value if hasattr(member.role, 'value') else str(member.role),
            joined_at=member.joined_at.isoformat() if member.joined_at else "",
            display_name=user_info.display_name if user_info else None,
            student_number=(
                user_info.student_number
                if user_info and hasattr(user_info, 'student_number') and user_info.student_number is not None
                else None
            ),
            school_year=(
                user_info.school_year
                if user_info and hasattr(user_info, 'school_year') and user_info.school_year is not None
                else (user_info.grade if user_info and hasattr(user_info, 'grade') else None)
            ),
            email=user_info.email if user_info else None,
            exclude_from_rankings=member.exclude_from_rankings if hasattr(member, 'exclude_from_rankings') else False,
        ))
    
    return result


@router.post("/join", response_model=GroupMembership, status_code=201)
async def join_group(
    join_request: GroupJoinRequest,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> GroupMembership:
    """招待トークンを使ってグループに参加"""
    group_repo = SGComparisonGroupRepository(db)
    membership_repo = GroupMembershipRepository(db)
    
    # トークンでグループを検索
    group = await group_repo.get_by_invite_token(join_request.invite_token)
    
    if not group:
        raise NotFoundException("無効な招待トークンです")
    
    # 既に参加しているか確認
    existing = await membership_repo.get_membership(group.id, user_id)
    if existing:
        return existing
    
    # メンバーとして追加
    membership = await membership_repo.add_member(
        group_id=group.id,
        user_id=user_id,
        role=GroupRole.MEMBER,
    )
    
    return membership


@router.delete("/{group_id}/members/{member_user_id}", status_code=204)
async def remove_member(
    group_id: str,
    member_user_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """グループからメンバーを削除"""
    membership_repo = GroupMembershipRepository(db)
    group_repo = SGComparisonGroupRepository(db)
    
    group = await group_repo.get(group_id)
    
    if not group:
        raise NotFoundException("グループが見つかりません")
    
    # 管理者か、自分自身の削除の場合のみ許可
    is_admin = await membership_repo.is_admin(group_id, user_id)
    if not is_admin and user_id != member_user_id:
        raise ForbiddenException("メンバーを削除する権限がありません")
    
    success = await membership_repo.remove_member(group_id, member_user_id)
    
    if not success:
        raise NotFoundException("メンバーが見つかりません")


@router.patch("/{group_id}/members/{member_user_id}", response_model=GroupMembership)
async def update_member_role(
    group_id: str,
    member_user_id: str,
    role_update: GroupMembershipUpdate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> GroupMembership:
    """メンバーの役割またはランキング除外設定を更新"""
    membership_repo = GroupMembershipRepository(db)
    
    # 管理者のみ変更可能
    is_admin = await membership_repo.is_admin(group_id, user_id)
    if not is_admin:
        raise ForbiddenException("メンバーの設定を変更する権限がありません")
    
    updated_membership = await membership_repo.update_role(
        group_id=group_id,
        user_id=member_user_id,
        role=role_update.role,
        exclude_from_rankings=role_update.exclude_from_rankings,
    )
    
    if not updated_membership:
        raise NotFoundException("メンバーが見つかりません")
    
    return updated_membership


@router.post("/{group_id}/regenerate-token", response_model=SGComparisonGroup)
async def regenerate_invite_token(
    group_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> SGComparisonGroup:
    """招待トークンを再生成"""
    group_repo = SGComparisonGroupRepository(db)
    membership_repo = GroupMembershipRepository(db)
    
    group = await group_repo.get(group_id)
    
    if not group:
        raise NotFoundException("グループが見つかりません")
    
    # 管理者のみ再生成可能
    is_admin = await membership_repo.is_admin(group_id, user_id)
    if not is_admin:
        raise ForbiddenException("招待トークンを再生成する権限がありません")
    
    updated_group = await group_repo.regenerate_invite_token(group_id)
    
    return updated_group


@router.delete("/{group_id}/invite-tokens", response_model=SGComparisonGroup)
async def invalidate_all_invite_tokens(
    group_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> SGComparisonGroup:
    """すべての招待トークンを無効化（新しいトークンを1つ発行）"""
    group_repo = SGComparisonGroupRepository(db)
    membership_repo = GroupMembershipRepository(db)
    
    group = await group_repo.get(group_id)
    if not group:
        raise NotFoundException("グループが見つかりません")
    
    is_admin = await membership_repo.is_admin(group_id, user_id)
    if not is_admin:
        raise ForbiddenException("招待トークンを無効化する権限がありません")
    
    updated_group = await group_repo.invalidate_all_invite_tokens(group_id)
    return updated_group


@router.delete("/{group_id}/invite-tokens/{token}", response_model=SGComparisonGroup)
async def invalidate_invite_token(
    group_id: str,
    token: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> SGComparisonGroup:
    """特定の招待トークンを無効化"""
    group_repo = SGComparisonGroupRepository(db)
    membership_repo = GroupMembershipRepository(db)
    
    group = await group_repo.get(group_id)
    if not group:
        raise NotFoundException("グループが見つかりません")
    
    is_admin = await membership_repo.is_admin(group_id, user_id)
    if not is_admin:
        raise ForbiddenException("招待トークンを無効化する権限がありません")
    
    updated_group = await group_repo.invalidate_invite_token(group_id, token)
    return updated_group


# ============================================================================
# 個人目標管理
# ============================================================================

class PersonalGoalsUpdate(BaseModel):
    """個人目標更新リクエスト"""
    long_term: Optional[str] = Field(None, max_length=500, description="長期目標")
    mid_term: Optional[str] = Field(None, max_length=500, description="中期目標")
    short_term: Optional[str] = Field(None, max_length=500, description="短期目標")


@router.get("/{group_id}/my-goals")
async def get_my_goals(
    group_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> dict:
    """自分の個人目標を取得"""
    membership_repo = GroupMembershipRepository(db)
    
    membership = await membership_repo.get_membership(group_id, user_id)
    if not membership:
        raise ForbiddenException("このグループにアクセスする権限がありません")
    
    # メンバーシップドキュメントから personal_goals を取得
    doc_ref = db.collection(collection_name("group_memberships")).document(membership.id)
    doc = await run_in_threadpool(doc_ref.get)
    
    if doc.exists:
        data = doc.to_dict()
        return data.get("personal_goals", {})
    
    return {}


@router.patch("/{group_id}/my-goals")
async def update_my_goals(
    group_id: str,
    goals_update: PersonalGoalsUpdate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> dict:
    """自分の個人目標を更新"""
    membership_repo = GroupMembershipRepository(db)
    
    membership = await membership_repo.get_membership(group_id, user_id)
    if not membership:
        raise ForbiddenException("このグループにアクセスする権限がありません")
    
    # 更新データを作成
    goals_data = goals_update.model_dump(exclude_none=True)
    
    # メンバーシップドキュメントの personal_goals を更新
    doc_ref = db.collection(collection_name("group_memberships")).document(membership.id)
    doc = await run_in_threadpool(doc_ref.get)
    
    if doc.exists:
        current_goals = doc.to_dict().get("personal_goals", {})
        current_goals.update(goals_data)
        doc_ref.update({"personal_goals": current_goals})
        return current_goals
    
    return goals_data


# ============================================================================
# 共有コンテンツ管理
# ============================================================================

@router.post("/{group_id}/share/round/{round_id}", response_model=GroupSharedContent, status_code=201)
async def share_round_to_group(
    group_id: str,
    round_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> GroupSharedContent:
    """ラウンドをグループに共有"""
    membership_repo = GroupMembershipRepository(db)
    shared_content_repo = GroupSharedContentRepository(db)
    activity_repo = GroupActivityRepository(db)
    round_repo = RoundRepository(db)
    
    # メンバーかどうか確認
    is_member = await membership_repo.is_member(group_id, user_id)
    if not is_member:
        raise ForbiddenException("このグループに共有する権限がありません")
    
    # ラウンドを取得
    round_data = await round_repo.get(round_id)
    if not round_data:
        raise NotFoundException("ラウンドが見つかりません")
    
    # 自分のラウンドかどうか確認
    if round_data.user_id != user_id:
        raise ForbiddenException("他のユーザーのラウンドを共有することはできません")
    
    # 公開設定を確認
    if round_data.visibility.value == "private":
        raise BadRequestException("非公開のラウンドは共有できません")
    
    # 既に共有されているか確認
    existing = await shared_content_repo.get_by_content(group_id, round_id)
    if existing:
        return existing
    
    # メタデータを作成
    metadata = {
        "course_name": round_data.course_name or "コース名なし",
        "total_strokes": round_data.total_strokes,
        "to_par": round_data.to_par,
        "sg_total": float(round_data.sg_total),
        "played_at": round_data.played_at.isoformat(),
    }
    
    # タイトルと説明を生成
    title = round_data.round_name or f"{round_data.course_name or 'ラウンド'}"
    description = f"{round_data.total_strokes}打 ({round_data.score_display})"
    
    # 共有コンテンツを作成
    shared_content = GroupSharedContent(
        group_id=group_id,
        user_id=user_id,
        content_type=ContentType.ROUND,
        content_id=round_id,
        title=title,
        description=description,
        metadata=metadata,
    )
    created_content = await shared_content_repo.create(shared_content)
    
    # ラウンドのshared_to_groupsを更新
    if group_id not in round_data.shared_to_groups:
        updated_groups = round_data.shared_to_groups + [group_id]
        await round_repo.update(round_id, {"shared_to_groups": updated_groups})
    
    # アクティビティを作成
    await activity_repo.create_activity(
        group_id=group_id,
        user_id=user_id,
        activity_type=ActivityType.CONTENT_SHARED,
        description=f"ラウンドを共有しました: {title}",
        content_id=created_content.id,
        metadata={
            "content_type": ContentType.ROUND.value,
            "title": title,
        }
    )
    
    return created_content


@router.post("/{group_id}/share/journal/{journal_id}", response_model=GroupSharedContent, status_code=201)
async def share_journal_to_group(
    group_id: str,
    journal_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> GroupSharedContent:
    """日誌をグループに共有"""
    membership_repo = GroupMembershipRepository(db)
    shared_content_repo = GroupSharedContentRepository(db)
    activity_repo = GroupActivityRepository(db)
    journal_repo = JournalEntryRepository(db)
    
    # メンバーかどうか確認
    is_member = await membership_repo.is_member(group_id, user_id)
    if not is_member:
        raise ForbiddenException("このグループに共有する権限がありません")
    
    # 日誌を取得
    journal = await journal_repo.get(journal_id)
    if not journal:
        raise NotFoundException("日誌が見つかりません")
    
    # 自分の日誌かどうか確認
    if journal.user_id != user_id:
        raise ForbiddenException("他のユーザーの日誌を共有することはできません")
    
    # 公開設定を確認
    if journal.visibility.value == "private":
        raise BadRequestException("非公開の日誌は共有できません")
    
    # 既に共有されているか確認
    existing = await shared_content_repo.get_by_content(group_id, journal_id)
    if existing:
        return existing
    
    # メタデータを作成
    metadata = {
        "entry_date": journal.entry_date.isoformat(),
        "did_practice": journal.did_practice,
        "practice_minutes": journal.practice_minutes,
        "did_round": journal.did_round,
        "golf_condition": journal.golf_condition,
    }
    
    # タイトルと説明を生成
    title = f"{journal.entry_date.strftime('%Y年%m月%d日')}の日誌"
    activities = []
    if journal.did_practice:
        activities.append(f"練習{journal.practice_minutes}分")
    if journal.did_round:
        activities.append("ラウンド")
    if journal.did_other_training:
        activities.append(f"トレーニング{journal.other_training_minutes}分")
    description = " / ".join(activities) if activities else "活動なし"
    
    # 共有コンテンツを作成
    shared_content = GroupSharedContent(
        group_id=group_id,
        user_id=user_id,
        content_type=ContentType.JOURNAL,
        content_id=journal_id,
        title=title,
        description=description,
        metadata=metadata,
    )
    created_content = await shared_content_repo.create(shared_content)
    
    # 日誌のshared_to_groupsを更新
    if group_id not in journal.shared_to_groups:
        updated_groups = journal.shared_to_groups + [group_id]
        await journal_repo.update(journal_id, {"shared_to_groups": updated_groups})
    
    # アクティビティを作成
    await activity_repo.create_activity(
        group_id=group_id,
        user_id=user_id,
        activity_type=ActivityType.CONTENT_SHARED,
        description=f"日誌を共有しました: {title}",
        content_id=created_content.id,
        metadata={
            "content_type": ContentType.JOURNAL.value,
            "title": title,
        }
    )
    
    return created_content


@router.get("/{group_id}/shared-content", response_model=List[GroupSharedContent])
async def get_shared_content(
    group_id: str,
    content_type: Optional[ContentType] = Query(None, description="コンテンツタイプでフィルタ"),
    user_id_filter: Optional[str] = Query(None, alias="user_id", description="ユーザーIDでフィルタ"),
    limit: int = Query(20, ge=1, le=100, description="取得件数"),
    offset: int = Query(0, ge=0, description="オフセット"),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[GroupSharedContent]:
    """グループの共有コンテンツ一覧を取得"""
    from google.api_core.exceptions import FailedPrecondition
    
    membership_repo = GroupMembershipRepository(db)
    shared_content_repo = GroupSharedContentRepository(db)
    
    # メンバーかどうか確認
    is_member = await membership_repo.is_member(group_id, user_id)
    if not is_member:
        raise ForbiddenException("このグループにアクセスする権限がありません")
    
    try:
        # 共有コンテンツを取得
        contents = await shared_content_repo.list_by_group(
            group_id=group_id,
            content_type=content_type,
            user_id=user_id_filter,
            limit=limit,
            offset=offset,
        )
        return contents
    except FailedPrecondition as e:
        # インデックス構築中のエラーをキャッチ
        error_msg = str(e)
        if "index is currently building" in error_msg or "requires an index" in error_msg:
            # 空のリストを返す
            return []
        raise


@router.delete("/{group_id}/share/{content_id}", status_code=204)
async def unshare_content(
    group_id: str,
    content_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """共有を解除"""
    membership_repo = GroupMembershipRepository(db)
    shared_content_repo = GroupSharedContentRepository(db)
    activity_repo = GroupActivityRepository(db)
    
    # 共有コンテンツを取得
    content = await shared_content_repo.get(content_id)
    if not content:
        raise NotFoundException("共有コンテンツが見つかりません")
    
    # グループの確認
    if content.group_id != group_id:
        raise NotFoundException("共有コンテンツが見つかりません")
    
    # 投稿者本人か管理者のみ削除可能
    is_admin = await membership_repo.is_admin(group_id, user_id)
    if content.user_id != user_id and not is_admin:
        raise ForbiddenException("この共有を解除する権限がありません")
    
    # 元のコンテンツのshared_to_groupsから削除
    if content.content_type == ContentType.ROUND:
        round_repo = RoundRepository(db)
        round_data = await round_repo.get(content.content_id)
        if round_data and group_id in round_data.shared_to_groups:
            updated_groups = [g for g in round_data.shared_to_groups if g != group_id]
            await round_repo.update(content.content_id, {"shared_to_groups": updated_groups})
    elif content.content_type == ContentType.JOURNAL:
        journal_repo = JournalEntryRepository(db)
        journal = await journal_repo.get(content.content_id)
        if journal and group_id in journal.shared_to_groups:
            updated_groups = [g for g in journal.shared_to_groups if g != group_id]
            await journal_repo.update(content.content_id, {"shared_to_groups": updated_groups})
    
    # 関連するアクティビティを削除
    await activity_repo.delete_by_content_id(content_id)
    
    # 共有コンテンツを削除
    await shared_content_repo.delete(content_id)


# ============================================================================
# アクティビティフィード
# ============================================================================

@router.get("/{group_id}/activity", response_model=List[GroupActivity])
async def get_group_activity(
    group_id: str,
    limit: int = Query(50, ge=1, le=100, description="取得件数"),
    offset: int = Query(0, ge=0, description="オフセット"),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[GroupActivity]:
    """グループのアクティビティフィードを取得"""
    from google.api_core.exceptions import FailedPrecondition
    
    membership_repo = GroupMembershipRepository(db)
    activity_repo = GroupActivityRepository(db)
    
    # メンバーかどうか確認
    is_member = await membership_repo.is_member(group_id, user_id)
    if not is_member:
        raise ForbiddenException("このグループにアクセスする権限がありません")
    
    try:
        # アクティビティを取得
        activities = await activity_repo.list_by_group(
            group_id=group_id,
            limit=limit,
            offset=offset,
        )
        return activities
    except FailedPrecondition as e:
        # インデックス構築中のエラーをキャッチ
        error_msg = str(e)
        if "index is currently building" in error_msg:
            # 空のリストを返す（インデックス構築完了まで待機）
            return []
        raise


# ============================================================================
# ランキング
# ============================================================================

@router.get("/{group_id}/rankings", response_model=List[GroupRanking])
async def list_group_rankings(
    group_id: str,
    period: Optional[RankingPeriod] = Query(None, description="集計期間でフィルタ"),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[GroupRanking]:
    """グループの全ランキングを取得"""
    from google.api_core.exceptions import FailedPrecondition
    
    membership_repo = GroupMembershipRepository(db)
    ranking_repo = GroupRankingRepository(db)
    
    # メンバーかどうか確認
    is_member = await membership_repo.is_member(group_id, user_id)
    if not is_member:
        raise ForbiddenException("このグループにアクセスする権限がありません")
    
    try:
        # ランキングを取得
        rankings = await ranking_repo.list_by_group(group_id, period)
        return rankings
    except FailedPrecondition as e:
        error_msg = str(e)
        if "index is currently building" in error_msg or "requires an index" in error_msg:
            return []
        raise


@router.get("/{group_id}/rankings/{category}", response_model=GroupRanking)
async def get_group_ranking(
    group_id: str,
    category: RankingCategory,
    period: RankingPeriod = Query(RankingPeriod.LAST_10_ROUNDS, description="集計期間"),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> GroupRanking:
    """特定カテゴリのランキングを取得（キャッシュ優先）"""
    import logging
    logger = logging.getLogger(__name__)
    
    membership_repo = GroupMembershipRepository(db)
    ranking_repo = GroupRankingRepository(db)
    
    # メンバーかどうか確認
    is_member = await membership_repo.is_member(group_id, user_id)
    if not is_member:
        raise ForbiddenException("このグループにアクセスする権限がありません")
    
    # キャッシュされたランキングを取得
    logger.info(f"[RANKING] Fetching cached ranking: group={group_id}, category={category.value}, period={period.value}")
    ranking = await ranking_repo.get_ranking(group_id, category, period)
    
    if ranking:
        logger.info(f"[RANKING] Cache HIT: {len(ranking.rankings)} entries, calculated_at={ranking.calculated_at}")
        return ranking

    # キャッシュミス時は計算を短時間だけ試し、間に合わなければ即レスポンス
    logger.warning(f"[RANKING] Cache MISS - calculating on demand (with timeout): group={group_id}, category={category.value}, period={period.value}")
    ranking_service = RankingCalculationService(db)
    try:
        ranking = await asyncio.wait_for(
            ranking_service.calculate_ranking(group_id, category, period),
            timeout=8.0,
        )
        ranking = await ranking_repo.save_ranking(ranking)
        logger.info(f"[RANKING] Saved new ranking: {len(ranking.rankings)} entries")
        return ranking
    except asyncio.TimeoutError:
        logger.error(f"[RANKING] Calculation timeout group={group_id}, category={category.value}, period={period.value}")
        # 202 Acceptedでフロントに再計算指示
        raise HTTPException(status_code=202, detail="ランキングを計算中です。少し待ってから再読込、またはランキング更新を実行してください。")
    except Exception as e:
        logger.error(f"[RANKING] Calculation error group={group_id}, category={category.value}, period={period.value}: {e}")
        raise HTTPException(status_code=503, detail="ランキング計算に失敗しました。再度お試しください。")


@router.post("/{group_id}/rankings/refresh")
async def refresh_group_rankings(
    group_id: str,
    wait: bool = Query(False, description="trueなら完了まで同期実行"),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> dict:
    """グループの全ランキングを再計算（グループメンバー全員が実行可能）

    デフォルトではバックグラウンドで再計算し、即時レスポンスを返す（タイムアウト回避）。
    wait=true を指定すると従来通り同期実行する。
    
    同時実行制限: グループごとに1回ずつしか実行できません（重い処理のため）。
    """
    import asyncio
    import logging
    
    logger = logging.getLogger(__name__)
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーかどうか確認（管理者でなくてもOK）
    is_member = await membership_repo.is_member(group_id, user_id)
    if not is_member:
        raise ForbiddenException("ランキングの更新にはグループへの参加が必要です")
    
    # 同時実行制限: 既に実行中の場合はエラーを返す
    if _ranking_refresh_in_progress.get(group_id, False):
        logger.warning(f"[RANKING] Refresh already in progress for group={group_id}, rejected request from user={user_id}")
        raise HTTPException(
            status_code=429,
            detail="ランキング更新は既に実行中です。処理が完了するまでお待ちください（約30秒〜1分程度）。"
        )
    
    ranking_service = RankingCalculationService(db)

    if wait:
        # 同期実行時も同時実行制限を適用
        _ranking_refresh_in_progress[group_id] = True
        try:
            result = await ranking_service.refresh_group_rankings(group_id)
            return {"message": "ランキングを更新しました", "updated_counts": result, "async": False}
        finally:
            _ranking_refresh_in_progress[group_id] = False

    # 非同期で走らせてすぐ返す
    _ranking_refresh_in_progress[group_id] = True
    
    async def run_refresh():
        try:
            await ranking_service.refresh_group_rankings(group_id)
            logger.info(f"[RANKING] Background refresh completed for group={group_id}")
        except Exception as e:
            # ログに残すだけ。クライアントには即時レスポンス済み。
            logger.error(f"Ranking refresh failed (group={group_id}): {e}")
        finally:
            _ranking_refresh_in_progress[group_id] = False

    asyncio.create_task(run_refresh())
    return {"message": "ランキング更新をバックグラウンドで開始しました", "async": True}


# ========== Phase 3: 比較機能エンドポイント ==========

from app.services.comparison import ComparisonService


@router.get("/{group_id}/compare/sg-stats", response_model=List[SGComparisonEntry])
async def compare_sg_stats(
    group_id: str,
    user_ids: str,  # カンマ区切りのユーザーID
    period: str = "all_time",
    lie_type: Optional[str] = None,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """メンバーのSG統計を比較"""
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーシップ確認
    if not await membership_repo.is_member(group_id, user_id):
        raise ForbiddenException("グループメンバーのみアクセス可能です")
    
    # ユーザーIDリストをパース
    user_id_list = [uid.strip() for uid in user_ids.split(',') if uid.strip()]
    if not user_id_list:
        raise BadRequestException("比較するユーザーIDを指定してください")

    # メンバー以外を除外
    group_members = await membership_repo.list_by_group(group_id)
    member_ids = {member.user_id for member in group_members}
    invalid_ids = [uid for uid in user_id_list if uid not in member_ids]
    if invalid_ids:
        raise BadRequestException(
            f"指定されたユーザーはグループに所属していません: {', '.join(invalid_ids)}"
        )

    # 重複を除去（元の順序を維持）
    user_id_list = list(dict.fromkeys(user_id_list))

    period_enum = period
    
    # 比較サービスを使用
    comparison_service = ComparisonService(db)
    results = await comparison_service.compare_sg_stats(
        group_id,
        user_id_list,
        period_enum,
        lie_type
    )
    
    return results


@router.get("/{group_id}/compare/rounds", response_model=List[RoundComparisonEntry])
async def compare_rounds(
    group_id: str,
    user_ids: str,  # カンマ区切りのユーザーID
    period: str = "all_time",
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """メンバーのラウンド成績を比較"""
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーシップ確認
    if not await membership_repo.is_member(group_id, user_id):
        raise ForbiddenException("グループメンバーのみアクセス可能です")
    
    user_id_list = [uid.strip() for uid in user_ids.split(',') if uid.strip()]
    if not user_id_list:
        raise BadRequestException("比較するユーザーIDを指定してください")

    group_members = await membership_repo.list_by_group(group_id)
    member_ids = {member.user_id for member in group_members}
    invalid_ids = [uid for uid in user_id_list if uid not in member_ids]
    if invalid_ids:
        raise BadRequestException(
            f"指定されたユーザーはグループに所属していません: {', '.join(invalid_ids)}"
        )

    user_id_list = list(dict.fromkeys(user_id_list))

    period_enum = period
    
    # 比較サービスを使用
    comparison_service = ComparisonService(db)
    results = await comparison_service.compare_rounds(
        group_id,
        user_id_list,
        period_enum
    )
    
    return results


@router.get("/{group_id}/compare/activity", response_model=List[ActivityComparisonEntry])
async def compare_activity(
    group_id: str,
    user_ids: str,  # カンマ区切りのユーザーID
    period: str = "all_time",
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """メンバーの活動量を比較"""
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーシップ確認
    if not await membership_repo.is_member(group_id, user_id):
        raise ForbiddenException("グループメンバーのみアクセス可能です")
    
    user_id_list = [uid.strip() for uid in user_ids.split(',') if uid.strip()]
    if not user_id_list:
        raise BadRequestException("比較するユーザーIDを指定してください")

    group_members = await membership_repo.list_by_group(group_id)
    member_ids = {member.user_id for member in group_members}
    invalid_ids = [uid for uid in user_id_list if uid not in member_ids]
    if invalid_ids:
        raise BadRequestException(
            f"指定されたユーザーはグループに所属していません: {', '.join(invalid_ids)}"
        )

    user_id_list = list(dict.fromkeys(user_id_list))

    period_enum = period
    
    # 比較サービスを使用
    comparison_service = ComparisonService(db)
    results = await comparison_service.compare_activity(
        group_id,
        user_id_list,
        period_enum
    )
    
    return results


# ========== Phase 4: コメント・いいね機能エンドポイント ==========

from app.repositories.groups import CommentRepository, LikeRepository
from pydantic import BaseModel


class CommentCreate(BaseModel):
    """コメント作成リクエスト"""
    text: str = Field(..., min_length=1, max_length=500)


@router.post("/{group_id}/content/{content_id}/comments")
async def create_comment(
    group_id: str,
    content_id: str,
    comment_data: CommentCreate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """コメントを投稿"""
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーシップ確認
    if not await membership_repo.is_member(group_id, user_id):
        raise ForbiddenException("グループメンバーのみコメントできます")
    
    # ユーザー名を取得
    user_repo = UserRepository(db)
    user = await user_repo.get(user_id)
    username = user.username if user else "Unknown"
    
    # コメントを作成
    comment_repo = CommentRepository(db)
    comment = await comment_repo.create_comment(
        group_id=group_id,
        content_id=content_id,
        user_id=user_id,
        username=username,
        text=comment_data.text
    )
    
    # コメント数を更新
    content_repo = GroupSharedContentRepository(db)
    await content_repo.increment_comment_count(content_id)
    
    # アクティビティを作成
    activity_repo = GroupActivityRepository(db)
    await activity_repo.create_activity(
        group_id=group_id,
        user_id=user_id,
        activity_type=ActivityType.COMMENT_ADDED,
        description=f"{username} がコメントしました",
        content_id=content_id,
        metadata={"comment_id": comment.id}
    )
    
    return comment


@router.get("/{group_id}/content/{content_id}/comments")
async def get_comments(
    group_id: str,
    content_id: str,
    limit: int = 50,
    offset: int = 0,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """コメント一覧を取得"""
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーシップ確認
    if not await membership_repo.is_member(group_id, user_id):
        raise ForbiddenException("グループメンバーのみアクセス可能です")
    
    comment_repo = CommentRepository(db)
    comments = await comment_repo.list_by_content(
        group_id=group_id,
        content_id=content_id,
        limit=limit,
        offset=offset
    )
    
    return comments


@router.delete("/{group_id}/content/{content_id}/comments/{comment_id}")
async def delete_comment(
    group_id: str,
    content_id: str,
    comment_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """コメントを削除"""
    comment_repo = CommentRepository(db)
    comment = await comment_repo.get(comment_id)
    
    if not comment:
        raise NotFoundException("コメントが見つかりません")
    
    # 投稿者または管理者のみ削除可能
    membership_repo = GroupMembershipRepository(db)
    is_admin = await membership_repo.is_admin(group_id, user_id)
    
    if comment.user_id != user_id and not is_admin:
        raise ForbiddenException("コメントの削除権限がありません")
    
    # コメント削除
    await comment_repo.delete(comment_id)
    
    # コメント数を更新
    content_repo = GroupSharedContentRepository(db)
    await content_repo.decrement_comment_count(content_id)
    
    return {"message": "コメントを削除しました"}


@router.post("/{group_id}/content/{content_id}/like")
async def add_like(
    group_id: str,
    content_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """いいねをつける"""
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーシップ確認
    if not await membership_repo.is_member(group_id, user_id):
        raise ForbiddenException("グループメンバーのみいいねできます")
    
    # 既にいいね済みかチェック
    like_repo = LikeRepository(db)
    existing_like = await like_repo.get_user_like(group_id, content_id, user_id)
    
    if existing_like:
        return {"message": "既にいいね済みです", "like": existing_like}
    
    # ユーザー名を取得
    user_repo = UserRepository(db)
    user = await user_repo.get(user_id)
    username = user.username if user else "Unknown"
    
    # いいねを作成
    like = await like_repo.create_like(
        group_id=group_id,
        content_id=content_id,
        user_id=user_id,
        username=username
    )
    
    # いいね数を更新
    content_repo = GroupSharedContentRepository(db)
    await content_repo.increment_like_count(content_id)
    
    return {"message": "いいねしました", "like": like}


@router.delete("/{group_id}/content/{content_id}/like")
async def remove_like(
    group_id: str,
    content_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """いいねを解除"""
    like_repo = LikeRepository(db)
    like = await like_repo.get_user_like(group_id, content_id, user_id)
    
    if not like:
        raise NotFoundException("いいねが見つかりません")
    
    # いいね削除
    await like_repo.delete(like.id)
    
    # いいね数を更新
    content_repo = GroupSharedContentRepository(db)
    await content_repo.decrement_like_count(content_id)
    
    return {"message": "いいねを解除しました"}


@router.get("/{group_id}/content/{content_id}/likes")
async def get_likes(
    group_id: str,
    content_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """いいね一覧を取得"""
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーシップ確認
    if not await membership_repo.is_member(group_id, user_id):
        raise ForbiddenException("グループメンバーのみアクセス可能です")
    
    like_repo = LikeRepository(db)
    likes = await like_repo.list_by_content(
        group_id=group_id,
        content_id=content_id
    )
    
    return likes


# -------------------------------------------------------------------
# グループ内ラウンド検索 / メンバー履歴取得
# -------------------------------------------------------------------

class GroupRoundEntry(BaseModel):
    """グループ内ラウンドエントリ"""
    id: str
    user_id: str
    user_name: str
    played_at: str
    course_id: Optional[str] = None
    round_name: Optional[str] = None
    course_name: Optional[str] = None
    total_strokes: Optional[int] = None
    to_par: Optional[int] = None
    sg_total: Optional[float] = None
    sg_off_tee: Optional[float] = None
    sg_approach: Optional[float] = None
    sg_around_green: Optional[float] = None
    sg_putting: Optional[float] = None
    status: str = "draft"
    holes_played: Optional[int] = None
    is_competition: bool = False


class MemberSGHistoryEntry(BaseModel):
    """メンバーのSG履歴エントリ"""
    round_id: str
    played_at: str
    course_name: Optional[str] = None
    total_strokes: Optional[int] = None
    sg_total: Optional[float] = None
    sg_off_tee: Optional[float] = None
    sg_approach: Optional[float] = None
    sg_around_green: Optional[float] = None
    sg_putting: Optional[float] = None
    holes_played: Optional[int] = None


class MemberTrainingHistoryEntry(BaseModel):
    """メンバーのトレーニング履歴エントリ"""
    id: str
    entry_date: str
    training_minutes: Optional[int] = None
    training_type: Optional[str] = None
    training_notes: Optional[str] = None
    # 拡張フィールド
    practice_minutes: Optional[int] = None
    practice_balls: Optional[int] = None
    morning_completed: bool = False
    evening_completed: bool = False


@router.get("/{group_id}/rounds", response_model=List[GroupRoundEntry])
async def list_group_rounds(
    group_id: str,
    q: Optional[str] = Query(None, description="検索クエリ（ユーザー名またはコース名）"),
    user_id_filter: Optional[str] = Query(None, description="特定のメンバーのみ"),
    user_ids_filter: Optional[str] = Query(None, description="対象メンバーIDのカンマ区切り"),
    start_date: Optional[str] = Query(None, description="開始日 (YYYY-MM-DD)"),
    end_date: Optional[str] = Query(None, description="終了日 (YYYY-MM-DD)"),
    limit: int = Query(50, ge=1, le=1000),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """グループ内のラウンド一覧を取得"""
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーシップ確認
    if not await membership_repo.is_member(group_id, user_id):
        raise ForbiddenException("グループメンバーのみアクセス可能です")
    
    # グループメンバー一覧を取得
    members = await membership_repo.list_by_group(group_id)
    member_ids = [m.user_id for m in members]

    if user_ids_filter:
        requested_ids = [mid.strip() for mid in user_ids_filter.split(',') if mid.strip()]
        if not requested_ids:
            raise BadRequestException("対象メンバーIDが不正です")

        invalid_ids = [mid for mid in requested_ids if mid not in member_ids]
        if invalid_ids:
            raise BadRequestException("指定されたユーザーはグループに所属していません")

        member_ids = requested_ids
    
    if user_id_filter:
        if user_id_filter not in member_ids:
            raise BadRequestException("指定されたユーザーはグループに所属していません")
        member_ids = [user_id_filter]
    
    # ユーザー情報を並列取得（メンバー数が多い場合の待ち時間を短縮）
    user_repo = UserRepository(db)

    async def resolve_user_name(mid: str):
        try:
            user_obj = await user_repo.get(mid)
            if user_obj:
                return mid, (user_obj.display_name or user_obj.email or "Unknown")
        except Exception:
            pass
        return mid, "Unknown"

    resolved_names = await asyncio.gather(*(resolve_user_name(mid) for mid in member_ids))
    user_names = {mid: name for mid, name in resolved_names}
    
    # 各メンバーのラウンドを並列取得
    round_repo = RoundRepository(db)
    
    # 日付フィルタ用のdatetime変換
    from datetime import datetime as dt, timezone
    start_dt = dt.fromisoformat(start_date).replace(tzinfo=timezone.utc) if start_date else None
    end_dt = dt.fromisoformat(end_date).replace(tzinfo=timezone.utc) if end_date else None

    # 日付指定がある場合は batch (IN句) を使用して効率的に取得（DB側でフィルタ）
    # 日付指定がある場合は batch (IN句) を使用して効率的に取得（DB側でフィルタ）
    if start_dt and end_dt:
        all_rounds = []
        # FirestoreのIN句制限（最大10〜30）に合わせてチャンク分割
        chunk_size = 10 
        member_chunks = [member_ids[i:i + chunk_size] for i in range(0, len(member_ids), chunk_size)]
        
        async def fetch_chunk(chunk_ids):
            return await round_repo.list_by_users_and_date_range(
                user_ids=chunk_ids,
                start_date=start_dt,
                end_date=end_dt,
                status="completed",
                limit=1000 # チャンクあたりの最大数
            )
        
        chunk_tasks = [fetch_chunk(chunk) for chunk in member_chunks]
        results = await asyncio.gather(*chunk_tasks)
        
        for chunk_rounds in results:
            for r in chunk_rounds:
                # visibility check
                if hasattr(r, 'visibility') and r.visibility:
                    vis_value = r.visibility.value if hasattr(r.visibility, 'value') else str(r.visibility)
                    if vis_value == 'private' and r.user_id != user_id:
                        continue
                
                # 検索クエリでフィルタ
                if q:
                    q_lower = q.lower()
                    r_course = (r.course_name or "").lower()
                    u_name = (user_names.get(r.user_id, "") or "").lower()
                    if q_lower not in u_name and q_lower not in r_course:
                        continue
                        
                all_rounds.append({
                    "id": r.id,
                    "user_id": r.user_id,
                    "user_name": user_names.get(r.user_id, "Unknown"),
                    "played_at": r.played_at.isoformat() if r.played_at else "",
                    "course_id": getattr(r, 'course_id', None),
                    "round_name": getattr(r, 'round_name', None),
                    "course_name": r.course_name,
                    "total_strokes": r.total_strokes,
                    "to_par": getattr(r, 'to_par', None),
                    "sg_total": r.sg_total,
                    "sg_off_tee": r.sg_off_tee,
                    "sg_approach": r.sg_approach,
                    "sg_around_green": r.sg_around_green,
                    "sg_putting": r.sg_putting,
                    "status": r.status,
                    "holes_played": r.holes_played,
                    "is_competition": getattr(r, 'is_competition', False),
                })

        # 日付順ソート
        all_rounds.sort(key=lambda x: x["played_at"], reverse=True)
        return all_rounds[:limit]

    else:
        async def fetch_member_rounds(mid: str):
            try:
                # 日付指定がない場合もクエリ指定のlimitに従う（all_time等の全期間表示を正しくする）
                per_user_limit = limit
                rounds = await round_repo.list_by_user(
                    user_id=mid,
                    limit=per_user_limit,
                    status="completed"
                )
                
                processed = []
                for r in rounds:
                    # visibility が private の場合はスキップ（他人には見せない）
                    if hasattr(r, 'visibility') and r.visibility:
                        vis_value = r.visibility.value if hasattr(r.visibility, 'value') else str(r.visibility)
                        if vis_value == 'private' and mid != user_id:
                            continue
                    
                    # 検索クエリでフィルタ (ユーザー名またはコース名)
                    if q:
                        q_lower = q.lower()
                        r_course = (r.course_name or "").lower()
                        u_name = (user_names.get(mid, "") or "").lower()
                        if q_lower not in u_name and q_lower not in r_course:
                            continue
                    
                    processed.append({
                        "id": r.id,
                        "user_id": mid,
                        "user_name": user_names.get(mid, "Unknown"),
                        "played_at": r.played_at.isoformat() if r.played_at else "",
                        "course_id": getattr(r, 'course_id', None),
                        "round_name": getattr(r, 'round_name', None),
                        "course_name": r.course_name,
                        "total_strokes": r.total_strokes,
                        "to_par": getattr(r, 'to_par', None),
                        "sg_total": r.sg_total,
                        "sg_off_tee": r.sg_off_tee,
                        "sg_approach": r.sg_approach,
                        "sg_around_green": r.sg_around_green,
                        "sg_putting": r.sg_putting,
                        "status": r.status,
                        "holes_played": r.holes_played,
                        "is_competition": getattr(r, 'is_competition', False),
                    })
                return processed
            except Exception as e:
                import logging
                logging.error(f"Error fetching rounds for user {mid}: {e}")
                return []

        # 全メンバーのタスクを同時に実行
        tasks = [fetch_member_rounds(mid) for mid in member_ids]
        results = await asyncio.gather(*tasks)
        
        # 全結果を統合
        all_rounds = []
        for member_rounds in results:
            all_rounds.extend(member_rounds)
        
        # 全体を日付順で再ソート（新しい順）
        all_rounds.sort(key=lambda x: x["played_at"], reverse=True)
        
        return all_rounds[:limit]


@router.get("/{group_id}/members/{member_user_id}/sg-history", response_model=List[MemberSGHistoryEntry])
async def get_member_sg_history(
    group_id: str,
    member_user_id: str,
    period: str = Query("monthly", description="期間: weekly, monthly, yearly, all_time"),
    limit: int = Query(20, ge=1, le=1000),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """メンバーのSG履歴を取得"""
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーシップ確認
    if not await membership_repo.is_member(group_id, user_id):
        raise ForbiddenException("グループメンバーのみアクセス可能です")
    
    # 対象ユーザーもグループメンバーか確認
    if not await membership_repo.is_member(group_id, member_user_id):
        raise BadRequestException("指定されたユーザーはグループに所属していません")
    
    # 期間計算
    from datetime import datetime, timedelta
    now = datetime.now()
    start_dt = None
    recent_limit = None  # 直近N件
    
    if period == "weekly":
        start_dt = now - timedelta(days=7)
    elif period == "monthly":
        start_dt = now - timedelta(days=30)
    elif period == "yearly":
        start_dt = now - timedelta(days=365)
    elif period == "recent_10":
        recent_limit = 10
    elif period == "recent_20":
        recent_limit = 20
    # all_time / all は start_dt = None, recent_limit = None
    
    # ラウンド取得 - statusでフィルタして完了済みのみ取得
    round_repo = RoundRepository(db)
    
    # recentP_XXの場合は必要最小限だけ取得
    # 日付フィルタの場合は多めに取得してフィルタリング
    if recent_limit:
        fetch_limit = recent_limit
    elif start_dt:
        # 日付フィルタの場合、期間内に十分な数があると仮定してlimitの2倍を取得
        fetch_limit = limit * 2
    else:
        # all_timeの場合
        fetch_limit = limit
    
    rounds = await round_repo.list_by_user(
        user_id=member_user_id,
        limit=fetch_limit,
        status="completed"  # 完了済みのみに限定してパフォーマンス向上
    )
    
    history = []
    for r in rounds:
        # visibility チェック: 非公開ラウンドは本人以外には見せない
        if member_user_id != user_id:
            if hasattr(r, 'visibility') and r.visibility:
                vis_value = r.visibility.value if hasattr(r.visibility, 'value') else str(r.visibility)
                if vis_value == 'private':
                    continue
        
        # 日付フィルタ
        if start_dt and r.played_at:
            played_date = r.played_at.replace(tzinfo=None) if r.played_at.tzinfo else r.played_at
            if played_date < start_dt:
                continue
        
        # SG データがあるもののみ
        if r.sg_total is not None:
            history.append(MemberSGHistoryEntry(
                round_id=r.id,
                played_at=r.played_at.isoformat() if r.played_at else "",
                course_name=r.course_name,
                total_strokes=r.total_strokes,  # ショット入力済みの場合は必ず値がある
                sg_total=r.sg_total,
                sg_off_tee=r.sg_off_tee,
                sg_approach=r.sg_approach,
                sg_around_green=r.sg_around_green,
                sg_putting=r.sg_putting,
                holes_played=r.holes_played,
            ))
    
    # recent_XX の場合は件数制限を優先
    if recent_limit:
        return history[:recent_limit]
    return history[:limit]


@router.get("/{group_id}/members/{member_user_id}/training-history", response_model=List[MemberTrainingHistoryEntry])
async def get_member_training_history(
    group_id: str,
    member_user_id: str,
    period: str = Query("monthly", description="期間: weekly, monthly, yearly, all_time"),
    limit: int = Query(20, ge=1, le=1000),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """メンバーのトレーニング履歴を取得"""
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーシップ確認
    if not await membership_repo.is_member(group_id, user_id):
        raise ForbiddenException("グループメンバーのみアクセス可能です")
    
    # 対象ユーザーもグループメンバーか確認
    if not await membership_repo.is_member(group_id, member_user_id):
        raise BadRequestException("指定されたユーザーはグループに所属していません")
    
    journal_repo = JournalEntryRepository(db)
    journals = []

    # 日付範囲指定がある場合
    if start_date and end_date:
        journals = await journal_repo.list_by_date_range(
            user_id=member_user_id,
            start_date=start_date,
            end_date=end_date,
        )
        # 日付範囲取得の場合はlimitを無視する（カレンダー用なので全件必要）
        # ただし多すぎる場合は制限することも検討すべきだが、カレンダーは1ヶ月分（最大31日）想定
    else:
        # 期間計算
        from datetime import datetime, timedelta
        now = datetime.now()
        start_dt = None
        
        if period == "weekly":
            start_dt = now - timedelta(days=7)
        elif period == "monthly":
            start_dt = now - timedelta(days=30)
        elif period == "yearly":
            start_dt = now - timedelta(days=365)
            
        journals = await journal_repo.list_by_user(
            user_id=member_user_id,
            limit=limit * 3  # トレーニングありの日誌のみフィルタするので多めに取得
        )

        # 日付フィルタ（start_date/end_date指定なしの場合）
        if start_dt:
            filtered_journals = []
            for j in journals:
                if j.entry_date:
                     entry_date_dt = datetime.combine(j.entry_date, datetime.min.time()) if hasattr(j.entry_date, 'year') else j.entry_date
                     if isinstance(entry_date_dt, datetime) and entry_date_dt >= start_dt:
                         filtered_journals.append(j)
            journals = filtered_journals

    history = []
    for j in journals:
        # トレーニングまたは練習、日誌入力がある場合に追加
        has_training = j.training_minutes and j.training_minutes > 0
        has_practice = (j.practice_minutes and j.practice_minutes > 0) or (j.practice_balls and j.practice_balls > 0)
        has_journal = j.morning_completed or j.evening_completed
        
        if has_training or has_practice or has_journal:
            history.append(MemberTrainingHistoryEntry(
                id=j.id,
                entry_date=j.entry_date.isoformat() if j.entry_date else "",
                training_minutes=j.training_minutes,
                training_type=j.training_type,
                training_notes=j.training_notes,
                practice_minutes=j.practice_minutes,
                practice_balls=j.practice_balls,
                morning_completed=j.morning_completed,
                evening_completed=j.evening_completed,
            ))
            
    # 日付範囲指定時はlimit適用せず全て返す
    if start_date and end_date:
        return history
        
    return history[:limit]


# ============================================================================
# メンバー活動進捗
# ============================================================================

class MemberActivitySummary(BaseModel):
    """メンバーの活動サマリー"""
    user_id: str = Field(..., description="ユーザーID")
    display_name: str = Field(..., description="表示名")
    last_round_date: Optional[str] = Field(None, description="最終ラウンド日付")
    last_journal_date: Optional[str] = Field(None, description="最終日誌記録日付")


class MemberActivityResponse(BaseModel):
    """メンバー活動レスポンス"""
    members: List[MemberActivitySummary] = Field(..., description="メンバー活動リスト")


@router.get("/{group_id}/member-activity", response_model=MemberActivityResponse)
async def get_member_activity_summary(
    group_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> MemberActivityResponse:
    """グループメンバーの活動進捗サマリーを取得"""
    membership_repo = GroupMembershipRepository(db)
    user_repo = UserRepository(db)
    
    # メンバーかどうか確認
    is_member = await membership_repo.is_member(group_id, user_id)
    if not is_member:
        raise ForbiddenException("このグループにアクセスする権限がありません")
    
    # グループメンバー一覧を取得
    members = await membership_repo.list_by_group(group_id)
    user_ids = [member.user_id for member in members]
    
    if not user_ids:
        return MemberActivityResponse(members=[])
    
    # ユーザー情報を一括取得（Userモデルに追加されたlast_round_date, last_journal_dateを含む）
    users_map = await user_repo.get_batch(user_ids)
    
    # 保存済みの日付情報をまとめて返す（高速化のため、ここでは再計算を行わない）
    member_summaries = []
    for member in members:
        user_info = users_map.get(member.user_id)
        
        last_round_date = None
        last_journal_date = None
        if user_info:
            # ユーザー情報にキャッシュされた最新日付を取得
            last_round_date = getattr(user_info, 'last_round_date', None)
            last_journal_date = getattr(user_info, 'last_journal_date', None)
        
        member_summaries.append(MemberActivitySummary(
            user_id=member.user_id,
            display_name=(user_info.display_name or "不明") if user_info else "不明",
            last_round_date=last_round_date,
            last_journal_date=last_journal_date,
        ))
    
    # 名前順にソート
    member_summaries.sort(key=lambda x: x.display_name)
    
    return MemberActivityResponse(members=member_summaries)


@router.post("/{group_id}/member-activity/refresh", response_model=MemberActivityResponse)
async def refresh_member_activity_summary(
    group_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> MemberActivityResponse:
    """グループメンバーの活動進捗サマリーを強制再計算して取得"""
    import logging
    logger = logging.getLogger(__name__)
    
    membership_repo = GroupMembershipRepository(db)
    user_repo = UserRepository(db)
    
    # メンバーかどうか確認
    is_member = await membership_repo.is_member(group_id, user_id)
    if not is_member:
        raise ForbiddenException("このグループにアクセスする権限がありません")
    
    # グループメンバー一覧を取得
    members = await membership_repo.list_by_group(group_id)
    user_ids = [member.user_id for member in members]
    
    if not user_ids:
        return MemberActivityResponse(members=[])
    
    logger.info(f"[member-activity-refresh] Recalculating for {len(user_ids)} members")
    
    users_ref = db.collection(collection_name("users"))
    rounds_ref = db.collection(collection_name("rounds"))
    journals_ref = db.collection(collection_name("journal_entries"))
    
    updated_users_map = {}
    
    for member_user_id in user_ids:
        updates = {}
        
        # 1. 最新の完了ラウンド取得
        try:
            # メモリソートで確実に最新を取得
            rounds_query = rounds_ref.where("user_id", "==", member_user_id).limit(50)
            rounds_docs = list(rounds_query.stream())
            
            valid_rounds = []
            for doc in rounds_docs:
                data = doc.to_dict()
                if data.get("status") == "completed" and data.get("played_at"):
                    valid_rounds.append(data)
            
            if valid_rounds:
                # 日付順に降順ソート
                valid_rounds.sort(key=lambda r: r.get("played_at", "") if r.get("played_at") else "", reverse=True)
                latest_round = valid_rounds[0]
                played_at = latest_round.get("played_at")
                
                if played_at:
                    date_str = played_at.isoformat().split('T')[0] if hasattr(played_at, 'isoformat') else str(played_at).split('T')[0]
                    updates["last_round_date"] = date_str
        except Exception as e:
            logger.error(f"Error refreshing rounds for {member_user_id}: {e}")

        # 2. 最新の日誌取得
        try:
            # メモリソートで確実に最新を取得
            journals_query = journals_ref.where("user_id", "==", member_user_id).limit(50)
            journals_docs = list(journals_query.stream())
            
            valid_journals = []
            for doc in journals_docs:
                data = doc.to_dict()
                if data.get("entry_date"):
                    valid_journals.append(data)
            
            if valid_journals:
                # 日付順に降順ソート
                valid_journals.sort(key=lambda j: str(j.get("entry_date", "")), reverse=True)
                latest_journal = valid_journals[0]
                entry_date = latest_journal.get("entry_date")
                
                if entry_date:
                    date_str = entry_date.isoformat().split('T')[0] if hasattr(entry_date, 'isoformat') else str(entry_date).split('T')[0]
                    updates["last_journal_date"] = date_str
        except Exception as e:
            logger.error(f"Error refreshing journals for {member_user_id}: {e}")
        
        # 更新実行
        if updates:
            try:
                users_ref.document(member_user_id).set(updates, merge=True)
                updated_users_map[member_user_id] = updates
            except Exception as e:
                logger.error(f"Failed to update user doc {member_user_id}: {e}")

    # 最新情報を再取得
    users_map = await user_repo.get_batch(user_ids)
    
    # 結果をまとめる
    member_summaries = []
    for member in members:
        user_info = users_map.get(member.user_id)
        
        # user_infoから取得できない場合は、今回のupdate情報を使用（反映待ち対策）
        last_round_date = None
        last_journal_date = None
        
        if user_info:
            last_round_date = getattr(user_info, 'last_round_date', None)
            last_journal_date = getattr(user_info, 'last_journal_date', None)
        
        # キャッシュ等の反映遅延があれば、今回計算した値で上書き表示
        if member.user_id in updated_users_map:
            u = updated_users_map[member.user_id]
            if "last_round_date" in u:
                last_round_date = u["last_round_date"]
            if "last_journal_date" in u:
                last_journal_date = u["last_journal_date"]
        
        member_summaries.append(MemberActivitySummary(
            user_id=member.user_id,
            display_name=(user_info.display_name or "不明") if user_info else "不明",
            last_round_date=last_round_date,
            last_journal_date=last_journal_date,
        ))
    
    # 名前順にソート
    member_summaries.sort(key=lambda x: x.display_name)
    
    return MemberActivityResponse(members=member_summaries)




# ============================================================================
# メンバーカレンダーデータ
# ============================================================================

@router.get("/{group_id}/members/{member_user_id}/calendar-data")
async def get_member_calendar_data(
    group_id: str,
    member_user_id: str,
    year: int = Query(..., description="年"),
    month: int = Query(..., description="月"),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """メンバーのカレンダー用データを取得（日誌・ラウンドの有無）"""
    membership_repo = GroupMembershipRepository(db)
    
    # メンバーシップ確認（アクセス権）
    if not await membership_repo.is_member(group_id, user_id):
        raise ForbiddenException("グループメンバーのみアクセス可能です")
    
    # 対象ユーザーもグループメンバーか確認
    if not await membership_repo.is_member(group_id, member_user_id):
        raise BadRequestException("指定されたユーザーはグループに所属していません")
    
    # 日付範囲の計算
    from calendar import monthrange
    start_date = date(year, month, 1)
    _, last_day = monthrange(year, month)
    end_date = date(year, month, last_day)
    
    journal_repo = JournalEntryRepository(db)
    # ここで filter_journal_fields はしなくてよい（詳細データは返さないため）
    # 返すのは has_morning, has_evening, has_round, id だけ
    journals = await journal_repo.list_by_date_range(
        user_id=member_user_id,
        start_date=start_date,
        end_date=end_date,
    )
    
    # ラウンドデータも取得
    from app.repositories.rounds import RoundRepository
    round_repo = RoundRepository(db)
    
    # インデックス未作成の可能性があるため、list_by_user（フォールバック付き）を使用
    # ステータス=completed のみ取得
    all_rounds = await round_repo.list_by_user(
        user_id=member_user_id,
        status="completed",
        limit=None # 全件取得して日付でフィルタ（件数はそれほど多くないと想定）
    )
    
    # 日付範囲でフィルタリング (UTC/Localの考慮が必要だが、簡易的に日付比較)
    from datetime import datetime, time
    # start_date/end_date は date型
    
    rounds_docs = []
    for r in all_rounds:
        # played_at は datetime
        # タイムゾーンを考慮せず、日付部分だけで比較
        if not r.played_at:
            continue
        
        # visibility チェック: 非公開ラウンドは本人以外には見せない
        if member_user_id != user_id:
            if hasattr(r, 'visibility') and r.visibility:
                vis_value = r.visibility.value if hasattr(r.visibility, 'value') else str(r.visibility)
                if vis_value == 'private':
                    continue
            
        r_date = r.played_at.date()
        if start_date <= r_date <= end_date:
            rounds_docs.append(r)
    
    # データをマージして日別ステータスを作成
    calendar_data = {}
    
    # 日誌データ
    for j in journals:
        d_str = j.entry_date.strftime("%Y-%m-%d")
        if d_str not in calendar_data:
            calendar_data[d_str] = {
                "date": d_str,
                "has_morning": False,
                "has_evening": False,
                "has_round": False,
                "journal_id": None,
                "round_id": None
            }
        
        if j.morning_completed:
            calendar_data[d_str]["has_morning"] = True
        if j.evening_completed:
            calendar_data[d_str]["has_evening"] = True
        
        calendar_data[d_str]["journal_id"] = j.id

    # ラウンドデータ
    for doc in rounds_docs:
        played_at = doc.played_at
        
        if not played_at:
            continue
            
        # played_at は datetime (UTC) なので date に変換 (JST考慮が必要だが、簡易的に日付部分)
        # Firebase Admin SDKのdatetimeはtzinfo付きのはず
        if hasattr(played_at, 'date'):
             r_date = played_at.date()
        else:
             # datetime文字の場合など
             try:
                 r_date = datetime.fromisoformat(str(played_at)).date()
             except:
                 continue

        d_str = r_date.strftime("%Y-%m-%d")
        
        if d_str not in calendar_data:
            calendar_data[d_str] = {
                "date": d_str,
                "has_morning": False,
                "has_evening": False,
                "has_round": False,
                "journal_id": None,
                "round_id": None
            }
        
        calendar_data[d_str]["has_round"] = True
        calendar_data[d_str]["round_id"] = doc.id
        
    return list(calendar_data.values())
