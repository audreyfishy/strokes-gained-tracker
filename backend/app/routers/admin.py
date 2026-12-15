"""
管理者用APIエンドポイント
エクセルからのデータインポートとアカウント一括作成
"""
import hashlib
import io
import logging
import re
import secrets
import string
import unicodedata
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Dict, List, Optional

try:
    import openpyxl
except ImportError:
    openpyxl = None
    
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from firebase_admin import auth as firebase_auth
from google.cloud.firestore_v1 import Client as FirestoreClient
from pydantic import BaseModel

from app.core.auth import get_current_user
from app.core.constants import ADMIN_EMAIL, is_app_admin_email
from app.dependencies import get_firestore_client
from app.models.rounds import Round, RoundHole, Shot, Visibility
from app.models.users import User
from app.repositories.rounds import RoundRepository
from app.repositories.round_holes import RoundHolesRepository
from app.repositories.round_shots import RoundShotsRepository
from app.services.round_stats import recalculate_round_stats
from app.services.strokes_gained import calculate_shot_sg, normalize_lie
from app.utils.firestore_names import collection_ref

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/0879b553-2792-44e7-866f-b8ed1f0eab06/admin", tags=["管理者"])


# 和暦の元号と対応する西暦開始年
WAREKI_MAP = {
    '令和': 2018,  # 令和1年 = 2019年, なので base = 2018
    '平成': 1988,  # 平成1年 = 1989年
    '昭和': 1925,  # 昭和1年 = 1926年
}

# 和暦パターン: 令和7年10月11日, R7年10月11日, R7/10/11 など
WAREKI_PATTERNS = [
    re.compile(r'(令和|平成|昭和)(\d+)年(\d+)月(\d+)日'),
    re.compile(r'(R|H|S)(\d+)年(\d+)月(\d+)日', re.IGNORECASE),
    re.compile(r'(R|H|S)(\d+)[/\-](\d+)[/\-](\d+)', re.IGNORECASE),
]

ERA_LETTER_MAP = {'R': '令和', 'H': '平成', 'S': '昭和'}


def parse_wareki_date(date_str: str) -> Optional[datetime]:
    """和暦の日付文字列を西暦のdatetimeに変換する。

    対応フォーマット:
    - 令和7年10月11日
    - R7年10月11日
    - R7/10/11
    
    Returns:
        datetime object if parsing succeeds, None otherwise
    """
    if not date_str or not isinstance(date_str, str):
        return None
    
    date_str = date_str.strip()
    
    for pattern in WAREKI_PATTERNS:
        match = pattern.match(date_str)
        if match:
            era_or_letter = match.group(1)
            year_num = int(match.group(2))
            month = int(match.group(3))
            day = int(match.group(4))
            
            # アルファベットの場合は元号に変換
            era = ERA_LETTER_MAP.get(era_or_letter.upper(), era_or_letter)
            
            if era in WAREKI_MAP:
                western_year = WAREKI_MAP[era] + year_num
                try:
                    return datetime(western_year, month, day)
                except ValueError:
                    return None
    
    return None


def parse_date_from_filename(filename: str) -> Optional[datetime]:
    """ファイル名から日付を抽出する。

    対応フォーマット:
    - 10.11ラウンドデータ.xlsx → 2025年10月11日（令和7年）
    - 9.20 ラウンドデータ.xlsx → 2025年9月20日
    
    Returns:
        datetime object if parsing succeeds, None otherwise
    """
    if not filename:
        return None
    
    # ファイル名からベース名を取得（拡張子を除く）
    import os
    basename = os.path.splitext(os.path.basename(filename))[0]
    
    # 月.日 形式を抽出 (例: "10.11ラウンドデータ" → "10.11")
    match = re.match(r'^(\d{1,2})\.(\d{1,2})', basename)
    if match:
        month = int(match.group(1))
        day = int(match.group(2))
        
        # 令和7年 = 2025年として扱う
        year = 2025
        
        # 月が1-12の範囲内かチェック
        if 1 <= month <= 12 and 1 <= day <= 31:
            try:
                return datetime(year, month, day)
            except ValueError:
                return None
    
    return None


def slugify_ascii(value: str) -> str:
    """ASCIIスラグを生成。日本語名の場合はハッシュベースのスラグを返す"""
    normalized = unicodedata.normalize('NFKD', value)
    ascii_text = normalized.encode('ascii', 'ignore').decode('ascii')
    slug = re.sub(r'[^a-zA-Z0-9]+', '_', ascii_text).strip('_').lower()
    
    # ASCII変換で何も残らない場合（日本語名など）はハッシュベースのスラグを生成
    if not slug:
        hash_suffix = hashlib.sha1(value.encode('utf-8')).hexdigest()[:8]
        return hash_suffix
    return slug


def build_user_id_slug(name: str) -> str:
    """ユーザーID用のスラグを生成。日本語名の場合はハッシュベースのスラグを返す"""
    return slugify_ascii(name)


def build_login_email(user_id: str) -> str:
    slug = slugify_ascii(user_id)
    username = slug
    if not user_id.isascii():
        suffix = hashlib.sha1(user_id.encode('utf-8')).hexdigest()[:6]
        username = f"{slug}_{suffix}"
    return f"{username}@sgtracker.local"


def verify_admin(current_user: User) -> None:
    """管理者権限を確認"""
    if not is_app_admin_email(current_user.email):
        raise HTTPException(status_code=403, detail="管理者のみアクセス可能です")


class AccountImportInfo(BaseModel):
    """インポートされたアカウント情報"""
    user_id: str
    display_name: str
    email: str
    status: str
    initial_password: Optional[str] = None


class ImportResult(BaseModel):
    """インポート結果"""
    success: bool
    message: str
    created_users: int
    created_rounds: int
    created_shots: int
    accounts: List[AccountImportInfo]
    import_id: str = ""
    processed_files: int = 0
    errors: List[str] = []


class CreatedUser(BaseModel):
    """作成されたユーザー情報"""
    email: str
    display_name: str
    initial_password: str
    user_id: str


def generate_password(length: int = 12) -> str:
    """ランダムなパスワードを生成"""
    alphabet = string.ascii_letters + string.digits
    return ''.join(secrets.choice(alphabet) for _ in range(length))


def generate_user_id_from_name(name: str) -> str:
    slug = build_user_id_slug(name)
    return f"user_{slug}_{secrets.token_hex(4)}"


async def process_excel_import(
    file_contents: List[bytes],
    db: FirestoreClient,
    file_names: Optional[List[str]] = None,
    is_prod: bool = False,
    target_members: Optional[set[str]] = None,
    skip_sheets: Optional[set[str]] = None,
    default_visibility: str = "public",
) -> tuple[ImportResult, List[CreatedUser], List[AccountImportInfo], str]:
    """
    複数のエクセルファイルからデータをインポート
    
    コースマスタへの紐づけは行わず、シートから取得したコース名・parをそのまま保存します。
    これにより、ティー選択が不要で、手動入力と同様の扱いになります。

    Args:
        file_contents: エクセルファイルのバイト配列リスト
        db: Firestoreクライアント
        file_names: ファイル順に対応する名前のリスト（エラー出力やログで使用）
        is_prod: 本番環境かどうか（コレクションプレフィックスの選択に使用）
        target_members: インポート対象のメンバー名セット（Noneで全員）
        skip_sheets: スキップするシート名セット
        default_visibility: デフォルトのvisibility（"public", "unlisted", "private"）

    Returns:
        インポート結果と作成されたユーザー情報・アカウント一覧、import_id
    """
    created_users: List[CreatedUser] = []
    created_rounds_count = 0
    created_shots_count = 0
    errors: List[str] = []
    import_id = f'import_{datetime.utcnow().strftime("%Y%m%d%H%M%S")}'
    processed_files = len(file_contents)

    # 環境に応じたコレクションプレフィックス
    # 他のコード（firestore_names.py）と一致させる：dev_ / prod_
    collection_prefix = "prod_" if is_prod else "dev_"
    
    # 環境変数を設定（リポジトリが適切なコレクションを使用するため）
    import os
    os.environ["FIRESTORE_ENV"] = "prod" if is_prod else "dev"
    
    # visibilityの変換
    visibility_map = {
        "public": Visibility.PUBLIC,
        "unlisted": Visibility.UNLISTED,
        "private": Visibility.PRIVATE,
    }
    round_visibility = visibility_map.get(default_visibility, Visibility.PUBLIC)
    
    # コレクション参照のヘルパー関数
    def get_collection(name: str):
        from app.utils.firestore_names import collection_name
        return db.collection(collection_name(name))
    
    round_repo = RoundRepository(db)
    round_holes_repo = RoundHolesRepository(db)
    round_shots_repo = RoundShotsRepository(db)
    player_cache: Dict[str, Dict[str, str]] = {}
    account_summary: Dict[str, AccountImportInfo] = {}

    # デフォルトのスキップシート
    default_excluded_sheets = {'見本', 'コース番号', 'マスタ', '総合成績表', '総合成績表(裏)', '基本データ', 'SGR'}
    if skip_sheets:
        default_excluded_sheets = default_excluded_sheets.union(skip_sheets)

    for file_index, file_content in enumerate(file_contents, start=1):
        file_name = (
            file_names[file_index - 1]
            if file_names and len(file_names) >= file_index
            else f'ファイル#{file_index}'
        )
        if openpyxl is None:
            raise HTTPException(status_code=501, detail="Excel import feature is disabled in this environment.")
        try:
            wb = openpyxl.load_workbook(io.BytesIO(file_content), data_only=True)
        except Exception as exc:
            errors.append(f'{file_name}: 読み込み失敗 - {exc}')
            continue

        # シートのフィルタリング
        player_sheets = [
            name for name in wb.sheetnames
            if name not in default_excluded_sheets 
            and 'GC' not in name 
            and 'CC' not in name
        ]

        for player_name in player_sheets:
            sheet_key = player_name.strip()
            if not sheet_key:
                continue
            
            # ターゲットメンバーのフィルタリング
            if target_members and sheet_key not in target_members:
                continue

            account_status = '既存'
            account_password: Optional[str] = None
            cache_entry = player_cache.get(sheet_key)

            if cache_entry:
                user_id = cache_entry['user_id']
                email = cache_entry['email']
                account_status = cache_entry.get('status', '既存')
                cached_password = cache_entry.get('initial_password')
                account_password = cached_password
            else:
                existing_users = get_collection('users').where('display_name', '==', sheet_key).limit(1).get()
                if existing_users:
                    existing_user_doc = list(existing_users)[0]
                    user_id = existing_user_doc.id
                    user_data = existing_user_doc.to_dict() or {}
                    email = build_login_email(user_id)
                    account_password = generate_password()
                    
                    # Firebase Authenticationのユーザーを更新または作成
                    try:
                        firebase_auth.get_user(user_id)
                        # 既存ユーザーの場合はパスワードを更新
                        firebase_auth.update_user(
                            user_id,
                            email=email,
                            password=account_password,
                        )
                    except firebase_auth.UserNotFoundError:
                        # Firebase Authにユーザーがない場合は作成
                        firebase_auth.create_user(
                            uid=user_id,
                            email=email,
                            password=account_password,
                            display_name=sheet_key,
                        )
                    
                    user_ref = get_collection('users').document(user_id)
                    user_ref.update({
                        'email': email,
                        'requires_password_change': True,
                        'initial_password_hash': account_password,
                    })
                else:
                    user_id = generate_user_id_from_name(sheet_key)
                    email = build_login_email(user_id)
                    account_password = generate_password()
                    account_status = '新規'
                    
                    # Firebase Authenticationにユーザーを作成
                    try:
                        firebase_auth.create_user(
                            uid=user_id,
                            email=email,
                            password=account_password,
                            display_name=sheet_key,
                        )
                    except firebase_auth.UidAlreadyExistsError:
                        # 既に存在する場合は更新
                        firebase_auth.update_user(
                            user_id,
                            email=email,
                            password=account_password,
                        )

                    user_ref = get_collection('users').document(user_id)
                    user_ref.set({
                        'uid': user_id,
                        'email': email,
                        'display_name': sheet_key,
                        'created_at': datetime.utcnow(),
                        'requires_password_change': True,
                        'initial_password_hash': account_password,
                    })

                    created_users.append(CreatedUser(
                        email=email,
                        display_name=sheet_key,
                        initial_password=account_password,
                        user_id=user_id
                    ))

                player_cache[sheet_key] = {
                    'user_id': user_id,
                    'email': email,
                    'initial_password': account_password,
                    'status': account_status,
                }

            if user_id not in account_summary:
                account_summary[user_id] = AccountImportInfo(
                    user_id=user_id,
                    display_name=sheet_key,
                    email=email,
                    status=account_status,
                    initial_password=account_password,
                )

            sheet = wb[player_name]
            
            # プレイヤーシートからコース名を取得（列5行1）
            player_course_name: Optional[str] = None
            try:
                course_cell = sheet.cell(row=1, column=5).value
                if course_cell and isinstance(course_cell, str) and course_cell != '#N/A':
                    player_course_name = course_cell.strip()
            except Exception:
                pass
            
            # プレイヤーシートから各ホールのparを取得（列6行5-22）
            player_hole_pars: Dict[int, int] = {}
            try:
                for hole_num in range(1, 19):
                    row_idx = 4 + hole_num  # ホール1は行5, ホール18は行22
                    par_cell = sheet.cell(row=row_idx, column=6).value
                    if par_cell is not None and isinstance(par_cell, (int, float)):
                        player_hole_pars[hole_num] = int(par_cell)
            except Exception:
                pass
            
            shots_data = []
            for row_idx in range(2, min(500, sheet.max_row + 1)):
                row = list(sheet.iter_rows(
                    min_row=row_idx,
                    max_row=row_idx,
                    min_col=21,
                    max_col=27,
                    values_only=True
                ))[0]

                hole_value = row[0]
                shot_value = row[1]

                if not (isinstance(hole_value, (int, float)) and isinstance(shot_value, (int, float))):
                    continue

                hole_number = int(hole_value)
                shot_number = int(shot_value)

                if hole_number <= 0 or hole_number > 18 or shot_number <= 0:
                    continue

                club = str(row[2]).strip() if row[2] else ''
                distance_raw = row[3]
                distance_remaining = None
                if isinstance(distance_raw, (int, float)):
                    distance_remaining = int(distance_raw)
                elif isinstance(distance_raw, str):
                    cleaned = distance_raw.replace(',', '').strip()
                    if cleaned:
                        try:
                            distance_remaining = int(float(cleaned))
                        except ValueError:
                            distance_remaining = None

                lie_value = str(row[4]).strip() if row[4] else ''
                penalty_raw = row[5]
                
                # ペナルティの正規化
                # - 数値の場合: 1ショットあたりのペナルティは最大1
                # - テキストの場合（ライの値が誤入力されている）: ペナルティなしとして扱う
                penalty = ''
                if penalty_raw is not None:
                    if isinstance(penalty_raw, (int, float)):
                        # 数値ペナルティ: 0より大きければペナルティあり（最大1として扱う）
                        if penalty_raw > 0:
                            penalty = '1'  # 1ショットにつきペナルティは最大1
                    else:
                        penalty_str = str(penalty_raw).strip()
                        # 数値文字列の場合
                        try:
                            penalty_num = float(penalty_str)
                            if penalty_num > 0:
                                penalty = '1'
                        except ValueError:
                            # テキストの場合（ライの値が誤入力されている可能性）
                            # ティーショット、フェアウェイ、グリーン、ラフなどはペナルティではない
                            if penalty_str.lower() in ['ティーショット', 'フェアウェイ', 'グリーン', 'ラフ', 'バンカー', 'tee', 'fairway', 'green', 'rough', 'sand']:
                                penalty = ''  # これはライの誤入力
                            else:
                                # その他のテキスト（OBなど）はペナルティとして扱う
                                penalty = '1'

                sg_value_raw = row[6]
                sg_value = Decimal('0')
                if sg_value_raw is not None:
                    try:
                        sg_value = Decimal(str(sg_value_raw))
                    except (InvalidOperation, ValueError):
                        sg_value = Decimal('0')

                normalized_lie = lie_value.lower()
                holed = distance_remaining == 0 and any(keyword in normalized_lie for keyword in ('green', 'グリーン'))

                shots_data.append({
                    'hole_number': hole_number,
                    'shot_number': shot_number,
                    'club': club,
                    'distance_remaining': distance_remaining,
                    'lie': lie_value,
                    'penalty': penalty,
                    'sg_value': sg_value,
                    'tee_shot_result': None,
                    'holed': holed,
                })

            if not shots_data:
                continue

            # インポート時はコース検索をせず、シートから取得したコース名をそのまま保存
            # ティー選択ができないため、course_idは設定せずcourse_nameのみ保存
            
            # コースパーを計算（シートから取得したparの合計）
            # 異常値（60-90の範囲外）の場合はNoneにする
            total_course_par = None
            if player_hole_pars:
                calculated_par = sum(player_hole_pars.values())
                if 60 <= calculated_par <= 90:
                    total_course_par = calculated_par
                else:
                    # 異常値の場合はログに出力してNoneにする
                    logger.warning(f'{sheet_key}: course_par異常値 {calculated_par} をスキップ')

            # 日付を抽出（優先順位: ファイル名 > Excelシート内 > デフォルト）
            played_at = None
            
            # 1. ファイル名から日付を抽出（例: "10.11ラウンドデータ.xlsx" → 2025年10月11日）
            played_at = parse_date_from_filename(file_name)
            
            # 2. ファイル名から取得できなかった場合、Excelシート内から取得（M列2行目）
            if not played_at:
                try:
                    date_cell = sheet.cell(row=2, column=13).value  # M列 = 13番目
                    if date_cell:
                        if isinstance(date_cell, datetime):
                            played_at = date_cell
                        elif isinstance(date_cell, str):
                            # 和暦の日付をパース
                            parsed_date = parse_wareki_date(date_cell)
                            if parsed_date:
                                played_at = parsed_date
                except Exception:
                    pass
            
            # 3. どちらからも取得できなかった場合はデフォルト値（昨日）
            if not played_at:
                played_at = datetime.utcnow() - timedelta(days=1)
                logger.warning(f'{sheet_key}: 日付が取得できませんでした。デフォルト値を使用: {played_at}')

            round_model = Round(
                user_id=user_id,
                round_name=f'{sheet_key}のラウンド',
                played_at=played_at,
                course_id=None,  # コースマスタに紐づけない
                course_name=player_course_name,  # シートから取得したコース名を保存
                course_par=total_course_par,  # シートから計算したpar合計
                visibility=round_visibility,  # パラメータで指定されたvisibility
                status='draft',
                include_in_stats=True,
            )

            created_round = await round_repo.create(round_model)
            created_rounds_count += 1

            # プレイヤーシートから取得したparを使用（優先）、異常値（3-6の範囲外）はデフォルト4
            def get_valid_par(hole_num: int) -> int:
                par_val = player_hole_pars.get(hole_num, 4)
                if 3 <= par_val <= 6:
                    return par_val
                return 4  # 異常値の場合はデフォルト4
            
            placeholder_holes = [
                RoundHole(
                    round_id=created_round.id,
                    hole_number=hole_num,
                    par=get_valid_par(hole_num),
                    yardage=0,
                    strokes=0,
                    putts=0,
                )
                for hole_num in range(1, 19)
            ]
            await round_holes_repo.save_round_holes(created_round.id, placeholder_holes)

            # ショットデータをホールごとにグループ化してSG値を再計算
            shots_by_hole: Dict[int, List[Dict]] = {}
            for shot in shots_data:
                hole_num = shot['hole_number']
                if hole_num not in shots_by_hole:
                    shots_by_hole[hole_num] = []
                shots_by_hole[hole_num].append(shot)

            # 各ホールのショットをshot_numberでソートしてSG値を計算
            recalculated_shots = []
            for hole_num in sorted(shots_by_hole.keys()):
                hole_shots = sorted(shots_by_hole[hole_num], key=lambda s: s['shot_number'])
                
                for i, shot in enumerate(hole_shots):
                    current_distance = shot['distance_remaining'] or 0
                    current_lie = shot['lie']
                    penalty = shot['penalty']
                    holed = shot['holed']
                    
                    # 次のショットの情報を取得
                    if i + 1 < len(hole_shots):
                        next_shot = hole_shots[i + 1]
                        next_distance = next_shot['distance_remaining'] or 0
                        next_lie = next_shot['lie']
                    else:
                        # 最終ショットはホールアウト
                        next_distance = 0
                        next_lie = 'green'
                        holed = True
                    
                    # SG計算
                    sg_result = calculate_shot_sg(
                        hole_number=hole_num,
                        stroke_number=shot['shot_number'],
                        current_distance=current_distance,
                        current_lie=current_lie,
                        next_distance=next_distance,
                        next_lie=next_lie,
                        holed=holed,
                        penalty=penalty
                    )
                    
                    # SG値を更新
                    shot['sg_value'] = Decimal(str(sg_result['sg_total']))
                    shot['holed'] = holed
                    recalculated_shots.append(shot)

            shots_to_save = [
                Shot(
                    round_id=created_round.id,
                    hole_number=shot['hole_number'],
                    shot_number=shot['shot_number'],
                    club=shot['club'],
                    distance_remaining=shot['distance_remaining'],
                    lie=shot['lie'],
                    tee_shot_result=shot.get('tee_shot_result'),
                    penalty=shot['penalty'],
                    sg_value=shot['sg_value'],
                    holed=shot['holed'],
                )
                for shot in recalculated_shots
            ]

            saved = await round_shots_repo.save_round_shots(created_round.id, shots_to_save)

            if saved:
                stored_shots = await round_shots_repo.get_round_shots(created_round.id)
                stored_count = len(stored_shots)
                if stored_count != len(shots_to_save):
                    errors.append(
                        f'{sheet_key}@{file_name}: ショット数({stored_count})が期待({len(shots_to_save)})と一致しません'
                    )
                created_shots_count += stored_count
            else:
                errors.append(f'{sheet_key}@{file_name}: ショットデータの保存に失敗しました')

            try:
                await recalculate_round_stats(db, created_round.id, user_id)
            except Exception as exc:
                errors.append(f'{sheet_key}@{file_name}: 統計更新エラー - {exc}')

        wb.close()

    accounts_list = list(account_summary.values())
    existing_users_count = len(accounts_list) - len(created_users)
    result = ImportResult(
        success=len(errors) == 0,
        message=(
            f'{len(accounts_list)}アカウント（新規{len(created_users)}人、既存{existing_users_count}人）、'
            f'{created_rounds_count}ラウンド、{created_shots_count}ショットをインポートしました ({processed_files}ファイル)'
        ),
        created_users=len(created_users),
        created_rounds=created_rounds_count,
        created_shots=created_shots_count,
        accounts=accounts_list,
        processed_files=processed_files,
        errors=errors
    )

    return result, created_users, accounts_list, import_id


@router.post("/import-excel", response_model=ImportResult)
async def import_excel_data(
    files: List[UploadFile] = File(...),
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client)
):
    """
    エクセルファイルからデータをインポート

    - プレイヤーごとにアカウントを作成
    - ショットデータをインポート
    - 初期パスワードのCSVをダウンロード可能にする
    """
    # 管理者チェック
    verify_admin(current_user)

    if not files:
        raise HTTPException(status_code=400, detail='少なくとも1つのエクセルファイルをアップロードしてください')

    file_contents = []
    for upload in files:
        if not upload.filename or not upload.filename.endswith('.xlsx'):
            raise HTTPException(status_code=400, detail='すべてのファイルは .xlsx である必要があります')
        file_contents.append(await upload.read())

    result, created_users, accounts, import_id = await process_excel_import(
        file_contents,
        db,
        file_names=[upload.filename for upload in files],
    )

    # 作成されたユーザー情報とアカウント一覧をFirestoreに一時保存
    temp_ref = collection_ref(db, 'temp_data').document(import_id)
    temp_ref.set({
        'created_users': [u.dict() for u in created_users],
        'accounts': [account.dict() for account in accounts],
        'created_at': datetime.utcnow(),
        'expires_at': datetime.utcnow() + timedelta(hours=24)
    })

    # import_idを結果に含める
    result.import_id = import_id

    return result


@router.get("/download-users-xlsx")
async def download_users_xlsx(
    import_id: str,
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client)
):
    """
    インポートで作成されたアカウント一覧をXLSX形式でダウンロード
    """
    # 管理者チェック
    verify_admin(current_user)

    # 一時データを取得
    temp_ref = collection_ref(db, 'temp_data').document(import_id)
    temp_doc = temp_ref.get()

    if not temp_doc.exists:
        raise HTTPException(status_code=404, detail='データが見つかりません')

    temp_data = temp_doc.to_dict()
    accounts_data = temp_data.get('accounts', [])
    accounts = [AccountImportInfo(**item) for item in accounts_data]

    workbook_bytes = generate_accounts_workbook(accounts)

    return StreamingResponse(
        io.BytesIO(workbook_bytes),
        media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers={'Content-Disposition': f'attachment; filename=accounts_{datetime.utcnow().strftime("%Y%m%d%H%M%S")}.xlsx'}
    )


def generate_accounts_workbook(accounts: List[AccountImportInfo]) -> bytes:
    """アカウント一覧をExcelワークブックで生成"""
    if openpyxl is None:
        raise HTTPException(status_code=501, detail="Excel export feature is disabled in this environment.")
        
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = 'アカウント一覧'
    headers = ['ユーザーID', '表示名', 'メールアドレス', 'ステータス', '初期パスワード']
    sheet.append(headers)

    for account in accounts:
        sheet.append([
            account.user_id,
            account.display_name,
            account.email,
            account.status,
            account.initial_password or '',
        ])

    output = io.BytesIO()
    workbook.save(output)
    output.seek(0)
    return output.read()


@router.post("/rounds/prune")
async def prune_rounds_except_service_account(
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client)
):
    """strokes.gained.tracker@gmail.com を除くすべてのラウンドと関連データを削除"""
    verify_admin(current_user)

    allowed_user_docs = collection_ref(db, 'users').where('email', '==', 'strokes.gained.tracker@gmail.com').limit(1).get()
    allowed_user_doc = list(allowed_user_docs)[0] if allowed_user_docs else None
    allowed_user_id = allowed_user_doc.id if allowed_user_doc else None

    rounds_ref = collection_ref(db, 'rounds')
    rounds_docs = rounds_ref.get()
    round_holes_repo = RoundHolesRepository(db)
    round_shots_repo = RoundShotsRepository(db)

    deleted_rounds = 0
    skipped_rounds = 0

    for round_doc in rounds_docs:
        round_data = round_doc.to_dict() or {}
        user_id = round_data.get('user_id')

        if allowed_user_id and user_id == allowed_user_id:
            skipped_rounds += 1
            continue

        round_id = round_doc.id
        await round_holes_repo.delete_round_holes(round_id)
        await round_shots_repo.delete_round_shots(round_id)
        round_doc.reference.delete()
        deleted_rounds += 1

    if allowed_user_id:
        message = (
            f'{deleted_rounds}件のラウンドを削除しました。'
            f' {allowed_user_id} (strokes.gained.tracker@gmail.com) のラウンドは保持されました。'
        )
    else:
        message = (
            f'{deleted_rounds}件のラウンドを削除しました。'
            ' strokes.gained.tracker@gmail.com に一致するユーザーは見つかりませんでした。'
        )

    return {
        'deleted_rounds': deleted_rounds,
        'skipped_rounds': skipped_rounds,
        'kept_user_id': allowed_user_id,
        'kept_email': 'strokes.gained.tracker@gmail.com' if allowed_user_id else None,
        'message': message,
    }


@router.get("/users")
async def get_all_users(
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client)
):
    """
    全ユーザー一覧を取得
    """
    # 管理者チェック
    verify_admin(current_user)

    users_ref = collection_ref(db, 'users')
    users_docs = users_ref.order_by('created_at', direction='DESCENDING').get()

    users_list = []
    for doc in users_docs:
        user_data = doc.to_dict()
        users_list.append({
            'id': doc.id,
            'email': user_data.get('email', ''),
            'display_name': user_data.get('display_name', ''),
            'created_at': user_data.get('created_at'),
            'last_login_at': user_data.get('last_login_at'),
            'last_activity_at': user_data.get('last_activity_at'),
        })

    return {'users': users_list}


@router.get("/users/{user_id}/rounds")
async def get_user_rounds(
    user_id: str,
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client)
):
    """
    特定ユーザーのラウンド一覧を取得
    """
    # 管理者チェック
    verify_admin(current_user)

    print(f"[DEBUG] Fetching rounds for user_id: {user_id}")

    # 全ラウンドを取得してデバッグ
    all_rounds = collection_ref(db, 'rounds').limit(10).get()
    print(f"[DEBUG] Total rounds in database (sample): {len(list(all_rounds))}")
    for r in all_rounds:
        r_data = r.to_dict()
        print(f"[DEBUG] Round {r.id}: user_id='{r_data.get('user_id')}', name='{r_data.get('round_name')}'")

    rounds_ref = collection_ref(db, 'rounds').where('user_id', '==', user_id)
    rounds_docs = rounds_ref.get()

    rounds_list = []
    for doc in rounds_docs:
        round_data = doc.to_dict()
        rounds_list.append({
            'id': doc.id,
            'round_name': round_data.get('round_name', ''),
            'played_at': round_data.get('played_at'),
            'total_strokes': round_data.get('total_strokes', 0),
            'course_id': round_data.get('course_id'),
        })

    print(f"[DEBUG] Found {len(rounds_list)} rounds for user {user_id}")

    # Sort in Python instead of Firestore to avoid index requirement
    rounds_list.sort(key=lambda x: x.get('played_at') or '', reverse=True)

    return {'rounds': rounds_list}


@router.get("/users/{user_id}/rounds/{round_id}/shots")
async def get_round_shots(
    user_id: str,
    round_id: str,
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client)
):
    """
    特定ラウンドのショット一覧を取得
    """
    # 管理者チェック
    verify_admin(current_user)

    shots_ref = collection_ref(db, 'shots').where('round_id', '==', round_id)
    shots_docs = shots_ref.get()

    shots_list = []
    for doc in shots_docs:
        shot_data = doc.to_dict()
        shots_list.append({
            'id': doc.id,
            'hole_number': shot_data.get('hole_number', 0),
            'shot_number': shot_data.get('shot_number', 0),
            'club': shot_data.get('club', ''),
            'distance_remaining': shot_data.get('distance_remaining'),
            'lie': shot_data.get('lie', ''),
            'penalty': shot_data.get('penalty', ''),
            'holed': shot_data.get('holed', False),
        })

    # Sort in Python instead of Firestore to avoid index requirement
    shots_list.sort(key=lambda x: (x.get('hole_number', 0), x.get('shot_number', 0)))

    return {'shots': shots_list}


@router.get("/users/{user_id}/journals")
async def get_user_journals(
    user_id: str,
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client)
):
    """
    特定ユーザーの日誌一覧を取得
    """
    # 管理者チェック
    verify_admin(current_user)

    journals_ref = collection_ref(db, 'journals').where('user_id', '==', user_id)
    journals_docs = journals_ref.get()

    journals_list = []
    for doc in journals_docs:
        journal_data = doc.to_dict()
        journals_list.append({
            'id': doc.id,
            'title': journal_data.get('title', ''),
            'content': journal_data.get('content', ''),
            'tags': journal_data.get('tags', []),
            'created_at': journal_data.get('created_at'),
            'round_id': journal_data.get('round_id'),
        })

    # Sort in Python instead of Firestore to avoid index requirement
    journals_list.sort(key=lambda x: x.get('created_at') or '', reverse=True)

    return {'journals': journals_list}
