"""
ラウンド管理のAPIエンドポイント
"""
from typing import List, Optional
from datetime import date
import secrets

from fastapi import APIRouter, Depends, Query, HTTPException, BackgroundTasks
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.core.auth import get_current_user_id
from app.core.exceptions import NotFoundException, ForbiddenException
from app.dependencies import get_firestore_client
from app.models.rounds import (
    Round,
    RoundCreate,
    RoundUpdate,
    RoundHole,
    RoundHoleCreate,
    RoundHoleUpdate,
    Shot,
    ShotCreate,
    Visibility,
    RoundsListResponse,
)
from pydantic import BaseModel, Field
from app.repositories.rounds import (
    RoundRepository,
    RoundHoleRepository,
    ShotRepository,
)
from app.repositories.users import UserRepository
from app.utils.firestore_names import collection_ref, collection_name
from app.services.strokes_gained import (
    calculate_shot_sg,
    normalize_lie,
    get_expected_strokes,
)
from app.services.round_stats import recalculate_round_stats
from decimal import Decimal, ROUND_HALF_UP
import os
import json
from google.cloud import firestore as gcfire

router = APIRouter(prefix="/rounds", tags=["ラウンド"])


async def update_user_last_round_date(db: FirestoreClient, user_id: str, played_at):
    """Update the last_round_date field on the user document if this date is newer"""
    try:
        user_ref = db.collection(collection_name("users")).document(user_id)
        user_doc = user_ref.get()
        
        # Convert played_at to string for comparison
        new_date_str = played_at.isoformat() if hasattr(played_at, 'isoformat') else str(played_at)
        new_date_str = new_date_str.split('T')[0]  # Keep only date part
        
        if user_doc.exists:
            current_data = user_doc.to_dict()
            current_last = current_data.get('last_round_date')
            
            # Update only if new date is newer or no existing date
            if not current_last or new_date_str > str(current_last).split('T')[0]:
                user_ref.update({'last_round_date': new_date_str})
        else:
            # User document doesn't exist, create/set the field
            user_ref.set({'last_round_date': new_date_str}, merge=True)
    except Exception as e:
        print(f"[update_user_last_round_date] Error: {e}")


async def check_round_read_access(
    db: FirestoreClient,
    round_obj: Round,
    user_id: str
) -> bool:
    """
    ラウンドへの読み取りアクセス権を確認する
    
    Returns:
        True: アクセス権あり
        False: アクセス権なし
    """
    from app.repositories.groups import GroupMembershipRepository, GroupSharedContentRepository
    
    # 1. 自分のラウンド
    if round_obj.user_id == user_id:
        return True
    
    # 2. 公開ラウンド
    if round_obj.visibility != Visibility.PRIVATE:
        return True
    
    # 3. 同じグループに所属していて、そのグループにラウンドが共有されている
    membership_repo = GroupMembershipRepository(db)
    shared_content_repo = GroupSharedContentRepository(db)
    
    # ユーザーが所属しているグループを取得
    user_memberships = await membership_repo.list_by_user(user_id)
    user_group_ids = [m.group_id for m in user_memberships]
    
    # ラウンドオーナーが所属しているグループを取得
    owner_memberships = await membership_repo.list_by_user(round_obj.user_id)
    
    # 共通のグループがあり、そのグループにラウンドが共有されているか確認
    for owner_membership in owner_memberships:
        if owner_membership.group_id in user_group_ids:
            # このグループにラウンドが共有されているか確認
            shared = await shared_content_repo.get_by_content(
                owner_membership.group_id, round_obj.id
            )
            if shared:
                return True
    
    return False


def load_courses_data():
    """courses.jsonからコースデータを読み込む"""
    courses_json_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
        "data",
        "courses.json"
    )
    with open(courses_json_path, 'r', encoding='utf-8') as f:
        return json.load(f)


def get_hole_data_for_round(course_id: str, first_loop_name: str, second_loop_name: Optional[str], tee_name: str):
    """
    指定されたコース、ループ、ティーの各ホールのpar/yardageを取得
    
    Returns:
        dict: {
            "holes": [{"hole_number": 1, "par": 4, "yardage": 350}, ...],
            "course_rating": float or None,
            "slope_rating": int or None
        }
    """
    courses = load_courses_data()
    
    # course_idでコースを検索
    course = None
    for c in courses:
        if c.get('id') == course_id or str(c.get('gora_course_id')) == str(course_id):
            course = c
            break
    
    if not course or 'loops' not in course:
        return {"holes": [], "course_rating": None, "slope_rating": None}
    
    holes_data = []
    hole_counter = 1
    course_rating = None
    slope_rating = None
    
    # ティー情報を取得（course rating / slope rating）
    def find_tee_rating(loop_obj, tee_name_to_match):
        """ループ内の指定ティー名のrating/slopeを取得"""
        for tee in loop_obj.get('tees', []):
            tee_n = tee.get('name', '')
            if tee_name_to_match in tee_n or tee_n in tee_name_to_match:
                return tee.get('rating'), tee.get('slope')
        return None, None
    
    # 前半ループ
    for loop in course['loops']:
        if loop.get('name') == first_loop_name:
            # ティー情報を取得（前半ループから）
            if course_rating is None:
                course_rating, slope_rating = find_tee_rating(loop, tee_name)
            
            for hole in loop.get('holes', []):
                yardages = hole.get('yardages', {})
                # ティー名でyardageを取得（完全一致または部分一致）
                yardage = None
                for tee_key, tee_value in yardages.items():
                    if tee_name in tee_key or tee_key in tee_name:
                        yardage = tee_value
                        break
                
                # 見つからない場合は最初のティーを使用
                if yardage is None and yardages:
                    yardage = list(yardages.values())[0]
                
                holes_data.append({
                    "hole_number": hole_counter,
                    "par": hole.get('par', 4),
                    "yardage": yardage or 0,
                })
                hole_counter += 1
            break
    
    # 後半ループ
    if second_loop_name:
        for loop in course['loops']:
            if loop.get('name') == second_loop_name:
                for hole in loop.get('holes', []):
                    yardages = hole.get('yardages', {})
                    yardage = None
                    for tee_key, tee_value in yardages.items():
                        if tee_name in tee_key or tee_key in tee_name:
                            yardage = tee_value
                            break
                    
                    if yardage is None and yardages:
                        yardage = list(yardages.values())[0]
                    
                    holes_data.append({
                        "hole_number": hole_counter,
                        "par": hole.get('par', 4),
                        "yardage": yardage or 0,
                    })
                    hole_counter += 1
                break
    
    # デフォルト値を設定（rating/slopeがない場合）
    if course_rating is None and holes_data:
        # 合計parから推定（18ホールなら通常72）
        total_par = sum(h['par'] for h in holes_data)
        course_rating = float(total_par)
    
    if slope_rating is None:
        # 標準slope rating
        slope_rating = 113
    
    return {
        "holes": holes_data,
        "course_rating": course_rating,
        "slope_rating": slope_rating
    }


def resolve_course_handicap_data(round_obj: Round):
    """ラウンドに不足しているレーティング情報をコース情報から補完して返す"""
    course_rating = round_obj.course_rating
    slope_rating = round_obj.slope_rating
    course_par = round_obj.course_par

    if (course_rating is None or slope_rating is None or course_par is None) and round_obj.course_id:
        hole_pack = get_hole_data_for_round(
            round_obj.course_id,
            round_obj.first_loop_name or "",
            round_obj.second_loop_name,
            round_obj.tee_name or ""
        )

        if course_rating is None:
            cr = hole_pack.get("course_rating")
            course_rating = Decimal(str(cr)) if cr is not None else None
        if slope_rating is None:
            slope_rating = hole_pack.get("slope_rating")
        if course_par is None and hole_pack.get("holes"):
            course_par = sum(h.get("par", 4) for h in hole_pack["holes"])

    return course_rating, slope_rating, course_par


@router.get("", response_model=RoundsListResponse)
async def list_rounds(
    user_id: str = Depends(get_current_user_id),
    limit: Optional[int] = Query(20, ge=1, le=1000),
    offset: Optional[int] = Query(0, ge=0),
    visibility: Optional[Visibility] = None,
    status: Optional[str] = Query(None, description="ラウンドのステータスでフィルタ (draft, completed)"),
    q: Optional[str] = Query(None, description="コース名/ラウンド名/メモを部分一致で検索"),
    start: Optional[date] = Query(None, description="プレー日(開始)"),
    end: Optional[date] = Query(None, description="プレー日(終了)"),
    course: Optional[str] = Query(None, description="コースIDまたは名称でフィルタ"),
    db: FirestoreClient = Depends(get_firestore_client),
) -> RoundsListResponse:
    """ラウンド一覧を取得"""
    round_repo = RoundRepository(db)
    extra_filters = any([
        q,
        start,
        end,
        course and course not in ("", "all"),
    ])

    repo_limit = None if extra_filters else limit
    repo_offset = None if extra_filters else offset

    # Optimized query for date range
    if start and end:
        rounds = await round_repo.list_by_date_range(
            user_id=user_id,
            start_date=start,
            end_date=end,
            status=status,
        )
        # visibility filter needs to be applied manually since it's not in the range query
        if visibility:
            rounds = [r for r in rounds if r.visibility == visibility]
    else:
        rounds = await round_repo.list_by_user(
            user_id=user_id,
            limit=repo_limit,
            offset=repo_offset,
            visibility=visibility,
            status=status,
        )

    filtered_rounds = rounds
    total_count = len(filtered_rounds)

    if extra_filters:
        q_lower = q.lower() if q else None
        normalized_course = course.lower() if course else None

        def match_course(target_id: Optional[str], target_name: Optional[str]) -> bool:
            if not normalized_course or normalized_course in ("", "all"):
                return True
            if target_id and normalized_course in str(target_id).lower():
                return True
            if target_name and normalized_course in target_name.lower():
                return True
            return False

        filtered = []
        for round_obj in rounds:
            played_at = round_obj.played_at
            played_date = played_at.date() if played_at else None

            if start and played_date and played_date < start:
                continue
            if start and not played_date:
                continue
            if end and played_date and played_date > end:
                continue
            if end and not played_date:
                continue

            if q_lower:
                fields = [round_obj.round_name, round_obj.course_name, round_obj.notes]
                if not any(field and q_lower in field.lower() for field in fields):
                    continue

            if not match_course(round_obj.course_id, round_obj.course_name):
                continue

            filtered.append(round_obj)

        total_count = len(filtered)
        filtered_rounds = filtered

        if offset:
            filtered_rounds = filtered_rounds[offset:]
        if limit:
            filtered_rounds = filtered_rounds[:limit]

    has_more = False
    if extra_filters and limit:
        has_more = ((offset or 0) + len(filtered_rounds)) < total_count

    # 完了済みラウンドでSG値が欠落している場合は自動的に再計算
    rounds_to_recalc = []
    for round_obj in filtered_rounds:
        if (round_obj.status == "completed" and 
            round_obj.sg_total == 0 and 
            round_obj.sg_off_tee == 0 and 
            round_obj.sg_approach == 0 and 
            round_obj.sg_around_green == 0 and 
            round_obj.sg_putting == 0):
            rounds_to_recalc.append(round_obj.id)
    
    # バックグラウンドで再計算（非同期）
    if rounds_to_recalc:
        print(f"[INFO] Auto-recalculating {len(rounds_to_recalc)} rounds with missing SG data")
        for round_id in rounds_to_recalc:
            try:
                await recalculate_round_stats(db, round_id, user_id)
                print(f"[INFO] Recalculated round {round_id}")
            except Exception as e:
                print(f"[WARNING] Failed to recalculate round {round_id}: {e}")
        
        # 再計算後、再度データを取得
        filtered_rounds = await round_repo.list_by_user(
            user_id=user_id,
            limit=repo_limit,
            offset=repo_offset,
            visibility=visibility,
            status=status,
        )
        
        # フィルタを再適用
        if extra_filters:
            filtered = []
            for round_obj in filtered_rounds:
                played_at = round_obj.played_at
                played_date = played_at.date() if played_at else None

                if start and played_date and played_date < start:
                    continue
                if start and not played_date:
                    continue
                if end and played_date and played_date > end:
                    continue
                if end and not played_date:
                    continue

                if q_lower:
                    fields = [round_obj.round_name, round_obj.course_name, round_obj.notes]
                    if not any(field and q_lower in field.lower() for field in fields):
                        continue

                if not match_course(round_obj.course_id, round_obj.course_name):
                    continue

                filtered.append(round_obj)

            filtered_rounds = filtered

            if offset:
                filtered_rounds = filtered_rounds[offset:]
            if limit:
                filtered_rounds = filtered_rounds[:limit]

    return RoundsListResponse(
        items=filtered_rounds,
        total=total_count,
        has_more=has_more,
    )


@router.post("", response_model=Round, status_code=201)
async def create_round(
    round_data: RoundCreate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> Round:
    """新規ラウンドを作成"""
    round_repo = RoundRepository(db)
    round_hole_repo = RoundHoleRepository(db)
    
    # hole_parsはRoundモデルには含めない（ホール作成用のみ）
    round_dict = round_data.model_dump(exclude={'hole_pars'})
    
    round_obj = Round(
        user_id=user_id,
        **round_dict,
    )
    
    created_round = await round_repo.create(round_obj)
    
    # 手動入力モード（hole_parsが指定されている場合）
    if round_data.hole_pars:
        holes_to_save = []
        for hole_num in range(1, 19):
            # hole_parsのキーは文字列 ("1", "2", ...) または数値
            par = round_data.hole_pars.get(str(hole_num)) or round_data.hole_pars.get(hole_num, 4)
            round_hole = RoundHole(
                round_id=created_round.id,
                hole_number=hole_num,
                par=par,
                yardage=0,  # 手動入力の場合はヤーデージ不明
                strokes=0,
            )
            holes_to_save.append(round_hole)
        
        # バッチで一括保存
        await round_hole_repo.batch_repo.save_round_holes(created_round.id, holes_to_save)
    
    # コース検索モード（course_idが指定されている場合）
    elif created_round.course_id and created_round.first_loop_name and created_round.tee_name:
        round_data = get_hole_data_for_round(
            course_id=created_round.course_id,
            first_loop_name=created_round.first_loop_name,
            second_loop_name=created_round.second_loop_name,
            tee_name=created_round.tee_name,
        )
        
        # ホールデータをバッチで登録（1ラウンド = 1ドキュメント）
        holes_to_save = []
        for hole_data in round_data['holes']:
            round_hole = RoundHole(
                round_id=created_round.id,
                hole_number=hole_data['hole_number'],
                par=hole_data['par'],
                yardage=hole_data['yardage'],
                strokes=0,  # 初期値
            )
            holes_to_save.append(round_hole)
        
        # バッチで一括保存
        await round_hole_repo.batch_repo.save_round_holes(created_round.id, holes_to_save)
        
        # course_ratingとslope_ratingをラウンドに設定
        if round_data['course_rating'] is not None or round_data['slope_rating'] is not None:
            update_dict = {}
            if round_data['course_rating'] is not None:
                update_dict['course_rating'] = round_data['course_rating']
            if round_data['slope_rating'] is not None:
                update_dict['slope_rating'] = round_data['slope_rating']
            
            created_round = await round_repo.update(created_round.id, update_dict)
    
    if created_round.include_in_stats and created_round.status == "completed":
        await round_repo.refresh_stats_cache(user_id)

    # Update user's last_round_date if completed
    if created_round.status == "completed" and created_round.played_at:
        await update_user_last_round_date(db, user_id, created_round.played_at)

    return created_round


@router.get("/{round_id}", response_model=Round)
async def get_round(
    round_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> Round:
    """ラウンドの詳細を取得"""
    from app.repositories.users import UserRepository
    
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)
    
    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")
    
    # アクセス権チェック
    if not await check_round_read_access(db, round_obj, user_id):
        raise ForbiddenException("このラウンドにアクセスする権限がありません")
    
    # ユーザー名を取得して付加
    if not round_obj.user_name:
        user_repo = UserRepository(db)
        owner = await user_repo.get(round_obj.user_id)
        if owner:
            round_obj.user_name = owner.display_name or owner.email or "Unknown"
    
    return round_obj


@router.patch("/{round_id}", response_model=Round)
async def update_round(
    round_id: str,
    round_update: RoundUpdate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> Round:
    """ラウンドを更新"""
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)
    
    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドを更新する権限がありません")
    
    updates = round_update.model_dump(exclude_none=True)

    # 非公開(PRIVATE)に変更された場合、共有トークンをクリアしてリンクを無効化
    if updates.get('visibility') == Visibility.PRIVATE and round_obj.share_token:
        updates['share_token'] = None

    updated_round = await round_repo.update(round_id, updates)

    # 統計キャッシュ更新が必要なフィールド
    # - スコア系: total_strokes, to_par, putts, sg_*
    # - 状態系: include_in_stats, status
    # - ハンディキャップ系: course_rating, slope_rating, adjusted_gross_score
    # - 公開範囲: visibility（グループランキングに影響）
    stats_sensitive_fields = {
        "include_in_stats",
        "status",
        "visibility",
        "total_strokes",
        "to_par",
        "putts",
        "sg_total",
        "sg_off_tee",
        "sg_approach",
        "sg_around_green",
        "sg_putting",
        "course_rating",
        "slope_rating",
        "adjusted_gross_score",
    }
    if any(field in updates for field in stats_sensitive_fields):
        await round_repo.refresh_stats_cache(user_id)

    # Update user's last_round_date if played_at changed or status completed
    if updated_round.status == "completed" and updated_round.played_at:
        await update_user_last_round_date(db, user_id, updated_round.played_at)

    # ラウンド基本情報の変更に応じて round_holes を再生成
    try:
        # 変更検知（コース、ループ、ティー）
        course_changed = any([
            'course_id' in updates,
            'first_loop_name' in updates,
            'second_loop_name' in updates,
            'tee_name' in updates,
        ])

        if course_changed and updated_round.course_id and updated_round.first_loop_name and updated_round.tee_name:
            hole_repo = RoundHoleRepository(db)

            # 既存ホールを全削除（確実に完了を待つ）
            deleted_count = await hole_repo.delete_by_round(round_id)
            print(f'[update_round] Deleted {deleted_count} existing holes for round {round_id}')

            # 新しいホール構成を courses.json から取得
            hole_pack = get_hole_data_for_round(
                course_id=updated_round.course_id,
                first_loop_name=updated_round.first_loop_name,
                second_loop_name=updated_round.second_loop_name,
                tee_name=updated_round.tee_name,
            )

            print(f'[update_round] Creating {len(hole_pack["holes"])} new holes for round {round_id}')

            # ホールデータをバッチで保存（重複の心配なし）
            holes_to_save = []
            for hole_data in hole_pack['holes']:
                rh = RoundHole(
                    round_id=updated_round.id,
                    hole_number=hole_data['hole_number'],
                    par=hole_data['par'],
                    yardage=hole_data['yardage'],
                    strokes=0,
                )
                holes_to_save.append(rh)

            # バッチで一括保存（1ラウンド = 1ドキュメント、重複は発生しない）
            await hole_repo.batch_repo.save_round_holes(updated_round.id, holes_to_save)
            
            print(f'[update_round] Successfully created {len(holes_to_save)} holes')

            # rating/slope と holes_played を更新
            patch: dict = {}
            if hole_pack.get('course_rating') is not None:
                patch['course_rating'] = hole_pack['course_rating']
            if hole_pack.get('slope_rating') is not None:
                patch['slope_rating'] = hole_pack['slope_rating']
            patch['holes_played'] = len(hole_pack.get('holes', []))
            if patch:
                updated_round = await round_repo.update(round_id, patch)
                # コース情報変更によりrating/slopeが更新された場合は統計キャッシュも更新
                await round_repo.refresh_stats_cache(user_id)
    except Exception as e:
        # ホール再生成は失敗しても致命的ではないのでログに留める
        print('[update_round] failed to regenerate round_holes:', e)
        import traceback
        traceback.print_exc()

    return updated_round


@router.post("/{round_id}/complete", response_model=Round)
async def complete_round(
    round_id: str,
    background_tasks: BackgroundTasks,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> Round:
    """
    ラウンドを完了してスコアを登録（統計に含める）
    
    注意: 統計再計算などの重い処理はバックグラウンドで行われます。
    レスポンスは即座に返されますが、ダッシュボードの統計に反映されるまで数秒かかる場合があります。
    """
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)
    
    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドを完了する権限がありません")
    
    # 即座に完了状態に更新
    if round_obj.status != "completed":
        round_obj.status = "completed"
        # played_atがあればlast_round_dateを更新
        if round_obj.played_at:
             await update_user_last_round_date(db, user_id, round_obj.played_at)
        await round_repo.update(round_id, {"status": "completed"})

    # バックグラウンドタスク定義
    async def run_round_calculations():
        try:
            # 統計再計算（これ自体がラウンドのstatus=completedをセットし、キャッシュも更新する）
            print(f"[BG] Starting stats recalculation for round {round_id}")
            await recalculate_round_stats(db, round_id, user_id)
            print(f"[BG] Stats recalculation finished for round {round_id}")
            
            # Personal Curveの再計算
            try:
                from app.services.personal_sg_service import PersonalSGService
                svc = PersonalSGService(db)
                print(f"[BG] Starting Personal SG recalculation for user {user_id}")
                await svc.recalculate_personal_curve(user_id)
                print(f"[BG] Personal SG recalculation finished for user {user_id}")
            except Exception as e:
                print(f"[BG] failed to recalculate personal curve: {e}")
                
        except Exception as e:
             print(f"[BG] Error in background calculation for round {round_id}: {e}")

    # バックグラウンドタスクに追加
    background_tasks.add_task(run_round_calculations)
    
    return round_obj


@router.post("/{round_id}/recalculate", response_model=Round)
async def recalculate_round(
    round_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> Round:
    """ラウンドの統計を再計算する（既存ラウンド用）"""
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)
    
    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドを再計算する権限がありません")
    
    # 統計再計算
    try:
        updated_round = await recalculate_round_stats(db, round_id, user_id)
        return updated_round
    except ValueError as e:
        raise ForbiddenException(str(e))
    except Exception as e:
        print(f"Error recalculating round {round_id}: {e}")
        raise Exception("ラウンドの再計算処理に失敗しました")



@router.delete("/{round_id}", status_code=204)
async def delete_round(
    round_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """ラウンドを削除"""
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)
    
    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドを削除する権限がありません")
    
    # 関連するホール・ショットも削除
    hole_repo = RoundHoleRepository(db)
    shot_repo = ShotRepository(db)
    
    await hole_repo.delete_by_round(round_id)
    await shot_repo.round_shots_repo.delete_round_shots(round_id)
    await round_repo.delete(round_id)
    await round_repo.refresh_stats_cache(user_id)


class ShareTokenResponse(BaseModel):
    """共有トークンレスポンス"""
    share_token: str = Field(..., description="生成された共有トークン")
    share_url: str = Field(..., description="共有URL")


@router.post("/{round_id}/generate-share-token", response_model=ShareTokenResponse)
async def generate_share_token(
    round_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> ShareTokenResponse:
    """
    ラウンドのゲスト共有用トークンを生成（または既存のトークンを返す）
    
    - オーナーのみ実行可能
    - 既存のトークンがある場合は新しいトークンを生成せずに既存のものを返す
    - トークンは一意で推測困難なランダム文字列
    """
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)
    
    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドの共有トークンを生成する権限がありません")
    
    # 既存のトークンがある場合はそれを再利用（上書きしない）
    if round_obj.share_token and round_obj.visibility != Visibility.PRIVATE:
        existing_url = f"/public/rounds/share/{round_obj.share_token}"
        return ShareTokenResponse(
            share_token=round_obj.share_token,
            share_url=existing_url
        )
    
    # 新しいトークンを生成（32バイトのランダム文字列）
    new_token = secrets.token_urlsafe(32)
    
    # ラウンドを更新
    round_update = RoundUpdate(share_token=new_token)
    await round_repo.update(round_id, round_update.model_dump(exclude_none=True))
    
    # 共有URLを構築（フロントエンドのベースURLは環境変数から取得）
    # ここでは相対パスを返す（フロントエンドで完全なURLを構築）
    share_url = f"/public/rounds/share/{new_token}"
    
    return ShareTokenResponse(
        share_token=new_token,
        share_url=share_url
    )


@router.patch("/bulk/visibility")
async def bulk_update_visibility(
    round_ids: List[str],
    visibility: Visibility,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """複数のラウンドの公開範囲を一括更新"""
    round_repo = RoundRepository(db)
    
    updated_count = 0
    skipped_count = 0
    
    for round_id in round_ids:
        round_obj = await round_repo.get(round_id)
        
        if not round_obj:
            skipped_count += 1
            continue
            
        if round_obj.user_id != user_id:
            skipped_count += 1
            continue
        
        updates = {"visibility": visibility}
        
        # 非公開(PRIVATE)に変更された場合、共有トークンをクリアしてリンクを無効化
        if visibility == Visibility.PRIVATE and round_obj.share_token:
            updates["share_token"] = None
        
        await round_repo.update(round_id, updates)
        updated_count += 1
    
    # 公開範囲の変更はグループランキングに影響するため統計キャッシュを更新
    if updated_count > 0:
        await round_repo.refresh_stats_cache(user_id)
    
    return {
        "updated_count": updated_count,
        "skipped_count": skipped_count,
        "total_requested": len(round_ids)
    }


@router.post("/{round_id}/cleanup-holes", status_code=200)
async def cleanup_duplicate_holes(
    round_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """重複したホールデータをクリーンアップ（最初の1つだけ残す）"""
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)
    
    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドをクリーンアップする権限がありません")
    
    hole_repo = RoundHoleRepository(db)
    
    # 全ホールを取得
    all_holes = await hole_repo.list_by_round(round_id)
    print(f'[cleanup_duplicate_holes] Found {len(all_holes)} total holes for round {round_id}')
    
    # hole_number でグループ化
    from collections import defaultdict
    holes_by_number = defaultdict(list)
    for hole in all_holes:
        holes_by_number[hole.hole_number].append(hole)
    
    # 重複を削除（最初の1つだけ残す）
    deleted_count = 0
    kept_count = 0
    for hole_number, holes in holes_by_number.items():
        if len(holes) > 1:
            print(f'[cleanup_duplicate_holes] Hole {hole_number} has {len(holes)} duplicates')
            # 最初の1つ以外を削除
            for hole in holes[1:]:
                if hole.id:
                    await hole_repo.delete(hole.id)
                    deleted_count += 1
            kept_count += 1
        else:
            kept_count += 1
    
    return {
        "message": f"Cleanup completed: kept {kept_count} unique holes, deleted {deleted_count} duplicates",
        "kept": kept_count,
        "deleted": deleted_count
    }


# ホール別スコア
@router.get("/{round_id}/holes", response_model=List[RoundHole])
async def list_round_holes(
    round_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[RoundHole]:
    """ラウンドのホール別スコアを取得"""
    # ラウンドへのアクセス権を確認
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)
    
    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")
    
    if not await check_round_read_access(db, round_obj, user_id):
        raise ForbiddenException("このラウンドにアクセスする権限がありません")
    
    hole_repo = RoundHoleRepository(db)
    holes = await hole_repo.list_by_round(round_id)
    return holes


@router.post("/{round_id}/holes", response_model=RoundHole, status_code=201)
async def create_round_hole(
    round_id: str,
    hole_data: RoundHoleCreate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> RoundHole:
    """ホール別スコアを作成"""
    # ラウンドの所有権を確認
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)
    
    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドを編集する権限がありません")
    
    hole_repo = RoundHoleRepository(db)
    hole = RoundHole(round_id=round_id, **hole_data.model_dump())
    created_hole = await hole_repo.create(hole)
    
    return created_hole


@router.patch("/{round_id}/holes", response_model=List[RoundHole])
async def update_round_holes(
    round_id: str,
    hole_updates: List[RoundHoleUpdate],
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[RoundHole]:
    """ホールの設定（par/yardageなど）をまとめて更新"""
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)

    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")

    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドを編集する権限がありません")

    hole_repo = RoundHoleRepository(db)

    if not hole_updates:
        return await hole_repo.list_by_round(round_id)

    existing_holes = await hole_repo.batch_repo.get_round_holes(round_id)
    if not existing_holes:
        raise NotFoundException("ホールデータが存在しません")

    hole_map = {hole.hole_number: hole for hole in existing_holes}
    updated_numbers = set()

    for update in hole_updates:
        hole = hole_map.get(update.hole_number)
        if not hole:
            continue

        if update.par is not None and hole.par != update.par:
            hole.par = update.par
            updated_numbers.add(hole.hole_number)

        if update.yardage is not None and hole.yardage != update.yardage:
            hole.yardage = update.yardage
            updated_numbers.add(hole.hole_number)

    if not updated_numbers:
        return sorted(hole_map.values(), key=lambda h: h.hole_number)

    updated_holes = sorted(hole_map.values(), key=lambda h: h.hole_number)
    await hole_repo.batch_repo.save_round_holes(round_id, updated_holes)

    course_par = sum(hole.par for hole in updated_holes)
    holes_played = len(updated_holes)
    await round_repo.update(round_id, {
        "course_par": course_par,
        "holes_played": holes_played,
    })

    return updated_holes


# ショット記録
@router.get("/{round_id}/shots", response_model=List[Shot])
async def list_shots(
    round_id: str,
    hole_number: Optional[int] = Query(None, ge=1, le=18),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[Shot]:
    """ラウンドのショット記録を取得"""
    # ラウンドへのアクセス権を確認
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)
    
    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")
    
    if not await check_round_read_access(db, round_obj, user_id):
        raise ForbiddenException("このラウンドにアクセスする権限がありません")
    
    shot_repo = ShotRepository(db)
    try:
        all_shots = await shot_repo.round_shots_repo.get_round_shots(round_id)
    except Exception as e:
        print(f"Error getting shots for round {round_id}: {e}")
        # Fallback to old method if round_shots doesn't exist
        all_shots = await shot_repo.list_by_round(round_id)
    if hole_number:
        # Filter by hole_number if specified
        filtered_shots = [shot for shot in all_shots if shot.hole_number == hole_number]
        return filtered_shots
    else:
        return all_shots


@router.post("/{round_id}/shots", response_model=Shot, status_code=201)
async def create_shot(
    round_id: str,
    shot_data: ShotCreate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> Shot:
    """ショット記録を作成し、SG値を自動計算"""
    # ラウンドの所有権を確認
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)

    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")

    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドを編集する権限がありません")

    shot_repo = ShotRepository(db)

    # このホールの前のショットを取得 (バッチ対応版を使用)
    hole_shots = await shot_repo.round_shots_repo.get_hole_shots(round_id, shot_data.hole_number)
    prev_shot = None
    # shot_numberでソートされていることを前提に、追加するショットの直前のショットを探す
    for s in reversed(hole_shots):
        if s.shot_number < shot_data.shot_number:
            prev_shot = s
            break

    # SG計算のためのパラメータ
    current_distance = shot_data.distance_remaining
    current_lie = normalize_lie(shot_data.lie)

    # 次のショットの距離とライを推定（実際のショットデータから）
    # ホールアウトした場合
    next_distance = 0.0 if shot_data.holed else shot_data.distance_remaining
    next_lie = 'green' if shot_data.holed else current_lie

    # SG値を計算
    sg_values = calculate_shot_sg(
        hole_number=shot_data.hole_number,
        stroke_number=shot_data.shot_number,
        current_distance=current_distance if prev_shot else current_distance,
        current_lie=normalize_lie(prev_shot.lie) if prev_shot else current_lie,
        next_distance=next_distance,
        next_lie=next_lie,
        holed=shot_data.holed,
        penalty=shot_data.penalty
    )

    # ショットオブジェクトを作成
    shot_dict = shot_data.model_dump()
    shot_dict['sg_value'] = sg_values['sg_total']
    shot_dict['round_id'] = round_id

    shot = Shot(**shot_dict)
    success = await shot_repo.round_shots_repo.add_shot(round_id, shot)

    if not success:
        raise Exception("ショットの追加に失敗しました")

    # 最新のショットリストを取得して返す
    all_shots = await shot_repo.round_shots_repo.get_round_shots(round_id)
    # 追加されたショットを特定して返す（shot_numberとhole_numberで）
    for s in all_shots:
        if s.hole_number == shot.hole_number and s.shot_number == shot.shot_number:
            return s
    raise Exception("追加されたショットが見つかりません")


@router.patch("/{round_id}/shots/{shot_id}", response_model=Shot)
async def update_shot(
    round_id: str,
    shot_id: str,
    shot_data: ShotCreate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> Shot:
    """ショット記録を更新し、SG値を再計算"""
    # ラウンドの所有権を確認
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)

    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")

    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドを編集する権限がありません")

    shot_repo = ShotRepository(db)

    # 既存のショットをバッチデータから確認
    all_shots_for_round = await shot_repo.round_shots_repo.get_round_shots(round_id)
    existing_shot = None
    for s in all_shots_for_round:
        # shot_idはShotモデルのidフィールドに相当
        if s.hole_number == shot_data.hole_number and s.shot_number == shot_data.shot_number:
            existing_shot = s
            break

    if not existing_shot:
        raise NotFoundException("ショットが見つかりません")

    # このホールの前のショットを取得 (バッチ対応版を使用)
    hole_shots = [s for s in all_shots_for_round if s.hole_number == shot_data.hole_number]
    prev_shot = None
    for s in reversed(hole_shots):
        if s.shot_number < shot_data.shot_number:
            prev_shot = s
            break

    # SG計算のためのパラメータ
    current_distance = shot_data.distance_remaining
    current_lie = normalize_lie(shot_data.lie)

    # 次のショットの距離とライを推定
    next_distance = 0.0 if shot_data.holed else shot_data.distance_remaining
    next_lie = 'green' if shot_data.holed else current_lie

    # SG値を計算
    sg_values = calculate_shot_sg(
        hole_number=shot_data.hole_number,
        stroke_number=shot_data.shot_number,
        current_distance=current_distance if prev_shot else current_distance,
        current_lie=normalize_lie(prev_shot.lie) if prev_shot else current_lie,
        next_distance=next_distance,
        next_lie=next_lie,
        holed=shot_data.holed,
        penalty=shot_data.penalty
    )

    # ショットオブジェクトを更新
    shot_dict = shot_data.model_dump()
    shot_dict['sg_value'] = sg_values['sg_total']
    shot_dict['round_id'] = round_id
    shot_dict['id'] = shot_id

    updated_shot = Shot(**shot_dict)
    success = await shot_repo.round_shots_repo.update_shot(round_id, updated_shot)

    if not success:
        raise Exception("ショットの更新に失敗しました")

    return updated_shot


@router.delete("/{round_id}/shots/{shot_id}", status_code=204)
async def delete_shot(
    round_id: str,
    shot_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """ショット記録を削除"""
    # ラウンドの所有権を確認
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)

    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")

    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドを編集する権限がありません")

    shot_repo = ShotRepository(db)

    # 既存のショットをバッチデータから確認
    all_shots_for_round = await shot_repo.round_shots_repo.get_round_shots(round_id)
    existing_shot = None
    for s in all_shots_for_round:
        # shot_idはShotモデルのidフィールドに相当
        if s.id == shot_id:
            existing_shot = s
            break

    if not existing_shot:
        raise NotFoundException("ショットが見つかりません")

    if existing_shot.round_id != round_id:
        raise ForbiddenException("このショットは指定されたラウンドに属していません")

    # ショットを削除
    success = await shot_repo.round_shots_repo.delete_shot(round_id, existing_shot.hole_number, existing_shot.shot_number)

    if not success:
        raise Exception("ショットの削除に失敗しました")


@router.post("/shots/batch", response_model=dict)
async def get_shots_for_rounds(
    round_ids: List[str],
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """
    複数ラウンドのショットを一括取得（統計画面のN+1問題解消用）
    Firestore get_all を利用して1回のRPCで取得（パフォーマンス最適化）
    
    Args:
        round_ids: 取得対象のラウンドIDリスト
        
    Returns:
        {round_id: [shots...], ...} 形式の辞書
    """
    round_repo = RoundRepository(db)
    shot_repo = ShotRepository(db)
    
    # ユーザーのラウンドか確認（セキュリティ）
    user_rounds = await round_repo.list_by_user(user_id=user_id, limit=None)
    user_round_ids = {r.id for r in user_rounds}
    
    # 許可されたラウンドIDのみフィルタ
    valid_round_ids = [rid for rid in round_ids if rid in user_round_ids]
    
    # get_all で1回のRPCで一括取得（従来のasyncio.gather+個別getより圧倒的に高速）
    shots_by_round_map = await shot_repo.round_shots_repo.get_round_shots_batch(valid_round_ids)
    
    # Decimal を float に変換してレスポンス構築
    shots_by_round = {}
    for round_id, shots in shots_by_round_map.items():
        converted = []
        for shot in shots:
            shot_dict = shot.model_dump()
            if isinstance(shot_dict.get('distance_remaining'), Decimal):
                shot_dict['distance_remaining'] = float(shot_dict['distance_remaining'])
            if isinstance(shot_dict.get('sg_value'), Decimal):
                shot_dict['sg_value'] = float(shot_dict['sg_value'])
            converted.append(shot_dict)
        shots_by_round[round_id] = converted
    
    return shots_by_round


@router.post("/{round_id}/shots/batch", status_code=201)
async def create_shots_batch(
round_id: str,
request_body: dict,
user_id: str = Depends(get_current_user_id),
db: FirestoreClient = Depends(get_firestore_client),
):
    """複数のショットを一括作成（バッチ処理）"""
    # ラウンドの所有権を確認
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)

    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")

    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドを編集する権限がありません")

    shot_repo = ShotRepository(db)
    
    mode = request_body.get('mode', 'merge')
    existing_shots_map = {}

    if mode != 'replace':
        # 既存のショットを取得
        existing_shots = await shot_repo.round_shots_repo.get_round_shots(round_id)
        
        print(f'[DEBUG] Batch save: round_id={round_id}, mode={mode}')
        print(f'[DEBUG] Existing shots count: {len(existing_shots)}')
        
        # 既存のショットをhole_number, shot_numberでインデックス化
        existing_shots_map = {
            (shot.hole_number, shot.shot_number): shot
            for shot in existing_shots
        }
    else:
        print(f'[DEBUG] Batch save: round_id={round_id}, mode=replace')
    
    shots_data = request_body.get('shots', [])
    print(f'[DEBUG] Incoming shots count: {len(shots_data)}')

    for shot_data in shots_data:
        shot_dict = shot_data if isinstance(shot_data, dict) else shot_data.model_dump()
        shot_dict['round_id'] = round_id

        # Decimalフィールドの変換（バッチAPI用）
        if 'distance_remaining' in shot_dict and shot_dict['distance_remaining'] is not None:
            if isinstance(shot_dict['distance_remaining'], (int, float, str)):
                shot_dict['distance_remaining'] = Decimal(str(shot_dict['distance_remaining']))
        if 'sg_value' in shot_dict and shot_dict['sg_value'] is not None:
            if isinstance(shot_dict['sg_value'], (int, float, str)):
                shot_dict['sg_value'] = Decimal(str(shot_dict['sg_value']))

        new_shot = Shot(**shot_dict)
        
        # 既存のショットを上書き（hole_number, shot_numberが同じ場合）
        key = (new_shot.hole_number, new_shot.shot_number)
        action = "update" if key in existing_shots_map else "insert"
        print(f'[DEBUG] Shot {new_shot.hole_number}-{new_shot.shot_number}: {action} (club={new_shot.club}, dist={new_shot.distance_remaining})')
        existing_shots_map[key] = new_shot

    # 統合されたショットリストを作成
    all_shots = list(existing_shots_map.values())
    
    # ソート
    all_shots.sort(key=lambda s: (s.hole_number, s.shot_number))
    
    print(f'[DEBUG] Total shots after merge: {len(all_shots)}')

    success = await shot_repo.round_shots_repo.save_round_shots(round_id, all_shots)

    if not success:
        raise Exception("複数のショットの保存に失敗しました")
    
    print(f'[DEBUG] Save successful')

    # 保存後、DBから再取得してIDを含めたショットを返す
    saved_shots = await shot_repo.round_shots_repo.get_round_shots(round_id)
    
    print(f'[DEBUG] Saved shots count after DB read: {len(saved_shots)}')

    # Convert Decimal back to float for JSON response
    response_shots = []
    for shot in saved_shots:
        shot_dict = shot.model_dump()
        # Convert Decimal to float for JSON serialization
        if isinstance(shot_dict.get('distance_remaining'), Decimal):
            shot_dict['distance_remaining'] = float(shot_dict['distance_remaining'])
        if isinstance(shot_dict.get('sg_value'), Decimal):
            shot_dict['sg_value'] = float(shot_dict['sg_value'])
        response_shots.append(shot_dict)

    # ラウンドが完了ステータスの場合、自動的に統計を再計算
    if round_obj.status == "completed":
        try:
            print(f'[DEBUG] Auto-recalculating stats for completed round {round_id}')
            await recalculate_round_stats(db, round_id, user_id)
            print(f'[DEBUG] Stats recalculation completed')
        except Exception as e:
            print(f'[WARNING] Failed to auto-recalculate stats: {e}')
            # エラーが発生しても保存は成功しているので続行

    return {"created": len(shots_data), "shots": response_shots}


@router.get("/sg-reference-data")
async def get_sg_reference_data():
    """SG参照データをJSON形式で返す（フロントエンドでのローカルSG計算用）"""
    from app.services.strokes_gained import load_sg_reference_data
    
    sg_data = load_sg_reference_data()
    # Convert to format: {lie: [[distance, expected_strokes], ...]}
    return sg_data


# 統計
@router.get("/stats/summary")
async def get_user_stats(
    limit: Optional[int] = Query(None, ge=1, le=10000),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> dict:
    """ユーザーの統計サマリーを取得"""
    round_repo = RoundRepository(db)
    stats = await round_repo.get_user_stats(user_id=user_id, limit=limit)
    return stats


# SGベンチマーク（PGA参照とユーザー過去平均）
@router.get("/stats/sg-benchmark")
async def get_sg_benchmark(
    lie: str = Query(..., description="現在のライ (Tee/Fairway/Rough/Sand/Recovery/Green)"),
    distance: float = Query(..., ge=0, le=800, description="現在の残り距離 (yards)"),
    recent_rounds: int = Query(20, ge=1, le=50, description="集計対象の最近のラウンド数"),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """指定のライ・距離に対して、PGA参照の期待打数とユーザーの過去SG平均を返す。

    - PGA参照: sg_reference_data.json を用いた期待打数
    - ユーザー過去平均: 直近のラウンドから、同一ライかつ距離が近いショットの SG 平均
    """
    # 参照（PGA）期待打数
    norm_lie = normalize_lie(lie)
    pga_expected = float(get_expected_strokes(distance, norm_lie))

    # ユーザー過去ショットの平均SGを計算
    round_repo = RoundRepository(db)
    shot_repo = ShotRepository(db)
    
    # 完了したラウンドのみを対象にする
    rounds = await round_repo.list_by_user(user_id=user_id, limit=recent_rounds, status="completed")
    
    # 対象のライのショットを事前に全て取得
    all_relevant_shots = []
    for r in rounds:
        shots = await shot_repo.round_shots_repo.get_round_shots(r.id)
        for s in shots:
            if s.distance_remaining is None:
                continue
            if normalize_lie(s.lie) != norm_lie:
                continue
            all_relevant_shots.append(s)

    # アダプティブウィンドウ: グリーンはft、その他はyards
    # 初期値は狭く(±20y/10ft)、データが少なければ広げる
    if norm_lie == "green":
        windows = [10, 20, 40]
    else:
        windows = [20, 50, 100]
        
    my_avg_sg = None
    final_cnt = 0
    final_win = windows[0]

    for win in windows:
        dmin = max(0, distance - win)
        dmax = distance + win
        
        subset = [s for s in all_relevant_shots if dmin <= float(s.distance_remaining) <= dmax]
        if len(subset) >= 5 or (win == windows[-1] and len(subset) > 0):
            my_avg_sg = sum(float(s.sg_value) for s in subset) / len(subset)
            final_cnt = len(subset)
            final_win = win
            break

    return {
        "lie": norm_lie,
        "distance": distance,
        "distance_window": {"min": max(0, distance - final_win), "max": distance + final_win},
        "pga_expected_strokes": pga_expected,
        "my_avg_sg": my_avg_sg,
        "my_samples": final_cnt,
    }


@router.get("/stats/personal-shots")
async def get_personal_shots_history(
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """ユーザーのPersonal SG基準カーブを返す（キャッシュ済み）"""
    doc_ref = db.collection(collection_name("users")).document(user_id).collection("system").document("personal_sg")
    doc = doc_ref.get()
    
    if doc.exists:
        data = doc.to_dict()
        return {"curve": data.get("curve", [])}
    else:
        # まだキャッシュがない場合は空を返すか、オンザフライで計算しても良い
        # ここでは初回アクセスのためにオンザフライ計算をトリガーしつつ空を返す手もあるが
        # シンプルに計算してしまう
        from ..services.personal_sg_service import PersonalSGService
        svc = PersonalSGService(db)
        await svc.recalculate_personal_curve(user_id)
        
        # 再取得
        doc = doc_ref.get()
        if doc.exists:
            return {"curve": doc.to_dict().get("curve", [])}
            
        return {"curve": []}


@router.get("/stats/pga-leaders")
async def get_pga_sg_leaders(
    season: str = Query("2024", description="シーズン (例: 2024)"),
    limit: int = Query(10, ge=1, le=20, description="件数"),
):
    """PGA SGリーダーのトップNを返す（静的データ）。
    本番では外部API/スクレイピングに置き換え可能。
    """
    data_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
        "data",
        "pga_sg_leaders.json",
    )
    with open(data_path, "r", encoding="utf-8") as f:
        all_data = json.load(f)
    items = all_data.get(season, all_data.get("default", []))
    # 正規化したキー名に整形
    leaders = [
        {
            "player": it["player"],
            "rank": it.get("rank"),
            "sg_off_tee": it.get("sg_off_tee", 0.0),
            "sg_approach": it.get("sg_approach", 0.0),
            "sg_around_green": it.get("sg_around_green", 0.0),
            "sg_putting": it.get("sg_putting", 0.0),
            "sg_total": it.get("sg_total", 0.0),
        }
        for it in items[:limit]
    ]
    return {"season": season, "leaders": leaders}


def _round1(x: float) -> float:
    return float(Decimal(str(x)).quantize(Decimal('0.1'), rounding=ROUND_HALF_UP))


class HandicapFieldUpdate(BaseModel):
    """ハンディキャップ計算に必要なフィールドだけを部分更新する"""
    course_rating: Optional[float] = Field(None, description="コースレート")
    slope_rating: Optional[int] = Field(None, ge=55, le=155, description="スロープレート")
    adjusted_gross_score: Optional[int] = Field(None, ge=1, description="調整後グロススコア")
    course_par: Optional[int] = Field(None, ge=60, le=90, description="コースパー")


@router.get("/stats/handicap")
async def get_handicap_index(
    recent_rounds: int = Query(50, ge=1, le=1000),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """Compute WHS Handicap Index (R&A/USGA) basics:
    - Score Differential = ((Adjusted Gross Score - Course Rating) * 113) / Slope Rating (+ PCC if available).
    - Use lowest N of last up to 20 differentials (N depends on count).
    - Handicap Index = average of used differentials, rounded to 0.1.
    Notes: PCC/Cap/ESR not fully implemented; PCC assumed 0.
    """
    round_repo = RoundRepository(db)
    rounds = await round_repo.list_by_user(user_id=user_id, limit=recent_rounds)
    # Include rounds eligible for stats and with necessary data (allow fallback to total score & course json)
    eligible_rounds = []
    missing_rounds = []

    for r in rounds:
        # Skip drafts, rounds not included in stats, or rounds with fewer than 18 holes
        if r.status == 'draft' or not (r.include_in_stats and r.holes_played == 18):
            continue

        cr, sr, par = resolve_course_handicap_data(r)
        adjusted_score = r.adjusted_gross_score or r.total_strokes
        missing_fields = []
        if cr is None:
            missing_fields.append("course_rating")
        if sr is None:
            missing_fields.append("slope_rating")
        if adjusted_score is None or adjusted_score <= 0:
            missing_fields.append("adjusted_gross_score")

        if missing_fields:
            missing_rounds.append({
                'round_id': r.id,
                'played_at': r.played_at.isoformat() if r.played_at else None,
                'course_name': r.course_name,
                'missing_fields': missing_fields,
            })
            continue

        eligible_rounds.append((r, cr, sr, adjusted_score))

    # Sort by played_at desc and take last 20
    eligible_rounds.sort(key=lambda tup: tup[0].played_at, reverse=True)
    candidate_rounds = eligible_rounds[:20]

    diffs = []
    for r, cr, sr, adj in candidate_rounds:
        adj_int = int(adj)
        cr_f = float(cr)
        sr_i = int(sr)
        pcc = 0.0  # placeholder
        diff = ((adj_int - cr_f) * 113.0) / float(sr_i) + pcc
        diff_r = _round1(diff)
        diffs.append({
            'round_id': r.id,
            'played_at': r.played_at.isoformat(),
            'course_name': r.course_name,
            'adjusted_gross_score': adj_int,
            'course_rating': cr_f,
            'slope_rating': sr_i,
            'pcc': pcc,
            'differential': diff_r,
            'adjusted_from_total': r.adjusted_gross_score is None,
        })

    count = len(diffs)
    # WHS selection counts
    def lowest_n(c: int) -> int:
        table = {
            3:1, 4:1, 5:1,
            6:2, 7:2, 8:2,
            9:3, 10:3, 11:3,
            12:4, 13:4, 14:4,
            15:5, 16:5,
            17:6,
            18:7,
            19:8,
        }
        if c >= 20:
            return 8
        return table.get(c, 0)

    nuse = lowest_n(count)
    used = []
    hcp_index = None
    if nuse > 0:
        # select lowest n differentials among the considered set
        sorted_by_diff = sorted(diffs, key=lambda d: d['differential'])
        used = sorted_by_diff[:nuse]
        avg = sum(d['differential'] for d in used) / nuse
        hcp_index = _round1(avg)

    # mark used
    used_ids = set(d['round_id'] for d in used)
    for d in diffs:
        d['used'] = d['round_id'] in used_ids

    return {
        'handicap_index': hcp_index,
        'handicap_index_display': (
            f"+{abs(hcp_index):.1f}" if hcp_index < 0 else f"{hcp_index:.1f}"
        ) if hcp_index is not None else None,
        'rounds_eligible': count,
        'rounds_used': len(used),
        'differentials': diffs,
        'missing_rounds': missing_rounds,
        'rules': 'WHS (R&A/USGA): lowest differentials of last 20; PCC not applied here.'
    }


@router.get("/stats/handicap/{target_user_id}")
async def get_user_handicap_index(
    target_user_id: str,
    group_id: Optional[str] = Query(None),
    recent_rounds: int = Query(50, ge=1, le=1000),
    current_user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """特定ユーザーのハンディキャップを取得
    
    グループからのアクセスの場合、グループで公開されているラウンドのみを使用。
    自分自身のデータの場合は全てのラウンドを表示。
    """
    round_repo = RoundRepository(db)
    user_repo = UserRepository(db)
    
    # ユーザー情報を取得
    target_user = await user_repo.get(target_user_id)
    if not target_user:
        raise HTTPException(status_code=404, detail="ユーザーが見つかりません")
    
    # ラウンドを取得
    rounds = await round_repo.list_by_user(user_id=target_user_id, limit=recent_rounds)
    
    # フィルタリング: グループからのアクセスで他人の場合は公開ラウンドのみ
    is_own_data = current_user_id == target_user_id
    
    filtered_rounds = []
    for r in rounds:
        # Skip drafts
        if r.status == 'draft':
            continue
        # 基本条件
        if not r.include_in_stats:
            continue
        if r.holes_played != 18:
            continue
        cr, sr, par = resolve_course_handicap_data(r)
        adjusted_score = r.adjusted_gross_score or r.total_strokes
        if not sr or sr <= 0:
            continue
        if cr is None:
            continue
        if not adjusted_score:
            continue
        
        # グループからのアクセスで他人のデータの場合は公開設定を確認
        if group_id and not is_own_data:
            # ラウンドがグループに公開されているか確認
            visibility = getattr(r, 'visibility', 'public')
            group_ids = getattr(r, 'visible_group_ids', None) or []
            
            if visibility == 'private':
                continue
            if visibility == 'group' and group_id not in group_ids:
                continue
        
        filtered_rounds.append(r)
    
    # Sort by played_at desc and take last 20
    filtered_rounds.sort(key=lambda r: r.played_at, reverse=True)
    candidate_rounds = filtered_rounds[:20]

    diffs = []
    for r in candidate_rounds:
        cr, sr, _ = resolve_course_handicap_data(r)
        adj = int(r.adjusted_gross_score or r.total_strokes)
        cr = float(cr)
        sr = int(sr)
        pcc = 0.0  # placeholder
        diff = ((adj - cr) * 113.0) / float(sr) + pcc
        diff_r = _round1(diff)
        diffs.append({
            'round_id': r.id,
            'played_at': r.played_at.isoformat(),
            'course_name': r.course_name,
            'adjusted_gross_score': adj,
            'course_rating': cr,
            'slope_rating': sr,
            'pcc': pcc,
            'differential': diff_r,
            'adjusted_from_total': r.adjusted_gross_score is None,
        })

    count = len(diffs)
    
    def lowest_n(c: int) -> int:
        table = {
            3:1, 4:1, 5:1,
            6:2, 7:2, 8:2,
            9:3, 10:3, 11:3,
            12:4, 13:4, 14:4,
            15:5, 16:5,
            17:6,
            18:7,
            19:8,
        }
        if c >= 20:
            return 8
        return table.get(c, 0)

    nuse = lowest_n(count)
    used = []
    hcp_index = None
    if nuse > 0:
        sorted_by_diff = sorted(diffs, key=lambda d: d['differential'])
        used = sorted_by_diff[:nuse]
        avg = sum(d['differential'] for d in used) / nuse
        hcp_index = _round1(avg)

    # mark used
    used_ids = set(d['round_id'] for d in used)
    for d in diffs:
        d['used'] = d['round_id'] in used_ids

    return {
        'user_id': target_user_id,
        'display_name': target_user.display_name,
        'handicap_index': hcp_index,
        'handicap_index_display': (
            f"+{abs(hcp_index):.1f}" if hcp_index < 0 else f"{hcp_index:.1f}"
        ) if hcp_index is not None else None,
        'rounds_eligible': count,
        'rounds_used': len(used),
        'differentials': diffs,
        'rules': 'WHS (R&A/USGA): lowest differentials of last 20; PCC not applied here.'
    }


@router.patch("/handicap/{round_id}")
async def update_handicap_fields(
    round_id: str,
    payload: HandicapFieldUpdate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """ハンディキャップ計算に必要なフィールド（CR/SR/調整後グロス/Par）を部分更新する"""
    round_repo = RoundRepository(db)
    round_obj = await round_repo.get(round_id)
    if not round_obj:
        raise HTTPException(status_code=404, detail="ラウンドが見つかりません")
    if round_obj.user_id != user_id:
        raise HTTPException(status_code=403, detail="このラウンドを編集する権限がありません")

    patch = {}
    if payload.course_rating is not None:
        patch['course_rating'] = float(payload.course_rating)
    if payload.slope_rating is not None:
        patch['slope_rating'] = int(payload.slope_rating)
    if payload.adjusted_gross_score is not None:
        patch['adjusted_gross_score'] = int(payload.adjusted_gross_score)
    if payload.course_par is not None:
        patch['course_par'] = int(payload.course_par)

    if not patch:
        return round_obj

    patch['updated_at'] = gcfire.SERVER_TIMESTAMP
    updated = await round_repo.update(round_id, patch)
    return updated


# ===== Alias endpoints to avoid conflict with /{round_id} =====
@router.get("/analytics/summary")
async def analytics_summary(
    limit: int = Query(10, ge=1, le=1000),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    round_repo = RoundRepository(db)
    return await round_repo.get_user_stats(user_id=user_id, limit=limit)


@router.get("/analytics/sg-benchmark")
async def analytics_sg_benchmark(
    lie: str = Query(...),
    distance: float = Query(..., ge=0, le=800),
    recent_rounds: int = Query(20, ge=1, le=1000),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    norm_lie = normalize_lie(lie)
    pga_expected = float(get_expected_strokes(distance, norm_lie))
    round_repo = RoundRepository(db)
    shot_repo = ShotRepository(db)
    rounds = await round_repo.list_by_user(user_id=user_id, limit=recent_rounds)
    rounds = [r for r in rounds if r.include_in_stats]
    tol = max(5.0, min(30.0, distance * 0.1))
    dmin, dmax = max(0.0, distance - tol), distance + tol
    sg_sum = 0.0
    cnt = 0
    for r in rounds:
        shots = await shot_repo.round_shots_repo.get_round_shots(r.id)
        for s in shots:
            if s.distance_remaining is None:
                continue
            if normalize_lie(s.lie) != norm_lie:
                continue
            d = float(s.distance_remaining)
            if dmin <= d <= dmax:
                sg_sum += float(s.sg_value)
                cnt += 1
    my_avg_sg = (sg_sum / cnt) if cnt > 0 else None
    return {
        "lie": norm_lie,
        "distance": distance,
        "distance_window": {"min": dmin, "max": dmax},
        "pga_expected_strokes": pga_expected,
        "my_avg_sg": my_avg_sg,
        "my_samples": cnt,
    }


@router.get("/analytics/pga-leaders")
async def analytics_pga_leaders(
    season: str = Query("2024"),
    limit: int = Query(10, ge=1, le=20),
):
    data_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
        "data",
        "pga_sg_leaders.json",
    )
    with open(data_path, "r", encoding="utf-8") as f:
        all_data = json.load(f)
    items = all_data.get(season, all_data.get("default", []))
    leaders = [
        {
            "player": it["player"],
            "rank": it.get("rank"),
            "sg_off_tee": it.get("sg_off_tee", 0.0),
            "sg_approach": it.get("sg_approach", 0.0),
            "sg_around_green": it.get("sg_around_green", 0.0),
            "sg_putting": it.get("sg_putting", 0.0),
            "sg_total": it.get("sg_total", 0.0),
        }
        for it in items[:limit]
    ]
    return {"season": season, "leaders": leaders}


@router.get("/analytics/handicap")
async def analytics_handicap(
    recent_rounds: int = Query(50, ge=1, le=1000),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    round_repo = RoundRepository(db)
    rounds = await round_repo.list_by_user(user_id=user_id, limit=recent_rounds)
    rounds = [
        r for r in rounds
        if r.status != 'draft' and r.include_in_stats and r.holes_played == 18 and r.slope_rating and r.course_rating and r.adjusted_gross_score
    ]
    rounds.sort(key=lambda r: r.played_at, reverse=True)
    candidate_rounds = rounds[:20]
    diffs = []
    for r in candidate_rounds:
        adj = int(r.adjusted_gross_score)
        cr = float(r.course_rating)
        sr = int(r.slope_rating)
        pcc = 0.0
        diff = ((adj - cr) * 113.0) / float(sr) + pcc
        diffs.append({
            'round_id': r.id,
            'played_at': r.played_at.isoformat(),
            'adjusted_gross_score': adj,
            'course_rating': cr,
            'slope_rating': sr,
            'pcc': pcc,
            'differential': _round1(diff),
        })
    count = len(diffs)
    def lowest_n(c: int) -> int:
        table = {3:1,4:1,5:1,6:2,7:2,8:2,9:3,10:3,11:3,12:4,13:4,14:4,15:5,16:5,17:6,18:7,19:8}
        return 8 if c >= 20 else table.get(c, 0)
    nuse = lowest_n(count)
    used = []
    hcp_index = None
    if nuse > 0:
        used = sorted(diffs, key=lambda d: d['differential'])[:nuse]
        avg = sum(d['differential'] for d in used) / nuse
        hcp_index = _round1(avg)
    used_ids = set(d['round_id'] for d in used)
    for d in diffs:
        d['used'] = d['round_id'] in used_ids
    return {
        'handicap_index': hcp_index,
        'handicap_index_display': (
            f"+{abs(hcp_index):.1f}" if hcp_index < 0 else f"{hcp_index:.1f}"
        ) if hcp_index is not None else None,
        'rounds_eligible': count,
        'rounds_used': len(used),
        'differentials': diffs,
        'rules': 'WHS (R&A/USGA): lowest differentials of last 20; PCC not applied here.'
    }


class HandicapUpdateRequest(BaseModel):
    """ハンディキャップ計算に必要な情報の更新"""
    course_rating: Optional[float] = Field(None, description="コースレーティング")
    slope_rating: Optional[int] = Field(None, description="スロープレーティング", ge=55, le=155)
    adjusted_gross_score: Optional[int] = Field(None, description="調整後グロススコア")


@router.patch("/handicap/{round_id}")
async def update_round_handicap_info(
    round_id: str,
    body: HandicapUpdateRequest,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """
    ラウンドのハンディキャップ計算に必要な情報を更新
    
    - CR (Course Rating): コースレーティング
    - SR (Slope Rating): スロープレーティング
    - AGS (Adjusted Gross Score): 調整後グロススコア
    """
    round_repo = RoundRepository(db)
    
    # ラウンドの存在確認と権限チェック
    round_obj = await round_repo.get(round_id)
    if not round_obj:
        raise NotFoundException("ラウンドが見つかりません")
    
    if round_obj.user_id != user_id:
        raise ForbiddenException("このラウンドを編集する権限がありません")
    
    # 更新データの準備
    update_data = {}
    if body.course_rating is not None:
        update_data['course_rating'] = Decimal(str(body.course_rating))
    if body.slope_rating is not None:
        update_data['slope_rating'] = body.slope_rating
    if body.adjusted_gross_score is not None:
        update_data['adjusted_gross_score'] = body.adjusted_gross_score
    
    if not update_data:
        raise HTTPException(status_code=400, detail="更新する値がありません")
    
    # ラウンドを更新
    await round_repo.update(round_id, update_data)
    
    # 更新後のラウンドを取得
    updated_round = await round_repo.get(round_id)
    
    return {
        "message": "ハンディキャップ情報を更新しました",
        "round_id": round_id,
        "course_rating": float(updated_round.course_rating) if updated_round.course_rating else None,
        "slope_rating": updated_round.slope_rating,
        "adjusted_gross_score": updated_round.adjusted_gross_score,
    }
