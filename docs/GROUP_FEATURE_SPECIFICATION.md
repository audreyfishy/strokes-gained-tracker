# グループ機能仕様書

## 1. 概要

### 1.1 目的
SG Trackerにおいて、管理者から権限を付与された一般ユーザー（グループ管理者）がグループを形成し、コンディショニング（朝と夜の2回）、ゴルフの練習記録・ラウンド成績・SG統計・トレーニング記録を共有・比較・ランキング化できる機能を提供する。

### 1.2 現在の実装状況
- **既存機能**: グループ作成、招待トークンによる参加、メンバー管理
- **既存モデル**: `SGComparisonGroup`, `GroupMembership`
- **役割管理**: グループADMIN（グループ管理者）、MEMBER（メンバー）

### 1.3 拡張する機能
1. **データ共有機能**: 日誌、ラウンド、SG統計、トレーニング記録の共有
2. **比較機能**: グループメンバー間のSG統計やパフォーマンス比較
3. **ランキング機能**: 各種指標でのランキング表示
4. **可視性制御**: 個人データの公開範囲設定（デフォルトはグループ内）
5. グループマイページ（グループトップ）画面（ユーザーによって異なる）における長期、中期、短期目標の表示およびコンディショニングの記載状態がわかるカレンダーを表示する。

---

## 2. データモデル設計

### 2.1 既存モデル（DBのprefixをdevとprodに分けてつけることに注意）

#### SGComparisonGroup（SG比較グループ）
```python
{
  "id": "group-123",
  "owner_id": "user-456",
  "name": "大学ゴルフ部",
  "invite_token": "abc123xyz",
  "created_at": "2024-01-15T10:00:00Z"
}
```

#### GroupMembership（メンバーシップ）
```python
{
  "id": "membership-789",
  "group_id": "group-123",
  "user_id": "user-456",
  "role": "admin",  # or "member"
  "joined_at": "2024-01-15T10:00:00Z"
}
```

### 2.2 新規モデル

#### GroupSharedContent（グループ共有コンテンツ）
グループに共有されたコンテンツの参照を管理

```python
class ContentType(str, Enum):
    """共有コンテンツのタイプ"""
    ROUND = "round"          # ラウンド成績
    JOURNAL = "journal"      # 日誌エントリー
    SG_STATS = "sg_stats"    # SG統計
    TRAINING = "training"    # トレーニング記録

class GroupSharedContent(BaseModel):
    """グループ共有コンテンツ"""
    id: Optional[str] = None
    group_id: str = Field(..., description="グループID")
    user_id: str = Field(..., description="投稿者のユーザーID")
    content_type: ContentType = Field(..., description="コンテンツタイプ")
    content_id: str = Field(..., description="元のコンテンツID（round_id, journal_entry_idなど）")
    title: str = Field(default="", max_length=200, description="タイトル")
    description: str = Field(default="", max_length=500, description="説明")
    shared_at: datetime = Field(default_factory=datetime.utcnow, description="共有日時")
    
    # メタデータ（各コンテンツタイプごとに異なる）
    metadata: dict = Field(default_factory=dict, description="コンテンツメタデータ")
    
    # リアクション
    like_count: int = Field(default=0, ge=0, description="いいね数")
    comment_count: int = Field(default=0, ge=0, description="コメント数")
```

**メタデータ例**:
```python
# ROUND タイプの場合
{
  "course_name": "○○カントリークラブ",
  "total_strokes": 85,
  "to_par": 13,
  "sg_total": -1.5,
  "played_at": "2024-01-15"
}

# JOURNAL タイプの場合
{
  "entry_date": "2024-01-15",
  "did_practice": True,
  "practice_minutes": 90,
  "did_round": False,
  "golf_condition": 4
}

# TRAINING タイプの場合
{
  "training_type": "morning",
  "training_goals": ["max_strength", "mobility"],
  "training_minutes": 45,
  "intensity": 4
}
```

#### GroupActivity（グループアクティビティ）
グループ内のアクティビティフィードを生成

```python
class ActivityType(str, Enum):
    """アクティビティタイプ"""
    MEMBER_JOINED = "member_joined"
    CONTENT_SHARED = "content_shared"
    ACHIEVEMENT = "achievement"
    COMMENT_ADDED = "comment_added"

class GroupActivity(BaseModel):
    """グループアクティビティ"""
    id: Optional[str] = None
    group_id: str = Field(..., description="グループID")
    user_id: str = Field(..., description="アクション実行者のユーザーID")
    activity_type: ActivityType = Field(..., description="アクティビティタイプ")
    content_id: Optional[str] = Field(None, description="関連コンテンツID")
    description: str = Field(..., description="アクティビティの説明文")
    created_at: datetime = Field(default_factory=datetime.utcnow, description="発生日時")
```

#### GroupComment（グループコメント）
共有コンテンツへのコメント

```python
class GroupComment(BaseModel):
    """グループコメント"""
    id: Optional[str] = None
    group_id: str = Field(..., description="グループID")
    content_id: str = Field(..., description="共有コンテンツID")
    user_id: str = Field(..., description="コメント投稿者のユーザーID")
    comment: str = Field(..., max_length=500, description="コメント本文")
    created_at: datetime = Field(default_factory=datetime.utcnow, description="投稿日時")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")
```

#### GroupLike（グループいいね）
共有コンテンツへのいいね

```python
class GroupLike(BaseModel):
    """グループいいね"""
    id: Optional[str] = None
    group_id: str = Field(..., description="グループID")
    content_id: str = Field(..., description="共有コンテンツID")
    user_id: str = Field(..., description="いいねしたユーザーID")
    created_at: datetime = Field(default_factory=datetime.utcnow, description="いいね日時")
```

#### GroupRanking（グループランキング）
定期的に計算されるランキングデータ

```python
class RankingCategory(str, Enum):
    """ランキングカテゴリ"""
    SG_TOTAL = "sg_total"
    SG_OFF_TEE = "sg_off_tee"
    SG_APPROACH = "sg_approach"
    SG_PUTTING = "sg_putting"
    AVERAGE_SCORE = "average_score"
    ROUNDS_PLAYED = "rounds_played"
    PRACTICE_TIME = "practice_time"
    TRAINING_TIME = "training_time"

class RankingPeriod(str, Enum):
    """ランキング期間"""
    WEEKLY = "weekly"
    MONTHLY = "monthly"
    YEARLY = "yearly"
    ALL_TIME = "all_time"

class GroupRanking(BaseModel):
    """グループランキング"""
    id: Optional[str] = None
    group_id: str = Field(..., description="グループID")
    category: RankingCategory = Field(..., description="ランキングカテゴリ")
    period: RankingPeriod = Field(..., description="集計期間")
    period_start: Optional[datetime] = Field(None, description="期間開始日時")
    period_end: Optional[datetime] = Field(None, description="期間終了日時")
    rankings: List[dict] = Field(default_factory=list, description="ランキングデータ")
    updated_at: datetime = Field(default_factory=datetime.utcnow, description="更新日時")
```

**ランキングデータ例**:
```python
{
  "rankings": [
    {
      "rank": 1,
      "user_id": "user-123",
      "user_name": "山田太郎",
      "value": 2.5,  # SG値や平均スコアなど
      "sample_count": 10  # ラウンド数など
    },
    {
      "rank": 2,
      "user_id": "user-456",
      "user_name": "佐藤花子",
      "value": 1.8,
      "sample_count": 8
    }
  ]
}
```

---

## 3. 機能仕様

### 3.1 データ共有機能

#### 3.1.1 ラウンド成績の共有
- **トリガー**: ユーザーがラウンドを完了したとき、またはグループに手動で共有するとき
- **条件**: ラウンドの`visibility`が`PUBLIC`または`UNLISTED`であること
- **共有データ**: 
  - コース名
  - 合計打数、対パー
  - SG統計（total, off_tee, approach, putting）
  - プレー日
  - ショット詳細（オプション）

**実装ポイント**:
```python
# Round モデルに追加
class Round:
    shared_to_groups: List[str] = Field(default_factory=list, description="共有先グループIDリスト")
```

#### 3.1.2 日誌エントリーの共有
- **トリガー**: ユーザーが日誌を作成・更新し、グループに共有するとき
- **条件**: 日誌の`visibility`が`PUBLIC`または`UNLISTED`であること
- **共有データ**:
  - 記録日
  - 練習内容（時間、球数、強度）
  - トレーニング内容（種類、目標、時間）
  - ゴルフコンディション
  - 体調メモ（オプション）

**実装ポイント**:
```python
# JournalEntry モデルに追加
class JournalEntry:
    shared_to_groups: List[str] = Field(default_factory=list, description="共有先グループIDリスト")
```

#### 3.1.3 SG統計の共有
- **トリガー**: ユーザーの統計が更新されたとき、またはグループに手動で共有するとき
- **共有データ**:
  - 距離別・ライ別のSG平均値
  - サンプル数
  - 期間指定（直近10ラウンドなど）

#### 3.1.4 トレーニング記録の共有
- **トリガー**: 日誌内のトレーニング記録をグループに共有するとき
- **共有データ**:
  - トレーニング種類（朝練、その他）
  - トレーニング目標（筋肥大、最大筋力など）
  - 実施時間、強度
  - 詳細メモ

### 3.2 比較機能

#### 3.2.1 SG統計の比較ビュー
**画面構成**:
- グラフ表示（チャート）
  - X軸: 距離範囲
  - Y軸: SG平均値
  - 複数メンバーの折れ線グラフ
- テーブル表示
  - 距離範囲ごとにメンバーのSG値を比較

**フィルタ機能**:
- 期間指定（直近1ヶ月、3ヶ月、6ヶ月、1年、全期間）
- ライの種類（Tee, Fairway, Rough, Green）
- メンバー選択（複数選択可能）

#### 3.2.2 ラウンド成績の比較
**比較項目**:
- 平均スコア
- 平均SG Total
- SG内訳（Off the Tee, Approach, Around Green, Putting）
- フェアウェイキープ率
- パーオン率
- 平均パット数

**表示形式**:
- レーダーチャート
- 棒グラフ
- テーブル

#### 3.2.3 練習・トレーニング量の比較
**比較項目**:
- 週間練習時間
- 月間練習球数
- トレーニング実施日数
- トレーニング種類別の時間

**表示形式**:
- 積み上げ棒グラフ（週・月単位）
- カレンダービュー

### 3.3 ランキング機能

#### 3.3.1 ランキングカテゴリ

**SG系ランキング**:
1. **SG Total ランキング**
   - 直近10ラウンドの平均SG Total
   - 最小サンプル数: 3ラウンド

2. **SG Off the Tee ランキング**
   - ティーショットの精度ランキング

3. **SG Approach ランキング**
   - アプローチショットの精度ランキング

4. **SG Around Green ランキング**
   - グリーン周りの技術ランキング

5. **SG Putting ランキング**
   - パッティングの精度ランキング

**スコア系ランキング**:
6. **平均スコアランキング**
   - 直近10ラウンドの平均スコア

7. **ベストスコアランキング**
   - 自己ベストスコア

**活動量ランキング**:
8. **ラウンド数ランキング**
   - 期間内のラウンド数

9. **練習時間ランキング**
   - 期間内の総練習時間

10. **トレーニング時間ランキング**
    - 期間内の総トレーニング時間

11. **練習球数ランキング**
    - 期間内の総練習球数

#### 3.3.2 ランキング期間
- **週間**: 直近7日間
- **月間**: 直近30日間
- **年間**: 直近365日間
- **全期間**: グループ参加以降の全データ

#### 3.3.3 ランキング更新
- **頻度**: 1日1回（深夜バッチ処理）
- **トリガー**: ラウンド完了、日誌更新時にリアルタイム更新もサポート

#### 3.3.4 ランキング表示
```
順位 | ユーザー名 | 値 | サンプル数
-----|-----------|----|-----------
🥇 1 | 山田太郎   | +2.5 | 10ラウンド
🥈 2 | 佐藤花子   | +1.8 | 8ラウンド
🥉 3 | 鈴木一郎   | +0.9 | 12ラウンド
4    | 田中次郎   | -0.5 | 6ラウンド
```

### 3.4 可視性制御とプライバシー

#### 3.4.1 個人データの公開設定
既存の`visibility`フィールドを活用:
- **PUBLIC**: 全てのグループメンバーに公開
- **UNLISTED**: URLを知っている人のみアクセス可能
- **PRIVATE**: 本人のみ閲覧可能（グループに共有されない）

#### 3.4.2 グループ共有のオプトアウト
ユーザープロファイルに設定を追加:
```python
class UserGroupSettings(BaseModel):
    """ユーザーのグループ設定"""
    user_id: str
    group_id: str
    auto_share_rounds: bool = Field(default=True, description="ラウンドを自動共有")
    auto_share_journals: bool = Field(default=True, description="日誌を自動共有")
    show_in_rankings: bool = Field(default=True, description="ランキングに表示")
    show_detailed_stats: bool = Field(default=True, description="詳細統計を表示")
```

#### 3.4.3 データアクセス権限
- グループメンバーのみアクセス可能
- 退会後は過去の共有データも閲覧不可
- 管理者は全メンバーのデータを閲覧可能（統計用）

---

## 4. API エンドポイント設計

### 4.1 共有コンテンツ管理

```
POST   /api/groups/{group_id}/share/round/{round_id}
       ラウンドをグループに共有

POST   /api/groups/{group_id}/share/journal/{journal_id}
       日誌エントリーをグループに共有

DELETE /api/groups/{group_id}/share/{content_id}
       共有を解除

GET    /api/groups/{group_id}/shared-content
       グループの共有コンテンツ一覧を取得
       Query params: type, user_id, limit, offset
```

### 4.2 比較機能

```
GET    /api/groups/{group_id}/compare/sg-stats
       メンバーのSG統計を比較
       Query params: user_ids[], period, lie_type

GET    /api/groups/{group_id}/compare/rounds
       メンバーのラウンド成績を比較
       Query params: user_ids[], period

GET    /api/groups/{group_id}/compare/activity
       メンバーの活動量を比較
       Query params: user_ids[], period
```

### 4.3 ランキング

```
GET    /api/groups/{group_id}/rankings
       グループのランキング一覧を取得
       Query params: category, period

GET    /api/groups/{group_id}/rankings/{category}
       特定カテゴリのランキング詳細を取得
       Query params: period

POST   /api/groups/{group_id}/rankings/refresh
       ランキングを手動で再計算（管理者のみ）
```

### 4.4 コメント・いいね

```
POST   /api/groups/{group_id}/content/{content_id}/comments
       コメントを投稿

GET    /api/groups/{group_id}/content/{content_id}/comments
       コメント一覧を取得

DELETE /api/groups/{group_id}/content/{content_id}/comments/{comment_id}
       コメントを削除

POST   /api/groups/{group_id}/content/{content_id}/like
       いいねをつける

DELETE /api/groups/{group_id}/content/{content_id}/like
       いいねを解除

GET    /api/groups/{group_id}/content/{content_id}/likes
       いいね一覧を取得
```

### 4.5 アクティビティフィード

```
GET    /api/groups/{group_id}/activity
       グループのアクティビティフィードを取得
       Query params: limit, offset, since
```

### 4.6 ユーザー設定

```
GET    /api/groups/{group_id}/settings
       グループに対する個人設定を取得

PATCH  /api/groups/{group_id}/settings
       グループに対する個人設定を更新
```

---

## 5. UI/UX 設計
***絵文字は使わずにbootstrapなどのアイコンを利用してください。CSSはtop画面を参考に。他のcssとの干渉に注意。基本的にiPhone SEで正常に反映されれば良い．***
### 5.1 グループダッシュボード

**レイアウト**:
```
┌─────────────────────────────────────────────────────┐
│ 🏌️ 大学ゴルフ部                    👥 15人 ⚙️設定 │
├─────────────────────────────────────────────────────┤
│                                                     │
│ [フィード] [ランキング] [比較] [メンバー]          │
│                                                     │
├─────────────────────────────────────────────────────┤
│                                                     │
│  📊 今週のハイライト                                │
│  ┌─────────────────────────────────────────────┐   │
│  │ 🏆 今週のMVP: 山田太郎さん                     │   │
│  │    SG Total +3.2 (5ラウンド)                  │   │
│  └─────────────────────────────────────────────┘   │
│                                                     │
│  📰 最近のアクティビティ                            │
│  ┌─────────────────────────────────────────────┐   │
│  │ 👤 佐藤花子さんがラウンドを共有しました         │   │
│  │    ○○CC 85打 (+13) SG Total -1.5              │   │
│  │    💬 3  👍 5                   2時間前        │   │
│  ├─────────────────────────────────────────────┤   │
│  │ 👤 鈴木一郎さんが日誌を投稿しました             │   │
│  │    練習: 90分 (100球) 強度: ★★★★☆              │   │
│  │    💬 1  👍 3                   5時間前        │   │
│  └─────────────────────────────────────────────┘   │
│                                                     │
└─────────────────────────────────────────────────────┘
```

### 5.2 ランキング画面

**レイアウト**:
```
┌─────────────────────────────────────────────────────┐
│ 🏆 ランキング                                        │
├─────────────────────────────────────────────────────┤
│                                                     │
│ [SG Total] [スコア] [Off Tee] [Approach] [Putting] │
│                                                     │
│ 期間: [週間▾] [月間] [年間] [全期間]               │
│                                                     │
├─────────────────────────────────────────────────────┤
│                                                     │
│ 順位  ユーザー      値      サンプル  変動         │
│ ────────────────────────────────────────           │
│ 🥇 1   山田太郎    +2.5     10R      ↑ 2          │
│ 🥈 2   佐藤花子    +1.8      8R      ↓ 1          │
│ 🥉 3   鈴木一郎    +0.9     12R      -             │
│  4     田中次郎    -0.5      6R      ↑ 3          │
│  5     高橋三郎    -1.2      7R      ↓ 1          │
│                                                     │
│ ※最小サンプル数: 3ラウンド                         │
│                                                     │
└─────────────────────────────────────────────────────┘
```

### 5.3 比較画面

**レイアウト**:
```
┌─────────────────────────────────────────────────────┐
│ 📊 メンバー比較                                      │
├─────────────────────────────────────────────────────┤
│                                                     │
│ 比較メンバー: [山田太郎▾] [佐藤花子▾] [+追加]      │
│ 期間: [直近1ヶ月▾]                                  │
│                                                     │
├─────────────────────────────────────────────────────┤
│                                                     │
│  📈 SG統計比較                                      │
│  ┌─────────────────────────────────────────────┐   │
│  │                                               │   │
│  │         山田太郎 ──── 佐藤花子 ────           │   │
│  │   +3                                          │   │
│  │   +2      ●                                   │   │
│  │   +1         ╲         ●                      │   │
│  │    0            ╲    ╱                        │   │
│  │   -1               ╳                          │   │
│  │   -2            ╱    ╲                        │   │
│  │       100y  150y  200y  250y  300y+          │   │
│  │                                               │   │
│  └─────────────────────────────────────────────┘   │
│                                                     │
│  📊 レーダーチャート                                │
│  ┌─────────────────────────────────────────────┐   │
│  │            Off Tee                            │   │
│  │               ●─●                             │   │
│  │              /   ╲                            │   │
│  │   Putting  ●     ● Approach                  │   │
│  │              ╲   /                            │   │
│  │               ●─●                             │   │
│  │           Around Green                        │   │
│  └─────────────────────────────────────────────┘   │
│                                                     │
└─────────────────────────────────────────────────────┘
```

### 5.4 モバイル対応

- レスポンシブデザイン
- タッチ操作最適化
- 重要情報を上部に配置
- スワイプジェスチャーでタブ切り替え

---

## 6. 実装優先順位

### Phase 1: 基本共有機能（最優先）
1. ✅ グループ作成・管理（既存）
2. **ラウンド共有機能**
   - `GroupSharedContent`モデル作成
   - 共有APIエンドポイント実装
   - フィード表示UI
3. **基本的なアクティビティフィード**
   - `GroupActivity`モデル作成
   - アクティビティ一覧API
   - フィード画面

### Phase 2: ランキング機能
4. **ランキング計算システム**
   - `GroupRanking`モデル作成
   - ランキング計算ロジック
   - バッチ処理（毎日更新）
5. **ランキング表示UI**
   - SG Total, スコア, 活動量ランキング
   - 期間切り替え
   - ランキングAPI

### Phase 3: 比較機能
6. **SG統計比較**
   - 比較API実装
   - グラフ表示（Chart.js / Recharts）
   - メンバー選択UI
7. **ラウンド成績比較**
   - レーダーチャート
   - テーブル比較

### Phase 4: インタラクション機能
8. **コメント機能**
   - `GroupComment`モデル
   - コメントAPI
   - コメント表示UI
9. **いいね機能**
   - `GroupLike`モデル
   - いいねAPI
   - いいねボタン

### Phase 5: 高度な機能
10. **日誌・トレーニング共有**
    - 日誌共有API
    - トレーニング記録表示
11. **詳細な比較分析**
    - 練習量比較
    - トレーニング量比較
12. **通知機能**
    - グループアクティビティ通知
    - ランキング変動通知

---

## 7. 技術的考慮事項

### 7.1 パフォーマンス

**キャッシング戦略**:
- ランキングデータ: Redis / Firestoreキャッシュ（1日）
- ユーザー統計: 計算結果をFirestoreに保存
- アクティビティフィード: ページネーション（20件/ページ）

**インデックス設計**:
```javascript
// Firestore インデックス
dev_group_shared_content: {
  group_id + shared_at (desc)
  group_id + content_type + shared_at (desc)
  group_id + user_id + shared_at (desc)
}

dev_group_rankings: {
  group_id + category + period
  group_id + period + updated_at (desc)
}

dev_group_activities: {
  group_id + created_at (desc)
}
```

### 7.2 データ整合性

**トランザクション処理**:
- いいね数の更新: Firestoreトランザクション
- コメント数の更新: Firestoreトランザクション
- ランキング計算: バッチ処理で定期実行

**データ削除時の処理**:
- ラウンド削除 → 共有コンテンツも削除
- グループ退会 → 共有コンテンツの閲覧権限削除（データは残す）
- グループ削除 → 関連データ全削除（カスケード）

### 7.3 セキュリティ

**アクセス制御**:
- グループメンバーのみアクセス可能
- 管理者権限チェック（削除、設定変更）
- 個人データの可視性設定を尊重

**Firestore セキュリティルール例**:
```javascript
match /dev_group_shared_content/{contentId} {
  allow read: if isGroupMember(resource.data.group_id);
  allow create: if isGroupMember(request.resource.data.group_id);
  allow delete: if request.auth.uid == resource.data.user_id 
                || isGroupAdmin(resource.data.group_id);
}

function isGroupMember(groupId) {
  return exists(/databases/$(database)/documents/dev_group_memberships/$(groupId + '_' + request.auth.uid));
}

function isGroupAdmin(groupId) {
  let membership = get(/databases/$(database)/documents/dev_group_memberships/$(groupId + '_' + request.auth.uid));
  return membership.data.role == 'admin';
}
```

### 7.4 スケーラビリティ

**想定規模**:
- 1グループあたり: 10〜100人
- 1ユーザーあたり: 1〜5グループ参加
- 共有コンテンツ: 1グループあたり月100〜1000件

**最適化戦略**:
- ランキング: 事前計算して保存
- フィード: ページネーション + 無限スクロール
- 比較グラフ: クライアントサイドレンダリング（データのみ送信）

---

## 8. テスト戦略

### 8.1 単体テスト
- リポジトリ層のCRUD操作
- ランキング計算ロジック
- SG統計集計ロジック

### 8.2 統合テスト
- API エンドポイント
- 権限チェック
- データ整合性

### 8.3 E2Eテスト
- グループ作成からメンバー招待
- ラウンド共有からフィード表示
- ランキング表示

---

## 9. 今後の拡張案

### 9.1 チャレンジ機能
- グループ内でチャレンジを作成（例: 今月のSG合計競争）
- 期間限定の目標設定
- 達成バッジの付与

### 9.2 コーチング機能
- 管理者がメンバーにフィードバック
- 練習メニューの提案
- 個別メッセージング

### 9.3 リーグ機能
- 複数グループでリーグ戦
- 対抗戦の結果管理
- リーグランキング

### 9.4 データエクスポート
- グループ統計のCSVエクスポート
- レポート生成（PDF）
- グラフ画像のダウンロード

---

## 10. まとめ

本仕様書は、SG Trackerのグループ機能を**ゴルフの練習・トレーニング・競技を仲間と共有・比較・切磋琢磨できるソーシャル機能**として拡張するための設計書です。

**主要な価値提供**:
1. **モチベーション向上**: ランキングや比較で競争意識を刺激
2. **知見の共有**: 他メンバーの練習方法やトレーニングを参考にできる
3. **コミュニティ形成**: 同じ目標を持つ仲間とのつながり
4. **データに基づく成長**: 客観的な指標で自分の位置を把握

**実装の成功基準**:
- グループ参加率: 登録ユーザーの50%以上
- 共有率: ラウンド完了時の70%以上が共有
- エンゲージメント: 週1回以上のグループ画面訪問
- 定着率: グループ参加後3ヶ月の継続率80%以上
