# SG Tracker API仕様書

**最終更新**: 2025年11月29日  
**APIバージョン**: v1  
**ベースURL**: `https://sg-tracker-backend-69754657343.asia-northeast1.run.app/api/v1`

---

## 1. 概要

### 1.1 認証

すべてのAPIエンドポイント（一部を除く）は Firebase Authentication のIDトークンによる認証が必要です。

**ヘッダー形式**:
```
Authorization: Bearer <firebase_id_token>
```

### 1.2 レスポンス形式

**成功時** (2xx):
```json
{
  "data": { ... }
}
```

**エラー時** (4xx/5xx):
```json
{
  "detail": "エラーメッセージ"
}
```

### 1.3 HTTPステータスコード

| コード | 意味 |
|-------|------|
| 200 | OK - 成功 |
| 201 | Created - リソース作成成功 |
| 400 | Bad Request - リクエスト不正 |
| 401 | Unauthorized - 認証エラー |
| 403 | Forbidden - 権限エラー |
| 404 | Not Found - リソース未発見 |
| 500 | Internal Server Error - サーバーエラー |

---

## 2. 認証API

### 2.1 サインアップ

ユーザー登録（Firebase Authenticationで作成後、バックエンドにユーザー情報を登録）

```
POST /auth/signup
```

**リクエストボディ**:
```json
{
  "uid": "firebase_uid",
  "email": "user@example.com",
  "display_name": "ユーザー名"
}
```

**レスポンス** (201):
```json
{
  "uid": "firebase_uid",
  "email": "user@example.com",
  "display_name": "ユーザー名",
  "role": "member",
  "created_at": "2025-01-15T10:00:00Z"
}
```

### 2.2 現在のユーザー情報取得

```
GET /auth/me
```

**レスポンス** (200):
```json
{
  "uid": "firebase_uid",
  "email": "user@example.com",
  "display_name": "ユーザー名",
  "photo_url": "https://...",
  "role": "member",
  "club_preference": ["DW", "3W", "5I", "7I", "PW", "PT"],
  "created_at": "2025-01-15T10:00:00Z"
}
```

---

## 3. ユーザーAPI

### 3.1 プロフィール取得

```
GET /users/me
```

**レスポンス** (200):
```json
{
  "uid": "user_123",
  "email": "user@example.com",
  "display_name": "山田太郎",
  "photo_url": "https://...",
  "role": "member",
  "club_preference": ["DW", "3W", "5W", "7I", "PW", "PT"],
  "created_at": "2025-01-15T10:00:00Z",
  "last_login_at": "2025-11-29T09:00:00Z"
}
```

### 3.2 プロフィール更新

```
PATCH /users/me
```

**リクエストボディ**:
```json
{
  "display_name": "新しい名前"
}
```

**レスポンス** (200):
```json
{
  "uid": "user_123",
  "display_name": "新しい名前",
  ...
}
```

### 3.3 クラブ設定取得

```
GET /users/me/club-preferences
```

**レスポンス** (200):
```json
{
  "clubs": ["DW", "3W", "5W", "UT", "5I", "6I", "7I", "8I", "9I", "PW", "AW", "SW", "PT"]
}
```

### 3.4 クラブ設定更新

```
PUT /users/me/club-preferences
```

**リクエストボディ**:
```json
{
  "clubs": ["DW", "3W", "5I", "7I", "9I", "PW", "SW", "PT"]
}
```

**レスポンス** (200):
```json
{
  "clubs": ["DW", "3W", "5I", "7I", "9I", "PW", "SW", "PT"],
  "updated_at": "2025-11-29T10:00:00Z"
}
```

---

## 4. ラウンドAPI

### 4.1 ラウンド一覧取得

```
GET /rounds
```

**クエリパラメータ**:
| パラメータ | 型 | 説明 |
|-----------|-----|------|
| limit | int | 取得件数（デフォルト: 20） |
| offset | int | オフセット |
| status | string | draft / completed |
| start_date | string | 開始日（YYYY-MM-DD） |
| end_date | string | 終了日（YYYY-MM-DD） |

**レスポンス** (200):
```json
{
  "rounds": [
    {
      "id": "round_123",
      "round_name": "○○カントリークラブ 11/29",
      "course_name": "○○カントリークラブ",
      "played_at": "2025-11-29T00:00:00Z",
      "total_strokes": 85,
      "to_par": 13,
      "sg_total": -1.5,
      "status": "completed",
      "visibility": "private"
    }
  ],
  "total": 45,
  "limit": 20,
  "offset": 0
}
```

### 4.2 ラウンド作成

```
POST /rounds
```

**リクエストボディ**:
```json
{
  "course_id": "course_408",
  "course_name": "○○カントリークラブ",
  "round_name": "○○カントリークラブ 11/29",
  "played_at": "2025-11-29",
  "first_loop_id": "loop_408_928",
  "second_loop_id": "loop_408_929",
  "tee_id": "tee_408_928_4568",
  "tee_name": "Regular",
  "course_rating": 72.5,
  "slope_rating": 125,
  "course_par": 72
}
```

**レスポンス** (201):
```json
{
  "id": "round_new_123",
  "user_id": "user_123",
  "round_name": "○○カントリークラブ 11/29",
  "status": "draft",
  "created_at": "2025-11-29T10:00:00Z",
  ...
}
```

### 4.3 ラウンド詳細取得

```
GET /rounds/{round_id}
```

**レスポンス** (200):
```json
{
  "id": "round_123",
  "user_id": "user_123",
  "course_id": "course_408",
  "course_name": "○○カントリークラブ",
  "round_name": "○○カントリークラブ 11/29",
  "played_at": "2025-11-29T00:00:00Z",
  "total_strokes": 85,
  "to_par": 13,
  "putts": 32,
  "fairways_hit": 8,
  "holes_played": 18,
  "sg_total": -1.5,
  "sg_off_tee": 0.5,
  "sg_approach": -0.8,
  "sg_around_green": -0.5,
  "sg_putting": -0.7,
  "course_rating": 72.5,
  "slope_rating": 125,
  "course_par": 72,
  "tee_name": "Regular",
  "status": "completed",
  "visibility": "private",
  "include_in_stats": true,
  "first_loop_id": "loop_408_928",
  "second_loop_id": "loop_408_929",
  "created_at": "2025-11-29T10:00:00Z",
  "updated_at": "2025-11-29T12:00:00Z"
}
```

### 4.4 ラウンド更新

```
PUT /rounds/{round_id}
```

**リクエストボディ**:
```json
{
  "round_name": "更新後の名前",
  "visibility": "public",
  "include_in_stats": true
}
```

### 4.5 ラウンド削除

```
DELETE /rounds/{round_id}
```

**レスポンス** (200):
```json
{
  "message": "ラウンドを削除しました"
}
```

### 4.6 ラウンド完了

```
POST /rounds/{round_id}/complete
```

**レスポンス** (200):
```json
{
  "id": "round_123",
  "status": "completed",
  "total_strokes": 85,
  "sg_total": -1.5,
  ...
}
```

### 4.7 ラウンド完了解除

```
POST /rounds/{round_id}/uncomplete
```

**レスポンス** (200):
```json
{
  "id": "round_123",
  "status": "draft",
  ...
}
```

---

## 5. ショットAPI（バッチ対応）

### 5.1 ラウンドの全ショット取得

```
GET /rounds/{round_id}/shots/batch
```

**レスポンス** (200):
```json
[
  {
    "id": "shot_001",
    "round_id": "round_123",
    "hole_number": 1,
    "shot_number": 1,
    "club": "DW",
    "distance_remaining": 380,
    "lie": "Tee",
    "penalty": "",
    "holed": false,
    "sg_value": 0.15,
    "ball_position": {
      "isToPin": false,
      "offset": -10
    }
  },
  {
    "id": "shot_002",
    "round_id": "round_123",
    "hole_number": 1,
    "shot_number": 2,
    "club": "7I",
    "distance_remaining": 150,
    "lie": "Fairway",
    "penalty": "",
    "holed": false,
    "sg_value": -0.08,
    "ball_position": {
      "isToPin": true,
      "angle": 30
    }
  }
]
```

### 5.2 ラウンドの全ショット保存

```
POST /rounds/{round_id}/shots/batch
```

**リクエストボディ**:
```json
[
  {
    "hole_number": 1,
    "shot_number": 1,
    "club": "DW",
    "distance_remaining": 380,
    "lie": "Tee",
    "penalty": "",
    "holed": false,
    "sg_value": 0.15,
    "ball_position": {
      "isToPin": false,
      "offset": -10
    }
  },
  {
    "hole_number": 1,
    "shot_number": 2,
    "club": "7I",
    "distance_remaining": 150,
    "lie": "Fairway",
    "penalty": "",
    "holed": false,
    "sg_value": -0.08
  }
]
```

**レスポンス** (200):
```json
{
  "message": "18件のショットを保存しました",
  "count": 18
}
```

### 5.3 ホール別ショット取得

```
GET /rounds/{round_id}/holes/{hole_number}/shots/batch
```

**レスポンス** (200):
```json
[
  {
    "id": "shot_001",
    "hole_number": 1,
    "shot_number": 1,
    ...
  }
]
```

---

## 6. ホールAPI

### 6.1 ラウンドのホール一覧取得

```
GET /rounds/{round_id}/holes
```

**レスポンス** (200):
```json
[
  {
    "id": "hole_001",
    "round_id": "round_123",
    "hole_number": 1,
    "par": 4,
    "yardage": 380,
    "strokes": 5,
    "putts": 2,
    "fairway_hit": true,
    "green_in_regulation": false
  }
]
```

### 6.2 ホール情報更新

```
PUT /rounds/{round_id}/holes/{hole_number}
```

**リクエストボディ**:
```json
{
  "par": 4,
  "yardage": 380,
  "strokes": 5,
  "putts": 2,
  "fairway_hit": true,
  "green_in_regulation": false
}
```

---

## 7. 日誌API

### 7.1 日誌一覧取得

```
GET /journals
```

**クエリパラメータ**:
| パラメータ | 型 | 説明 |
|-----------|-----|------|
| limit | int | 取得件数 |
| offset | int | オフセット |
| start_date | string | 開始日 |
| end_date | string | 終了日 |

**レスポンス** (200):
```json
{
  "journals": [
    {
      "id": "journal_123",
      "entry_date": "2025-11-29",
      "did_practice": true,
      "practice_minutes": 90,
      "did_round": false,
      "golf_condition": 4,
      "visibility": "private"
    }
  ],
  "total": 30
}
```

### 7.2 日誌作成

```
POST /journals
```

**リクエストボディ**:
```json
{
  "entry_date": "2025-11-29",
  "sleep_start": "23:00",
  "wake_time": "06:30",
  "fatigue_level": 3,
  "body_notes": "少し疲労感あり",
  "did_practice": true,
  "practice_minutes": 90,
  "practice_balls": 100,
  "practice_content": "アイアン中心",
  "practice_intensity": 4,
  "did_putting": true,
  "putting_minutes": 30,
  "putting_content": "5ft以内の練習",
  "putting_intensity": 3,
  "did_round": false,
  "did_morning_training": true,
  "morning_training_type": ["tpi"],
  "did_other_training": false,
  "golf_condition": 4,
  "visibility": "private"
}
```

### 7.3 日誌取得（日付指定）

```
GET /journals/{entry_date}
```

**パスパラメータ**:
- entry_date: YYYY-MM-DD形式

### 7.4 日誌更新

```
PUT /journals/{journal_id}
```

### 7.5 日誌削除

```
DELETE /journals/{journal_id}
```

---

## 8. コースAPI

### 8.1 コース検索

```
GET /courses/search
```

**クエリパラメータ**:
| パラメータ | 型 | 説明 |
|-----------|-----|------|
| q | string | 検索キーワード |
| limit | int | 取得件数（デフォルト: 20） |

**レスポンス** (200):
```json
{
  "courses": [
    {
      "id": "course_408",
      "name": "○○カントリークラブ",
      "short_name": "○○CC",
      "prefecture": "栃木県",
      "loops": [
        {
          "id": "loop_408_928",
          "name": "OUTコース",
          "holes_expected": 9
        },
        {
          "id": "loop_408_929",
          "name": "INコース",
          "holes_expected": 9
        }
      ]
    }
  ]
}
```

### 8.2 コース詳細取得

```
GET /courses/{course_id}
```

**レスポンス** (200):
```json
{
  "id": "course_408",
  "name": "○○カントリークラブ",
  "short_name": "○○CC",
  "gora_course_id": "12345",
  "prefecture": "栃木県",
  "address": "○○市○○町123",
  "phone_number": "0123-45-6789",
  "loops": [
    {
      "id": "loop_408_928",
      "name": "OUTコース",
      "short_name": "OUT",
      "order": 1,
      "holes_expected": 9,
      "tees": [
        {
          "id": "tee_408_928_4568",
          "name": "Regular",
          "color": "#ffffff",
          "rating": 72.5,
          "slope": 125,
          "order": 1,
          "yardages": [
            { "hole_number": 1, "yardage": 380 },
            { "hole_number": 2, "yardage": 165 }
          ]
        }
      ],
      "holes": [
        { "number": 1, "par": 4, "yardage": 380 },
        { "number": 2, "par": 3, "yardage": 165 }
      ]
    }
  ]
}
```

---

## 9. グループAPI

### 9.1 グループ管理

#### グループ一覧取得
```
GET /groups
```

**レスポンス** (200):
```json
{
  "groups": [
    {
      "id": "group_123",
      "name": "大学ゴルフ部",
      "owner_id": "user_456",
      "member_count": 15,
      "my_role": "admin",
      "created_at": "2025-01-15T10:00:00Z"
    }
  ]
}
```

#### グループ作成
```
POST /groups
```

**リクエストボディ**:
```json
{
  "name": "新しいグループ",
  "description": "グループの説明"
}
```

**レスポンス** (201):
```json
{
  "id": "group_new_123",
  "name": "新しいグループ",
  "description": "グループの説明",
  "owner_id": "user_123",
  "invite_token": "abc123xyz456def789ghi012",
  "created_at": "2025-11-29T10:00:00Z"
}
```

#### グループ参加
```
POST /groups/join
```

**リクエストボディ**:
```json
{
  "invite_token": "abc123xyz456def789ghi012"
}
```

#### グループ詳細取得
```
GET /groups/{group_id}
```

#### グループ更新
```
PATCH /groups/{group_id}
```

#### グループ削除
```
DELETE /groups/{group_id}
```

### 9.2 メンバー管理

#### メンバー一覧取得
```
GET /groups/{group_id}/members
```

**レスポンス** (200):
```json
{
  "members": [
    {
      "user_id": "user_123",
      "display_name": "山田太郎",
      "role": "admin",
      "joined_at": "2025-01-15T10:00:00Z"
    }
  ]
}
```

#### メンバー役割更新
```
PATCH /groups/{group_id}/members/{user_id}
```

**リクエストボディ**:
```json
{
  "role": "admin"
}
```

#### メンバー削除
```
DELETE /groups/{group_id}/members/{user_id}
```

#### 招待トークン再生成
```
POST /groups/{group_id}/regenerate-token
```

### 9.3 共有機能

#### 共有コンテンツ一覧
```
GET /groups/{group_id}/shared-content
```

**クエリパラメータ**:
| パラメータ | 型 | 説明 |
|-----------|-----|------|
| content_type | string | round / journal |
| user_id | string | 投稿者でフィルタ |
| limit | int | 取得件数 |
| offset | int | オフセット |

#### ラウンド共有
```
POST /groups/{group_id}/share/round/{round_id}
```

**リクエストボディ**:
```json
{
  "title": "今日のラウンド",
  "description": "ベストスコア更新！"
}
```

#### 日誌共有
```
POST /groups/{group_id}/share/journal/{journal_id}
```

#### 共有解除
```
DELETE /groups/{group_id}/share/{content_id}
```

#### アクティビティフィード
```
GET /groups/{group_id}/activity
```

### 9.4 ランキング

#### 全ランキング取得
```
GET /groups/{group_id}/rankings
```

**クエリパラメータ**:
| パラメータ | 型 | 説明 |
|-----------|-----|------|
| period | string | monthly / quarterly / half_yearly / yearly |

**レスポンス** (200):
```json
{
  "rankings": {
    "sg_total": [
      { "rank": 1, "user_id": "user_123", "display_name": "山田太郎", "value": 2.5, "sample_count": 10 }
    ],
    "sg_off_tee": [...],
    "sg_approach": [...],
    "sg_putting": [...],
    "average_score": [...],
    "rounds_played": [...],
    "practice_time": [...],
    "training_time": [...]
  }
}
```

#### カテゴリ別ランキング取得
```
GET /groups/{group_id}/rankings/{category}
```

**備考**: クエリパラメータ `period` のデフォルトは `last_10_rounds`（直近10ラウンド）です。

**パスパラメータ**:
- category: sg_total / sg_off_tee / sg_approach / sg_putting / average_score / rounds_played / practice_time / training_time

#### ランキング再計算（管理者のみ）
```
POST /groups/{group_id}/rankings/refresh
```

### 9.5 比較機能

#### SG統計比較
```
GET /groups/{group_id}/compare/sg-stats
```

**クエリパラメータ**:
| パラメータ | 型 | 説明 |
|-----------|-----|------|
| user_ids | string | カンマ区切りのユーザーID |
| period | string | 期間 |

#### ラウンド成績比較
```
GET /groups/{group_id}/compare/rounds
```

#### 活動量比較
```
GET /groups/{group_id}/compare/activity
```

### 9.6 コメント・いいね

#### コメント一覧取得
```
GET /groups/{group_id}/content/{content_id}/comments
```

#### コメント投稿
```
POST /groups/{group_id}/content/{content_id}/comments
```

**リクエストボディ**:
```json
{
  "comment": "コメント本文"
}
```

#### コメント削除
```
DELETE /groups/{group_id}/content/{content_id}/comments/{comment_id}
```

#### いいね一覧取得
```
GET /groups/{group_id}/content/{content_id}/likes
```

#### いいね追加
```
POST /groups/{group_id}/content/{content_id}/like
```

#### いいね削除
```
DELETE /groups/{group_id}/content/{content_id}/like
```

---

## 10. 統計API

### 10.1 ユーザーSG統計取得

```
GET /stats/sg
```

**クエリパラメータ**:
| パラメータ | 型 | 説明 |
|-----------|-----|------|
| start_date | string | 開始日 |
| end_date | string | 終了日 |
| limit | int | ラウンド数制限 |

**レスポンス** (200):
```json
{
  "summary": {
    "round_count": 10,
    "avg_score": 85.5,
    "avg_sg_total": -1.2,
    "avg_sg_off_tee": 0.3,
    "avg_sg_approach": -0.5,
    "avg_sg_around_green": -0.4,
    "avg_sg_putting": -0.6
  },
  "distance_stats": {
    "shots": [
      { "range": "0-50y", "sample_count": 45, "sg_average": -0.12 },
      { "range": "50-100y", "sample_count": 38, "sg_average": -0.08 }
    ],
    "putts": [
      { "range": "0-5ft", "sample_count": 120, "sg_average": 0.05 },
      { "range": "5-10ft", "sample_count": 85, "sg_average": -0.10 }
    ]
  }
}
```

### 10.2 SG推移取得

```
GET /stats/sg/trend
```

**レスポンス** (200):
```json
{
  "trend": [
    {
      "round_id": "round_123",
      "played_at": "2025-11-29",
      "sg_total": -1.5,
      "sg_off_tee": 0.5,
      "sg_approach": -0.8,
      "sg_around_green": -0.5,
      "sg_putting": -0.7
    }
  ]
}
```

---

## 11. 管理者API

### 11.1 Excelインポート

```
POST /admin/import-excel
Content-Type: multipart/form-data
```

**リクエスト**:
```
file: <Excel ファイル>
```

**レスポンス** (200):
```json
{
  "import_id": "import_20251129103045",
  "users_created": 5,
  "rounds_created": 10,
  "shots_created": 500,
  "message": "インポート完了"
}
```

### 11.2 ユーザー一覧ダウンロード

```
GET /admin/download-users-xlsx?import_id={import_id}
```

**レスポンス**: Excel ファイル（.xlsx）

### 11.3 ラウンド削除（Prune）

```
POST /admin/rounds/prune
```

**レスポンス** (200):
```json
{
  "deleted_rounds": 45,
  "preserved_users": ["admin@example.com"],
  "message": "削除完了"
}
```

---

## 12. ヘルスチェック

```
GET /health
```

**レスポンス** (200):
```json
{
  "status": "healthy",
  "version": "1.0.0",
  "timestamp": "2025-11-29T10:00:00Z"
}
```

---

## 改訂履歴

| 日付 | 内容 |
|-----|------|
| 2025-11-29 | 初版作成 |

---

**以上**
