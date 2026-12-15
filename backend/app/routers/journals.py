"""
日誌管理のAPIエンドポイント
"""
from typing import List, Optional
from datetime import date

from fastapi.concurrency import run_in_threadpool
from fastapi import APIRouter, Depends, Query
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.core.auth import get_current_user_id
from app.core.exceptions import NotFoundException, ForbiddenException
from app.dependencies import get_firestore_client
from app.models.journals import (
    JournalEntry,
    JournalEntryCreate,
    JournalEntryUpdate,
    JournalVisibility,
)
from app.repositories.journals import JournalEntryRepository
from app.utils.firestore_names import collection_name

router = APIRouter(prefix="/journals", tags=["日誌"])


async def update_user_last_journal_date(db: FirestoreClient, user_id: str, entry_date):
    """Update the last_journal_date field on the user document if this date is newer"""
    try:
        user_ref = db.collection(collection_name("users")).document(user_id)
        user_doc = await run_in_threadpool(user_ref.get)
        
        # Convert entry_date to string for comparison
        new_date_str = entry_date.isoformat() if hasattr(entry_date, 'isoformat') else str(entry_date)
        new_date_str = new_date_str.split('T')[0]  # Keep only date part
        
        if user_doc.exists:
            current_data = user_doc.to_dict()
            current_last = current_data.get('last_journal_date')
            
            # Update only if new date is newer or no existing date
            if not current_last or new_date_str > str(current_last).split('T')[0]:
                user_ref.update({'last_journal_date': new_date_str})
        else:
            # User document doesn't exist, create/set the field
            user_ref.set({'last_journal_date': new_date_str}, merge=True)
    except Exception as e:
        print(f"[update_user_last_journal_date] Error: {e}")


@router.get("", response_model=List[JournalEntry])
async def list_journals(
    user_id: str = Depends(get_current_user_id),
    limit: Optional[int] = Query(31, ge=1, le=1000),
    offset: Optional[int] = Query(0, ge=0),
    visibility: Optional[JournalVisibility] = None,
    start_date: Optional[date] = Query(None, description="開始日"),
    end_date: Optional[date] = Query(None, description="終了日"),
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[JournalEntry]:
    """日誌一覧を取得"""
    journal_repo = JournalEntryRepository(db)
    
    # 日付範囲が指定されている場合
    if start_date and end_date:
        journals = await journal_repo.list_by_date_range(
            user_id=user_id,
            start_date=start_date,
            end_date=end_date,
        )
        # visibility でフィルタリング
        if visibility:
            journals = [j for j in journals if j.visibility == visibility]
        # limit と offset を適用
        if offset:
            journals = journals[offset:]
        if limit:
            journals = journals[:limit]
        return journals
    
    journals = await journal_repo.list_by_user(
        user_id=user_id,
        limit=limit,
        offset=offset,
        visibility=visibility,
    )
    
    # リストの場合、基本的には「自分の」日誌を取得するエンドポイント(list_by_user(user_id=user_id))
    # なので、フィルタリングは不要。
    # しかし、将来的に「他人の日誌一覧」を取得する可能性がある場合や、
    # list_by_date_range が他人のデータを返す可能性がある場合は注意が必要。
    
    # 現状の実装:
    # journal_repo.list_by_user(user_id=user_id, ...) -> user_id は Depends(get_current_user_id) から来ている。
    # なので、常に自分の日誌リストを取得している。
    # したがって、ここではフィルタリング不要。
    
    return journals


@router.post("", response_model=JournalEntry, status_code=201)
async def create_journal(
    journal_data: JournalEntryCreate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> JournalEntry:
    """新規日誌を作成"""
    journal_repo = JournalEntryRepository(db)
    
    # 同じ日付の日誌が既に存在しないか確認
    existing = await journal_repo.get_by_date(user_id, journal_data.entry_date)
    if existing:
        raise ForbiddenException("この日付の日誌は既に存在します")
    
    # 強制的に UNLISTED (限定公開) に設定
    # ユーザー要望: "公開設定は無くしてよくて...夜入力は限定公開"
    journal_data_dict = journal_data.model_dump()
    journal_data_dict['visibility'] = JournalVisibility.UNLISTED
    
    journal = JournalEntry(
        user_id=user_id,
        **journal_data_dict,
    )
    
    created_journal = await journal_repo.create(journal)
    
    # Update user's last_journal_date
    await update_user_last_journal_date(db, user_id, journal_data.entry_date)
    
    return created_journal


@router.get("/{journal_id}", response_model=JournalEntry)
async def get_journal(
    journal_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> JournalEntry:
    """日誌の詳細を取得"""
    journal_repo = JournalEntryRepository(db)
    journal = await journal_repo.get(journal_id)
    
    if not journal:
        raise NotFoundException("日誌が見つかりません")
    
    # アクセス権限チェック
    # 1. 自分の日誌
    # 2. 公開設定されている (PUBLIC/UNLISTED)
    # 3. 管理者である (PRIVATEでも閲覧可とするため、まずは全員許可し、後でデータをフィルタする戦略も考えられるが、
    #    ここではまず「アクセス拒否」の条件を緩和する)
    
    is_owner = journal.user_id == user_id
    
    # 管理者かどうかをチェックする必要がある
    # 現状のアーキテクチャでは `get_current_user_id` しか取っていないので、ユーザー情報を取得する
    from app.repositories.users import UserRepository
    user_repo = UserRepository(db)
    user = await user_repo.get(user_id)
    is_admin = user.is_admin if user else False

    # アクセス制御:
    # オーナー OR 管理者 OR 公開/限定公開
    if not (is_owner or is_admin or journal.visibility != JournalVisibility.PRIVATE):
        raise ForbiddenException("この日誌にアクセスする権限がありません")
    
    # データのフィルタリング (朝の機微情報を隠す)
    # オーナーと管理者は全データ閲覧可能
    if not (is_owner or is_admin):
        journal = filter_journal_fields(journal)
    
    return journal


@router.get("/by-date/{entry_date}", response_model=JournalEntry)
async def get_journal_by_date(
    entry_date: date,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> JournalEntry:
    """特定の日付の日誌を取得"""
    journal_repo = JournalEntryRepository(db)
    journal = await journal_repo.get_by_date(user_id, entry_date)
    
    # get_by_date は基本的に「自分の」日誌を取得する用途（エンドポイント名からは特定できないが、実装上 user_id を渡している）
    # しかし、リポジトリ層の get_by_date は `target_user_id` を引数に取る仕様か確認が必要。
    # journal_repo.get_by_date(user_id, ...) となっているので、これは「自分の」日誌を取得している。
    # したがって、フィルタリングは不要（自分のデータなので）。
    
    if not journal:
        raise NotFoundException("指定された日付の日誌が見つかりません")
    
    return journal


def filter_journal_fields(journal: JournalEntry) -> JournalEntry:
    """
    朝の入力データ（機微情報）を隠蔽する
    """
    # Create a copy so we don't mutate the cached/db object if any
    journal_copy = journal.model_copy()
    
    # Hide filtered fields
    journal_copy.sleep_start = None
    journal_copy.wake_time = None
    journal_copy.resting_heart_rate = None
    journal_copy.body_temperature = None
    journal_copy.morning_weight = None
    journal_copy.morning_fatigue = 0 # 数値型なので0またはNone。定義上intなら0などダミー値を入れるか、OptionalならNone
    # morning_fatigue は int (default 3) なので None にできない場合があるか？
    # JournalEntryモデル定義を確認すると: 
    # morning_fatigue: int = Field(default=3, ...)
    # Optionalではないため、Noneを入れるとバリデーションエラーになる可能性があるが、
    # response_modelのバリデーション時に除外されるか、あるいは -1 などを入れるべきか。
    # モデル定義上 `morning_fatigue` は必須。しかしPydanticのresponse_modelでは、exclude_none=Trueしてなければそのまま出る。
    # ここでは「隠す」ために、当たり障りのない値 (3=普通) に戻すか、
    # あるいはモデルを変更してOptionalにするのが正しい。
    # 今回はモデル変更は影響範囲が大きいので、一旦「3（普通）」にするか、敢えて表示しないようにクライアント側で無視するか。
    # しかし要件は「朝入力は非公開」なので、知られないようにしたい。
    # クライアントで詳細表示に使われるだけなら、ひとまず 0 とかにしてUI側で「非表示」扱いにする手もあるが、
    # intの制約(ge=1, le=5)があるため 0 はエラーになる。
    # したがって 3 (普通) にリセットが良い。
    
    journal_copy.morning_fatigue = 3
    journal_copy.fatigue_level = 3
    
    return journal_copy


@router.patch("/{journal_id}", response_model=JournalEntry)
async def update_journal(
    journal_id: str,
    journal_update: JournalEntryUpdate,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> JournalEntry:
    """日誌を更新"""
    journal_repo = JournalEntryRepository(db)
    journal = await journal_repo.get(journal_id)
    
    if not journal:
        raise NotFoundException("日誌が見つかりません")
    
    if journal.user_id != user_id:
        raise ForbiddenException("この日誌を更新する権限がありません")
    
    updates = journal_update.model_dump(exclude_none=True)
    updated_journal = await journal_repo.update(journal_id, updates)
    
    # Update user's last_journal_date if entry_date was changed
    if 'entry_date' in updates:
        await update_user_last_journal_date(db, user_id, updates['entry_date'])
    
    return updated_journal


@router.delete("/{journal_id}", status_code=204)
async def delete_journal(
    journal_id: str,
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """日誌を削除"""
    journal_repo = JournalEntryRepository(db)
    journal = await journal_repo.get(journal_id)
    
    if not journal:
        raise NotFoundException("日誌が見つかりません")
    
    if journal.user_id != user_id:
        raise ForbiddenException("この日誌を削除する権限がありません")
    
    await journal_repo.delete(journal_id)


# 統計
@router.get("/stats/summary")
async def get_practice_stats(
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    user_id: str = Depends(get_current_user_id),
    db: FirestoreClient = Depends(get_firestore_client),
) -> dict:
    """練習統計を取得"""
    journal_repo = JournalEntryRepository(db)
    stats = await journal_repo.get_practice_stats(
        user_id=user_id,
        start_date=start_date,
        end_date=end_date,
    )
    return stats


# 公開日誌
@router.get("/public/timeline", response_model=List[JournalEntry])
async def get_public_timeline(
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    db: FirestoreClient = Depends(get_firestore_client),
) -> List[JournalEntry]:
    """公開日誌のタイムラインを取得"""
    journal_repo = JournalEntryRepository(db)
    journals = await journal_repo.list_public_entries(
        limit=limit,
        offset=offset,
    )
    
    # 公開タイムラインでも朝の機微情報は隠す
    filtered_journals = [filter_journal_fields(j) for j in journals]
    
    return filtered_journals
