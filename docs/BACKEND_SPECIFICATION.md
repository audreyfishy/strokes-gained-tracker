# SG Tracker バックエンド仕様書

**最終更新**: 2025年11月29日  
**フレームワーク**: FastAPI 0.109+  
**言語**: Python 3.11+

---

## 1. 概要

### 1.1 技術スタック

| カテゴリ | 技術 |
|---------|------|
| フレームワーク | FastAPI 0.109+ |
| 言語 | Python 3.11+ |
| データベース | Google Cloud Firestore |
| 認証 | Firebase Authentication |
| SDK | Firebase Admin SDK |
| バリデーション | Pydantic 2.5+ |
| サーバー | Uvicorn |
| コンテナ | Docker |
| ホスティング | Cloud Run |

### 1.2 ディレクトリ構造

```
backend/
├── app/
│   ├── __init__.py
│   ├── main.py              # FastAPIアプリケーションエントリポイント
│   ├── config.py            # 設定管理
│   ├── dependencies.py      # 依存性注入
│   ├── core/                # コア機能
│   │   ├── exceptions.py    # カスタム例外
│   │   └── security.py      # セキュリティ関連
│   ├── models/              # Pydanticモデル
│   │   ├── users.py
│   │   ├── rounds.py
│   │   ├── courses.py
│   │   ├── journals.py
│   │   ├── groups.py
│   │   ├── stats.py
│   │   └── training.py
│   ├── routers/             # APIルーター
│   │   ├── auth.py
│   │   ├── users.py
│   │   ├── rounds.py
│   │   ├── courses.py
│   │   ├── journals.py
│   │   ├── groups.py
│   │   ├── admin.py
│   │   ├── shots_batch.py
│   │   ├── training.py
│   │   └── user_goals.py
│   └── services/            # ビジネスロジック
│       ├── auth.py
│       ├── course_data.py
│       ├── strokes_gained.py
│       ├── round_stats.py
│       ├── rankings.py
│       └── comparison.py
├── data/                    # 静的データ
│   └── sg_reference_data.json  # SG参照データ
├── tests/                   # テスト
├── scripts/                 # ユーティリティスクリプト
├── requirements.txt         # Python依存関係
├── Dockerfile              # Dockerイメージ定義
└── .env                    # 環境変数（gitignore）
```

---

## 2. アプリケーション設定

### 2.1 設定クラス (config.py)

```python
class Settings(BaseSettings):
    # Application
    app_name: str = "SG Tracker v2"
    app_version: str = "2.0.0"
    debug: bool = False
    api_prefix: str = "/api/v1"

    # CORS
    cors_origins: List[str] = [...]

    # Firebase
    firebase_project_id: str
    firebase_credentials_path: Optional[str]
    firebase_api_key: str
    firebase_auth_domain: str

    # GCP
    gcp_project_id: str

    # Security
    secret_key: str
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    # Firestore Environment
    firestore_env: str = "dev"  # "dev" or "prod"
```

### 2.2 環境変数

| 変数名 | 説明 | 必須 |
|-------|------|------|
| `FIREBASE_PROJECT_ID` | FirebaseプロジェクトID | ✅ |
| `FIREBASE_CREDENTIALS_PATH` | サービスアカウントJSONパス | ✅ |
| `FIREBASE_API_KEY` | Firebase APIキー | ✅ |
| `FIREBASE_AUTH_DOMAIN` | Firebase認証ドメイン | ✅ |
| `GCP_PROJECT_ID` | GCPプロジェクトID | ✅ |
| `SECRET_KEY` | JWT署名用シークレット | ✅ |
| `FIRESTORE_ENV` | 環境 (`dev` / `prod`) | ❌ |
| `DEBUG` | デバッグモード | ❌ |
| `CORS_ORIGINS` | 許可するオリジン（JSON配列） | ❌ |

### 2.3 コレクション名の環境分離

```python
def get_collection_name(base_name: str) -> str:
    """
    環境に応じたFirestoreコレクション名を取得
    
    Args:
        base_name: ベースとなるコレクション名（例: "users"）
    
    Returns:
        環境プレフィックス付きコレクション名
        - dev環境: "dev_users"
        - prod環境: "users"（後方互換性）
    """
```

---

## 3. ルーター構成

### 3.1 ルーター一覧

| プレフィックス | ルーター | 説明 |
|--------------|---------|------|
| `/api/v1/auth` | auth | 認証関連 |
| `/api/v1/users` | users | ユーザー管理 |
| `/api/v1/rounds` | rounds | ラウンド管理 |
| `/api/v1/courses` | courses | コース検索 |
| `/api/v1/journals` | journals | 日誌管理 |
| `/api/v1/groups` | groups | グループ機能 |
| `/api/v1/training` | training | トレーニング記録 |
| `/api/v1/user-goals` | user_goals | ユーザー目標 |
| `/api/v1/admin` | admin | 管理者機能 |

### 3.2 認証ルーター (auth.py)

| メソッド | パス | 説明 |
|---------|-----|------|
| POST | `/auth/signup` | ユーザー登録 |
| GET | `/auth/me` | 現在のユーザー取得 |
| POST | `/auth/verify-token` | トークン検証 |

### 3.3 ユーザールーター (users.py)

| メソッド | パス | 説明 |
|---------|-----|------|
| GET | `/users/me` | プロフィール取得 |
| PATCH | `/users/me` | プロフィール更新 |
| GET | `/users/me/club-preferences` | クラブ設定取得 |
| PUT | `/users/me/club-preferences` | クラブ設定更新 |

### 3.4 ラウンドルーター (rounds.py)

| メソッド | パス | 説明 |
|---------|-----|------|
| GET | `/rounds` | ラウンド一覧取得 |
| POST | `/rounds` | ラウンド作成 |
| GET | `/rounds/{round_id}` | ラウンド詳細取得 |
| PUT | `/rounds/{round_id}` | ラウンド更新 |
| DELETE | `/rounds/{round_id}` | ラウンド削除 |
| POST | `/rounds/{round_id}/complete` | ラウンド完了 |
| POST | `/rounds/{round_id}/uncomplete` | ラウンド完了解除 |
| GET | `/rounds/{round_id}/holes` | ホール一覧取得 |
| PUT | `/rounds/{round_id}/holes/{hole}` | ホール情報更新 |

### 3.5 ショットバッチルーター (shots_batch.py)

| メソッド | パス | 説明 |
|---------|-----|------|
| GET | `/rounds/{round_id}/shots/batch` | 全ショット取得 |
| POST | `/rounds/{round_id}/shots/batch` | 全ショット保存 |
| GET | `/rounds/{round_id}/holes/{hole}/shots/batch` | ホール別ショット取得 |

### 3.6 コースルーター (courses.py)

| メソッド | パス | 説明 |
|---------|-----|------|
| GET | `/courses/search` | コース検索 |
| GET | `/courses/{course_id}` | コース詳細取得 |

### 3.7 日誌ルーター (journals.py)

| メソッド | パス | 説明 |
|---------|-----|------|
| GET | `/journals` | 日誌一覧取得 |
| POST | `/journals` | 日誌作成 |
| GET | `/journals/{entry_date}` | 日誌取得（日付指定） |
| PUT | `/journals/{journal_id}` | 日誌更新 |
| DELETE | `/journals/{journal_id}` | 日誌削除 |

### 3.8 グループルーター (groups.py)

| メソッド | パス | 説明 |
|---------|-----|------|
| GET | `/groups` | グループ一覧 |
| POST | `/groups` | グループ作成 |
| POST | `/groups/join` | グループ参加 |
| GET | `/groups/{group_id}` | グループ詳細 |
| PATCH | `/groups/{group_id}` | グループ更新 |
| DELETE | `/groups/{group_id}` | グループ削除 |
| GET | `/groups/{group_id}/members` | メンバー一覧 |
| PATCH | `/groups/{group_id}/members/{user_id}` | メンバー役割更新 |
| DELETE | `/groups/{group_id}/members/{user_id}` | メンバー削除 |
| POST | `/groups/{group_id}/regenerate-token` | 招待トークン再生成 |
| GET | `/groups/{group_id}/shared-content` | 共有コンテンツ一覧 |
| POST | `/groups/{group_id}/share/round/{round_id}` | ラウンド共有 |
| POST | `/groups/{group_id}/share/journal/{journal_id}` | 日誌共有 |
| DELETE | `/groups/{group_id}/share/{content_id}` | 共有解除 |
| GET | `/groups/{group_id}/activity` | アクティビティフィード |
| GET | `/groups/{group_id}/rankings` | 全ランキング |
| GET | `/groups/{group_id}/rankings/{category}` | カテゴリ別ランキング |
| POST | `/groups/{group_id}/rankings/refresh` | ランキング再計算 |
| GET | `/groups/{group_id}/compare/sg-stats` | SG統計比較 |
| GET | `/groups/{group_id}/compare/rounds` | ラウンド比較 |
| GET | `/groups/{group_id}/compare/activity` | 活動量比較 |
| GET | `/groups/{group_id}/content/{content_id}/comments` | コメント一覧 |
| POST | `/groups/{group_id}/content/{content_id}/comments` | コメント投稿 |
| DELETE | `/groups/{group_id}/content/{content_id}/comments/{comment_id}` | コメント削除 |
| GET | `/groups/{group_id}/content/{content_id}/likes` | いいね一覧 |
| POST | `/groups/{group_id}/content/{content_id}/like` | いいね追加 |
| DELETE | `/groups/{group_id}/content/{content_id}/like` | いいね削除 |

### 3.9 管理者ルーター (admin.py)

| メソッド | パス | 説明 |
|---------|-----|------|
| POST | `/admin/import-excel` | Excelインポート |
| GET | `/admin/download-users-xlsx` | ユーザー一覧ダウンロード |
| POST | `/admin/rounds/prune` | ラウンド削除（Prune） |

---

## 4. Pydanticモデル

### 4.1 ユーザーモデル (models/users.py)

```python
class UserBase(BaseModel):
    email: EmailStr
    display_name: str

class UserCreate(UserBase):
    uid: str

class UserUpdate(BaseModel):
    display_name: Optional[str] = None
    photo_url: Optional[str] = None

class UserResponse(UserBase):
    uid: str
    photo_url: Optional[str] = None
    role: Literal["admin", "member"]
    club_preference: Optional[List[str]] = None
    created_at: datetime
    last_login_at: Optional[datetime] = None
```

### 4.2 ラウンドモデル (models/rounds.py)

```python
class RoundBase(BaseModel):
    course_id: str
    course_name: str
    round_name: str
    played_at: date

class RoundCreate(RoundBase):
    first_loop_id: Optional[str] = None
    second_loop_id: Optional[str] = None
    tee_id: Optional[str] = None
    tee_name: Optional[str] = None
    course_rating: Optional[float] = None
    slope_rating: Optional[int] = None
    course_par: Optional[int] = 72

class RoundUpdate(BaseModel):
    round_name: Optional[str] = None
    visibility: Optional[Literal["private", "public"]] = None
    include_in_stats: Optional[bool] = None

class RoundResponse(BaseModel):
    id: str
    user_id: str
    course_id: str
    course_name: str
    round_name: str
    played_at: datetime
    total_strokes: Optional[int] = None
    to_par: Optional[int] = None
    putts: Optional[int] = None
    fairways_hit: Optional[int] = None
    holes_played: Optional[int] = None
    sg_total: Optional[float] = None
    sg_off_tee: Optional[float] = None
    sg_approach: Optional[float] = None
    sg_around_green: Optional[float] = None
    sg_putting: Optional[float] = None
    status: Literal["draft", "completed"]
    visibility: Literal["private", "public"]
    include_in_stats: bool
    created_at: datetime
    updated_at: datetime
```

### 4.3 ショットモデル

```python
class ShotBase(BaseModel):
    hole_number: int = Field(ge=1, le=18)
    shot_number: int = Field(ge=1)
    club: str
    distance_remaining: float = Field(ge=0)
    lie: Literal["Tee", "Fairway", "Rough", "Bunker", "Green", "Recovery", "Penalty"]
    penalty: Literal["", "OB", "Drop", "Water"] = ""
    holed: bool = False
    sg_value: Optional[float] = None
    ball_position: Optional[Dict] = None

class ShotCreate(ShotBase):
    pass

class ShotResponse(ShotBase):
    id: str
    round_id: str
```

### 4.4 グループモデル (models/groups.py)

```python
class GroupCreate(BaseModel):
    name: str = Field(min_length=1, max_length=50)
    description: Optional[str] = Field(None, max_length=500)

class GroupResponse(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    owner_id: str
    member_count: int
    invite_token: Optional[str] = None
    my_role: Optional[Literal["owner", "admin", "member"]] = None
    created_at: datetime

class GroupMember(BaseModel):
    user_id: str
    display_name: str
    photo_url: Optional[str] = None
    role: Literal["owner", "admin", "member"]
    joined_at: datetime

class SharedContent(BaseModel):
    id: str
    group_id: str
    content_type: Literal["round", "journal"]
    content_id: str
    user_id: str
    title: str
    description: Optional[str] = None
    shared_at: datetime
    like_count: int
    comment_count: int
    has_liked: bool
```

---

## 5. サービス層

### 5.1 SG計算サービス (services/strokes_gained.py)

**主要関数**:

```python
def load_sg_reference_data() -> Dict[str, List[tuple]]:
    """SG参照データをJSONファイルから読み込む"""

def get_expected_strokes(distance: float, lie: str) -> float:
    """
    指定された距離とライから期待打数を取得
    
    Args:
        distance: 残り距離 (yards / ft for putting)
        lie: ライの種類
    
    Returns:
        期待打数
    """

def calculate_sg(
    start_distance: float,
    start_lie: str,
    end_distance: float,
    end_lie: str,
    holed: bool = False
) -> float:
    """
    Strokes Gained を計算
    
    SG = 開始時の期待打数 - (1 + 終了時の期待打数)
    """

def calculate_shot_sg(
    hole_number: int,
    stroke_number: int,
    current_distance: float,
    current_lie: str,
    next_distance: float,
    next_lie: str,
    holed: bool = False,
    penalty: str = ""
) -> Dict[str, float]:
    """
    ショットのSGを計算し、4カテゴリに分類
    
    Returns:
        {
            'sg_total': 総SG,
            'sg_off_tee': ティーショットSG,
            'sg_approach': アプローチSG,
            'sg_around_green': アラウンド・ザ・グリーンSG,
            'sg_putting': パッティングSG
        }
    """

def normalize_lie(lie: str) -> str:
    """ライの表記を正規化（日本語→英語）"""
```

### 5.2 ラウンド統計サービス (services/round_stats.py)

```python
def calculate_round_stats(round_id: str, shots: List[Shot]) -> Dict:
    """
    ラウンドの統計を計算
    
    Returns:
        {
            'total_strokes': 総打数,
            'to_par': パーとの差,
            'putts': 総パット数,
            'fairways_hit': FW命中数,
            'holes_played': プレー済みホール数,
            'sg_total': 総SG,
            'sg_off_tee': ティーショットSG,
            'sg_approach': アプローチSG,
            'sg_around_green': アラウンド・ザ・グリーンSG,
            'sg_putting': パッティングSG
        }
    """
```

### 5.3 ランキングサービス (services/rankings.py)

```python
def calculate_group_rankings(
    group_id: str,
    period: str
) -> Dict[str, List[RankingEntry]]:
    """
    グループランキングを計算
    
    Args:
        group_id: グループID
        period: monthly / quarterly / half_yearly / yearly
    
    Returns:
        {
            'sg_total': [...],
            'sg_off_tee': [...],
            'sg_approach': [...],
            'sg_putting': [...],
            'average_score': [...],
            'rounds_played': [...],
            'practice_time': [...],
            'training_time': [...]
        }
    """
```

### 5.4 比較サービス (services/comparison.py)

```python
def compare_sg_stats(
    user_ids: List[str],
    period: str
) -> Dict[str, UserSGStats]:
    """
    複数ユーザーのSG統計を比較
    """

def compare_rounds(
    user_ids: List[str],
    period: str
) -> Dict[str, UserRoundStats]:
    """
    複数ユーザーのラウンド成績を比較
    """

def compare_activity(
    user_ids: List[str],
    period: str
) -> Dict[str, UserActivityStats]:
    """
    複数ユーザーの活動量を比較
    """
```

---

## 6. 依存性注入

### 6.1 dependencies.py

```python
from firebase_admin import firestore

def get_db():
    """Firestoreクライアントを取得"""
    return firestore.client()

async def get_current_user(
    authorization: str = Header(None),
    db: firestore.Client = Depends(get_db)
) -> UserResponse:
    """
    認証トークンから現在のユーザーを取得
    
    Raises:
        HTTPException(401): トークンが無効
        HTTPException(404): ユーザーが見つからない
    """

async def get_admin_user(
    current_user: UserResponse = Depends(get_current_user)
) -> UserResponse:
    """
    管理者ユーザーを取得（非管理者は403）
    """
```

---

## 7. エラーハンドリング

### 7.1 カスタム例外 (core/exceptions.py)

```python
class AppException(Exception):
    """アプリケーション基底例外"""
    def __init__(
        self,
        status_code: int,
        message: str,
        details: Optional[Dict] = None
    ):
        self.status_code = status_code
        self.message = message
        self.details = details

class NotFoundError(AppException):
    """リソース未発見"""
    def __init__(self, resource: str, id: str):
        super().__init__(
            status_code=404,
            message=f"{resource} not found: {id}"
        )

class ForbiddenError(AppException):
    """権限エラー"""
    def __init__(self, message: str = "Access denied"):
        super().__init__(
            status_code=403,
            message=message
        )

class ValidationError(AppException):
    """バリデーションエラー"""
    def __init__(self, errors: List[Dict]):
        super().__init__(
            status_code=400,
            message="Validation error",
            details={"errors": errors}
        )
```

### 7.2 例外ハンドラー (main.py)

```python
@app.exception_handler(AppException)
async def app_exception_handler(request: Request, exc: AppException):
    """アプリケーション例外ハンドラー"""
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "detail": exc.message,
            "errors": exc.details
        }
    )

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """グローバル例外ハンドラー"""
    logger.error(f"Unhandled exception: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"}
    )
```

---

## 8. ミドルウェア

### 8.1 CORS設定

```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:3000",
        "https://sg-tracker-prod.web.app",
        "https://sg-tracker-prod.firebaseapp.com"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

---

## 9. データベースアクセスパターン

### 9.1 基本的なCRUD

```python
# Create
doc_ref = db.collection(get_collection_name('rounds')).document()
doc_ref.set({
    'id': doc_ref.id,
    'user_id': user.uid,
    'created_at': firestore.SERVER_TIMESTAMP,
    ...
})

# Read
doc = db.collection(get_collection_name('rounds')).document(round_id).get()
if not doc.exists:
    raise NotFoundError('Round', round_id)
round_data = doc.to_dict()

# Update
db.collection(get_collection_name('rounds')).document(round_id).update({
    'field': 'value',
    'updated_at': firestore.SERVER_TIMESTAMP
})

# Delete
db.collection(get_collection_name('rounds')).document(round_id).delete()
```

### 9.2 クエリパターン

```python
# フィルタ + ソート
query = db.collection(get_collection_name('rounds')) \
    .where('user_id', '==', user.uid) \
    .where('status', '==', 'completed') \
    .order_by('played_at', direction=firestore.Query.DESCENDING) \
    .limit(20)

# サブコレクション
shots = db.collection(get_collection_name('rounds')) \
    .document(round_id) \
    .collection('shots') \
    .order_by('hole_number') \
    .order_by('shot_number') \
    .stream()

# バッチ書き込み
batch = db.batch()
for shot in shots:
    ref = db.collection(get_collection_name('rounds')) \
        .document(round_id) \
        .collection('shots') \
        .document()
    batch.set(ref, shot.dict())
batch.commit()
```

---

## 10. デプロイメント

### 10.1 Dockerfile

```dockerfile
FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

ENV PORT=8080
EXPOSE 8080

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
```

### 10.2 Cloud Run設定

| 設定 | 値 |
|-----|-----|
| リージョン | asia-northeast1 |
| メモリ | 512Mi |
| CPU | 1 |
| 最大インスタンス | 10 |
| 最小インスタンス | 0 |
| タイムアウト | 300秒 |
| 同時実行 | 80 |

### 10.3 デプロイコマンド

```bash
# イメージビルド
gcloud builds submit --tag gcr.io/${PROJECT_ID}/sg-tracker-backend

# Cloud Runデプロイ
gcloud run deploy sg-tracker-backend \
  --image gcr.io/${PROJECT_ID}/sg-tracker-backend \
  --platform managed \
  --region asia-northeast1 \
  --allow-unauthenticated \
  --set-env-vars "FIREBASE_PROJECT_ID=${PROJECT_ID}" \
  --set-env-vars "FIRESTORE_ENV=prod"
```

---

## 11. ロギング

### 11.1 設定

```python
import logging

logging.basicConfig(
    level=logging.DEBUG,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)
```

### 11.2 使用例

```python
logger.info(f"Creating round for user {user.uid}")
logger.warning(f"Shot without SG value: {shot_id}")
logger.error(f"Failed to calculate stats: {e}", exc_info=True)
```

---

## 改訂履歴

| 日付 | 内容 |
|-----|------|
| 2025-11-29 | 初版作成 |

---

**以上**
