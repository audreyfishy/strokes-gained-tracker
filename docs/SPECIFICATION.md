# SG Tracker 完全仕様書

**バージョン**: 3.0  
**最終更新**: 2025年11月29日  
**対象システム**: SG-Tracker-New（React + FastAPI + Firestore版）

---

## 目次

1. [プロジェクト概要](#1-プロジェクト概要)
2. [システムアーキテクチャ](#2-システムアーキテクチャ)
3. [データベース設計](#3-データベース設計)
4. [認証・認可](#4-認証認可)
5. [機能仕様](#5-機能仕様)
6. [ストロークスゲインド（SG）計算仕様](#6-ストロークスゲインドsg計算仕様)
7. [API仕様](#7-api仕様)
8. [フロントエンド仕様](#8-フロントエンド仕様)
9. [グループ機能仕様](#9-グループ機能仕様)
10. [データインポート仕様](#10-データインポート仕様)
11. [非機能要件](#11-非機能要件)
12. [開発・運用ガイド](#12-開発運用ガイド)

---

## 1. プロジェクト概要

### 1.1 プロジェクト名
**SG Tracker（ストロークスゲインド・トラッカー）**

### 1.2 目的
ゴルフのショット分析と練習管理を行うWebアプリケーション。ストロークスゲインド（SG）理論に基づいた詳細な統計分析により、プレーヤーのパフォーマンスを可視化し、改善ポイントを明確化する。

### 1.3 想定利用者
- ゴルフプレーヤー（アマチュア〜セミプロ）
- ゴルフコーチ
- 部活動でゴルフに取り組む学生
- ゴルフの統計分析に興味がある方

### 1.4 デバイス要件
- **プライマリデバイス**: スマートフォン（横幅375px想定、iPhone SE基準）
- **対応ブラウザ**: Chrome, Safari（iOS含む）
- **PWA対応**: オフライン機能、ホーム画面追加可能

### 1.5 本番環境URL
| サービス | URL |
|---------|-----|
| フロントエンド | https://sg-tracker-prod.web.app |
| バックエンドAPI | https://sg-tracker-backend-69754657343.asia-northeast1.run.app |
| ヘルスチェック | /health |
| APIドキュメント | /api/docs |

---

## 2. システムアーキテクチャ

### 2.1 技術スタック

#### バックエンド
| 技術 | バージョン | 用途 |
|-----|----------|------|
| Python | 3.11+ | 実行環境 |
| FastAPI | 0.109+ | Webフレームワーク |
| Pydantic | 2.5+ | データバリデーション |
| Firebase Admin SDK | 最新 | Firestore操作・認証検証 |
| Uvicorn | 最新 | ASGIサーバー |

#### フロントエンド
| 技術 | バージョン | 用途 |
|-----|----------|------|
| React | 18.2+ | UIライブラリ |
| TypeScript | 5.3+ | 型安全な開発 |
| Vite | 5.0+ | ビルドツール |
| Tailwind CSS | 3.4+ | スタイリング |
| Chart.js | 4.x | グラフ描画 |
| react-chartjs-2 | 最新 | Chart.js React統合 |
| Axios | 最新 | HTTP通信 |

#### インフラストラクチャ
| サービス | 用途 |
|---------|------|
| Google Cloud Firestore | NoSQLデータベース |
| Firebase Authentication | ユーザー認証 |
| Firebase Hosting | フロントエンドホスティング |
| Cloud Run | バックエンドコンテナ実行 |
| GitHub Actions | CI/CD（将来） |

### 2.2 ディレクトリ構造

```
SG-Tracker-New/
├── backend/                    # FastAPI バックエンド
│   ├── app/
│   │   ├── main.py            # FastAPI エントリーポイント
│   │   ├── config.py          # 設定管理
│   │   ├── dependencies.py    # 依存性注入
│   │   ├── core/              # 認証・例外処理
│   │   │   ├── auth.py        # Firebase認証
│   │   │   └── exceptions.py  # カスタム例外
│   │   ├── models/            # Pydantic モデル
│   │   │   ├── users.py       # ユーザー
│   │   │   ├── rounds.py      # ラウンド・ショット
│   │   │   ├── journals.py    # 日誌
│   │   │   ├── courses.py     # コース
│   │   │   ├── groups.py      # グループ
│   │   │   ├── training.py    # トレーニング
│   │   │   └── stats.py       # 統計
│   │   ├── routers/           # APIエンドポイント
│   │   │   ├── auth.py        # 認証
│   │   │   ├── users.py       # ユーザー管理
│   │   │   ├── rounds.py      # ラウンド管理
│   │   │   ├── shots_batch.py # ショットバッチ操作
│   │   │   ├── journals.py    # 日誌管理
│   │   │   ├── courses.py     # コース管理
│   │   │   ├── groups.py      # グループ管理
│   │   │   ├── training.py    # トレーニング管理
│   │   │   └── admin.py       # 管理者機能
│   │   ├── repositories/      # データアクセス層
│   │   ├── services/          # ビジネスロジック
│   │   │   └── strokes_gained.py  # SG計算
│   │   └── utils/             # ユーティリティ
│   ├── data/                  # 静的データ
│   │   ├── sg_reference_data.json    # SG参照データ
│   │   ├── pga_sg_leaders.json       # PGA統計
│   │   └── courses.json              # コースデータ
│   ├── scripts/               # 管理スクリプト
│   ├── tests/                 # テストコード
│   ├── requirements.txt
│   └── Dockerfile
│
├── frontend/                  # React フロントエンド
│   ├── src/
│   │   ├── main.tsx          # エントリーポイント
│   │   ├── App.tsx           # ルートコンポーネント
│   │   ├── api/              # APIクライアント
│   │   ├── components/       # 共通コンポーネント
│   │   ├── contexts/         # Reactコンテキスト
│   │   ├── pages/            # ページコンポーネント
│   │   │   ├── Home.tsx
│   │   │   ├── Shots.tsx     # ショット入力
│   │   │   ├── Rounds.tsx    # ラウンド一覧
│   │   │   ├── Stats.tsx     # 統計
│   │   │   ├── Groups.tsx    # グループ
│   │   │   └── ...
│   │   ├── types/            # TypeScript型定義
│   │   └── utils/            # ユーティリティ
│   ├── public/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   └── tailwind.config.js
│
├── shared/                   # 共有リソース
│   └── firestore.indexes.json
│
├── docs/                     # ドキュメント
│   └── SPECIFICATION.md     # この仕様書
│
└── SGデータ/                 # Excelインポート用（.gitignore）
```

---

## 3. データベース設計

### 3.1 概要
- **データベース**: Google Cloud Firestore
- **環境分離**: コレクション名のプレフィックスで分離（`dev_`, `prod_`）
- **タイムスタンプ**: UTC、ISO8601形式

### 3.2 コレクション一覧

| コレクション名 | 説明 | 主キー |
|--------------|------|--------|
| `users` | ユーザーアカウント | Firebase UID |
| `rounds` | ラウンド記録 | 自動生成ID |
| `round_holes` | ホール別スコア | 自動生成ID |
| `shots` | ショット詳細 | 自動生成ID |
| `journals` | 練習日誌 | 自動生成ID |
| `courses` | ゴルフ場マスタ | 自動生成ID |
| `groups` | 比較グループ | 自動生成ID |
| `group_memberships` | グループメンバー | 自動生成ID |
| `group_shared_content` | 共有コンテンツ | 自動生成ID |
| `group_activities` | アクティビティ | 自動生成ID |
| `group_rankings` | ランキング | 自動生成ID |
| `group_comments` | コメント | 自動生成ID |
| `group_likes` | いいね | 自動生成ID |
| `user_goals` | ユーザー目標 | 自動生成ID |
| `training_records` | トレーニング記録 | 自動生成ID |

### 3.3 コレクション詳細

#### 3.3.1 users
```typescript
interface User {
  uid: string;                    // Firebase UID（ドキュメントID）
  email: string;                  // メールアドレス
  display_name: string;           // 表示名
  photo_url?: string;             // プロフィール画像URL
  role: 'admin' | 'member';       // 役割
  club_preference: string[];      // クラブプリセット
  created_at: Timestamp;          // 作成日時
  last_login_at?: Timestamp;      // 最終ログイン
  requires_password_change?: boolean;  // パスワード変更要求
}
```

#### 3.3.2 rounds
```typescript
interface Round {
  id: string;                     // ドキュメントID
  user_id: string;                // ユーザーID（外部キー）
  course_id?: string;             // コースID
  course_name?: string;           // コース名（検索用）
  round_name: string;             // ラウンド名
  played_at: Timestamp;           // プレー日
  total_strokes: number;          // 総打数
  to_par?: number;                // 対パー
  putts?: number;                 // パット数
  fairways_hit?: number;          // フェアウェイキープ数
  holes_played: number;           // プレーホール数（デフォルト18）
  
  // SG値（4カテゴリ + 合計）
  sg_total?: number;
  sg_off_tee?: number;
  sg_approach?: number;
  sg_around_green?: number;
  sg_putting?: number;
  
  // ハンディキャップ計算用
  course_rating?: number;
  slope_rating?: number;
  course_par?: number;
  tee_name?: string;
  adjusted_gross_score?: number;
  
  // 設定
  visibility: 'public' | 'unlisted' | 'private';
  include_in_stats: boolean;      // 統計対象フラグ
  status: 'draft' | 'completed';  // ステータス
  
  // ループ情報（3コース以上対応）
  first_loop_id?: string;
  second_loop_id?: string;
  tee_id?: string;
  
  created_at: Timestamp;
  updated_at: Timestamp;
}
```

#### 3.3.3 shots
```typescript
interface Shot {
  id: string;                     // ドキュメントID
  round_id: string;               // ラウンドID（外部キー）
  user_id: string;                // ユーザーID（検索高速化用、冗長）
  hole_number: number;            // ホール番号（1-18）
  shot_number: number;            // ショット番号（1, 2, 3...）
  club: string;                   // 使用クラブ
  distance_remaining: number;     // 残り距離（ヤード、グリーン上はft）
  lie: string;                    // ライ状況
  penalty?: string;               // ペナルティ（"OB x1"等）
  holed: boolean;                 // ホールアウトフラグ
  sg_value: number;               // SG値
  
  // ボール位置情報（オプション）
  ball_position?: {
    isToPin: boolean;             // true: ピン方向、false: ターゲット方向
    angle?: number;               // ピンに対する角度（-180〜180度）
    offset?: number;              // ターゲットに対するオフセット（-70〜70yd）
  };
  
  created_at: Timestamp;
}
```

**ライ（lie）の種類**:
| 値 | 説明 | 距離単位 |
|----|------|---------|
| `Tee` | ティーイングエリア | ヤード |
| `Fairway` | フェアウェイ | ヤード |
| `Rough` | ラフ | ヤード |
| `Sand` | バンカー | ヤード |
| `Recovery` | トラブルショット | ヤード |
| `Green` | グリーン上 | **フィート** |

#### 3.3.4 round_holes
```typescript
interface RoundHole {
  id: string;
  round_id: string;
  hole_number: number;            // 1-18
  par: number;                    // 3-6
  yardage?: number;               // ヤーデージ
  strokes?: number;               // 打数
  putts?: number;                 // パット数
  fairway_hit?: boolean;          // フェアウェイキープ
  green_in_regulation?: boolean;  // パーオン
}
```

#### 3.3.5 journals
```typescript
interface JournalEntry {
  id: string;
  user_id: string;
  entry_date: string;             // "YYYY-MM-DD"形式
  
  // 睡眠・体調
  sleep_start?: string;           // 就寝時刻 "HH:MM"
  wake_time?: string;             // 起床時刻 "HH:MM"
  fatigue_level?: number;         // 疲労度（1-5）
  body_notes?: string;            // 体調メモ
  
  // 打球練習
  did_practice: boolean;
  practice_minutes?: number;
  practice_balls?: number;
  practice_content?: string;
  practice_intensity?: number;    // 1-5
  
  // パッティング練習
  did_putting: boolean;
  putting_minutes?: number;
  putting_content?: string;
  putting_intensity?: number;     // 1-5
  
  // ラウンド
  did_round: boolean;
  round_holes?: number;
  round_category?: 'club_activity' | 'tournament_practice' | 'tournament' | 'private';
  round_intensity?: number;       // 1-5
  match_self_rating?: number;     // 試合自己評価（1-5）
  
  // トレーニング
  did_morning_training: boolean;
  morning_training_type?: string[];  // ['tpi', '4km_run', 'other']
  did_other_training: boolean;
  other_training_minutes?: number;
  other_training_goals?: string[];   // ['muscle_hypertrophy', 'max_strength', ...]
  other_training_intensity?: number;
  other_training_details?: string;
  
  // ゴルフコンディション
  golf_condition?: number;        // 1-5
  
  // 設定
  visibility: 'public' | 'unlisted' | 'private';
  
  created_at: Timestamp;
  updated_at: Timestamp;
}
```

#### 3.3.6 courses
```typescript
interface Course {
  id: string;
  name: string;                   // コース名
  short_name?: string;            // 略称
  gora_course_id?: string;        // 楽天GORA ID
  prefecture?: string;            // 都道府県
  address?: string;               // 住所
  phone_number?: string;          // 電話番号
  
  // ループ（OUT/IN等）
  loops: CourseLoop[];
}

interface CourseLoop {
  id: string;
  name: string;                   // "OUTコース", "筑波コース"等
  short_name?: string;
  order: number;                  // 表示順
  holes_expected: number;         // ホール数（通常9）
  
  // ティー設定
  tees: CourseLoopTee[];
  
  // ホール情報
  holes: CourseHole[];
}

interface CourseLoopTee {
  id: string;
  name: string;                   // "Regular", "Black"等
  color?: string;                 // カラーコード
  rating?: number;                // コースレート
  slope?: number;                 // スロープレート
  order: number;
  
  // ホール別ヤーデージ
  yardages: { hole_number: number; yardage: number }[];
}

interface CourseHole {
  number: number;                 // 1-9
  par: number;                    // 3-6
  yardage?: number;               // 基準ヤーデージ
}
```

### 3.4 インデックス設計

```javascript
// firestore.indexes.json
{
  "indexes": [
    // ラウンド検索
    { "collectionGroup": "rounds", "fields": [
      { "fieldPath": "user_id", "order": "ASCENDING" },
      { "fieldPath": "played_at", "order": "DESCENDING" }
    ]},
    
    // ショット検索
    { "collectionGroup": "shots", "fields": [
      { "fieldPath": "round_id", "order": "ASCENDING" },
      { "fieldPath": "hole_number", "order": "ASCENDING" },
      { "fieldPath": "shot_number", "order": "ASCENDING" }
    ]},
    
    // 日誌検索
    { "collectionGroup": "journals", "fields": [
      { "fieldPath": "user_id", "order": "ASCENDING" },
      { "fieldPath": "entry_date", "order": "DESCENDING" }
    ]},
    
    // グループ共有コンテンツ
    { "collectionGroup": "group_shared_content", "fields": [
      { "fieldPath": "group_id", "order": "ASCENDING" },
      { "fieldPath": "shared_at", "order": "DESCENDING" }
    ]}
  ]
}
```

### 3.5 リレーションシップ

```
users (1) ────< (N) rounds
              │
              ├───< (N) journals
              │
              └───< (N) group_memberships

rounds (1) ────< (N) shots
           │
           └───< (N) round_holes

groups (1) ────< (N) group_memberships
           │
           ├───< (N) group_shared_content
           │
           ├───< (N) group_activities
           │
           └───< (N) group_rankings
```

---

## 4. 認証・認可

### 4.1 認証方式

#### 4.1.1 Google OAuth認証（推奨）
- Firebase Authentication経由
- Googleアカウントによるシングルサインオン
- 初回ログイン時に自動ユーザー登録

#### 4.1.2 メール/パスワード認証
- Firebase Authentication経由
- 管理者によるアカウント作成（Excelインポート時）
- 初回ログイン時のパスワード変更強制

### 4.2 認可レベル

| ロール | 説明 | 権限 |
|-------|------|------|
| `admin` | 管理者 | 全機能アクセス、ユーザー管理、データインポート |
| `member` | 一般ユーザー | 自身のデータ管理、グループ参加 |

### 4.3 APIトークン

- **形式**: Firebase IDトークン（JWT）
- **ヘッダー**: `Authorization: Bearer <token>`
- **有効期限**: 1時間（Firebase自動リフレッシュ）

### 4.4 データアクセス制御

```python
# バックエンド実装例
async def get_current_user_id(request: Request) -> str:
    """Firebaseトークンを検証してユーザーIDを取得"""
    token = extract_token(request)
    decoded = auth.verify_id_token(token)
    return decoded['uid']

# ラウンドアクセス時の権限チェック
if round_data.user_id != current_user_id:
    raise ForbiddenException("このラウンドにアクセスする権限がありません")
```

---

## 5. 機能仕様

### 5.1 機能一覧

| カテゴリ | 機能 | 説明 |
|---------|------|------|
| 認証 | ログイン | Google OAuth / メール認証 |
| ホーム | ダッシュボード | クイックアクション、最近のラウンド |
| ラウンド | ラウンド作成 | コース選択、基本情報入力 |
| ラウンド | ショット入力 | PWA対応のショット記録UI |
| ラウンド | ラウンド一覧 | 履歴表示、フィルタ、検索 |
| 統計 | SG統計 | 4カテゴリのSG分析 |
| 統計 | ハンディキャップ | USGA方式のHDCP計算 |
| 日誌 | 練習日誌 | 練習・トレーニング記録 |
| グループ | グループ管理 | 作成、招待、メンバー管理 |
| グループ | ランキング | 8カテゴリ×4期間 |
| グループ | 比較 | メンバー間のSG比較 |
| 管理 | データインポート | Excel一括取り込み |
| 管理 | ユーザー管理 | アカウント作成・編集 |

### 5.2 ホーム機能

#### 5.2.1 ダッシュボード表示内容
- クイックアクションボタン
  - 新規ラウンド作成
  - 統計確認
  - 日誌作成
- クラブプリセット編集
- 最近のラウンド履歴（直近5件）
- SG概要グラフ

#### 5.2.2 クラブプリセット
```typescript
// デフォルトクラブリスト
const DEFAULT_CLUBS = [
  'DW', '3W', '5W', '7W', 'UT',
  '4I', '5I', '6I', '7I', '8I', '9I',
  'PW', 'AW', 'SW', 'LW', 'PT'
];

// ユーザー設定として保存
interface UserClubPreference {
  user_id: string;
  clubs: string[];
  updated_at: Timestamp;
}
```

### 5.3 ラウンド管理

#### 5.3.1 ラウンド作成フロー
1. **コース選択**
   - キーワード検索
   - コース候補から選択
   
2. **ループ（コース）選択**
   - 前半コース（OUT/筑波等）
   - 後半コース（IN/日光等）
   - 3コース以上にも対応

3. **ティー選択**
   - Regular, Black, Gold等
   - コースレート・スロープレート自動設定

4. **基本情報入力**
   - プレー日
   - ラウンド名（自動生成可）

5. **ホール情報設定**
   - パー設定（コースから自動）
   - ヤーデージ設定

#### 5.3.2 ショット入力UI（Shots.tsx）

**画面構成**:
```
┌─────────────────────────────────────┐
│ ヘッダー: コース名、ステータス       │
├─────────────────────────────────────┤
│ ホールカルーセル: 1-18選択           │
├─────────────────────────────────────┤
│ ホール情報: Par, Yardage, 現在打数   │
├─────────────────────────────────────┤
│ ショット履歴: 過去ショット一覧       │
├─────────────────────────────────────┤
│ 入力フォーム:                        │
│  - クラブ選択（プリセットから）      │
│  - 距離入力（数字パッド）           │
│  - ライ選択                          │
│  - ボール位置（角度/オフセット）    │
│  - ペナルティ                        │
├─────────────────────────────────────┤
│ アクションボタン: 登録/一時保存      │
└─────────────────────────────────────┘
```

**ショット入力フィールド**:
| フィールド | 必須 | 説明 |
|-----------|------|------|
| クラブ | ○ | プリセットから選択 |
| 距離 | ○ | 残り距離（ヤード/フィート） |
| ライ | ○ | Tee/Fairway/Rough/Sand/Recovery/Green |
| ボール位置 | - | ピン角度 or ターゲットオフセット |
| ペナルティ | - | OB/池/アンプレ等 |

**ボール位置入力の2モード**:

1. **ピンモード** (`isToPin: true`)
   - 円形図による角度選択
   - -180°〜180°（12時方向が0°）
   - グリーン周り・アプローチ用

2. **ターゲットモード** (`isToPin: false`)
   - 水平スライダーによるオフセット
   - -70yd〜+70yd（左マイナス、右プラス）
   - ティーショット・レイアップ用

**モード自動選択ルール**:
```typescript
// Par Nのホールで、N-3打目まではターゲットモード
const shouldUseTargetMode = shotNumber <= (par - 3);
// 例: Par4の1打目→ターゲット、2打目以降→ピン
// 例: Par5の1,2打目→ターゲット、3打目以降→ピン
```

### 5.4 統計機能

#### 5.4.1 SG統計表示
- **レーダーチャート**: 4カテゴリのバランス可視化
- **推移グラフ**: 時系列でのSG変動
- **距離別テーブル**: 距離帯ごとのパフォーマンス
- **PGA比較**: トッププロとの差分表示

#### 5.4.2 フィルタ機能
| フィルタ | 説明 |
|---------|------|
| 期間 | 開始日〜終了日 |
| ラウンド数 | 直近N件 |
| コース | 特定コースのみ |
| ライ | 特定ライのみ |

#### 5.4.3 ハンディキャップ算出
- **方式**: USGA方式準拠
- **計算式**: `(調整後スコア - コースレート) × (113 / スロープレート)`
- **採用**: 直近20ラウンドの上位8スコア平均

### 5.5 日誌機能

#### 5.5.1 記録項目

**体調管理**:
- 就寝時刻・起床時刻
- 疲労度（1-5）
- 体調メモ

**練習記録**:
- 打球練習: 時間、球数、内容、強度
- パッティング: 時間、内容、強度

**ラウンド記録**:
- ホール数
- カテゴリ（部活/大会練習/大会/プライベート）
- 強度、自己評価

**トレーニング記録**:
- 朝トレーニング: TPI/4km走/その他
- その他トレーニング: 時間、目標、強度、詳細

**トレーニング目標選択肢**:
```typescript
const TRAINING_GOALS = [
  { value: 'muscle_hypertrophy', label: '筋肥大' },
  { value: 'max_strength', label: '最大筋力の向上' },
  { value: 'aerobic_endurance', label: '有酸素持久力の向上' },
  { value: 'muscular_endurance', label: '筋持久力の向上' },
  { value: 'power_speed', label: '瞬発力・スピードの向上' },
  { value: 'flexibility_mobility', label: '柔軟性・可動性の向上' }
];
```

---

## 6. ストロークスゲインド（SG）計算仕様

### 6.1 概要

ストロークスゲインド（SG）は、各ショットの価値を「期待打数」との差分で数値化する指標。PGAツアー基準のベンチマークデータを使用。

### 6.2 計算式

```
SG = (開始地点の期待打数) - (終了地点の期待打数) - 1
```

- **開始地点**: 現在のショット位置（ライ + 距離）
- **終了地点**: 次のショット位置（または ホールアウト時は0）
- **-1**: 実際に打った1打分

### 6.3 期待打数（Expected Strokes）

参照データ: `backend/data/sg_reference_data.json`

```json
[
  { "distance": 100, "lie": "fairway", "expected_strokes": 2.80 },
  { "distance": 150, "lie": "fairway", "expected_strokes": 2.92 },
  { "distance": 200, "lie": "fairway", "expected_strokes": 3.15 },
  { "distance": 10, "lie": "green", "expected_strokes": 1.63 },
  { "distance": 20, "lie": "green", "expected_strokes": 1.91 },
  ...
]
```

**距離単位の重要な違い**:
| ライ | 距離単位 |
|-----|---------|
| Tee, Fairway, Rough, Sand, Recovery | **ヤード** |
| Green | **フィート** |

### 6.4 SGカテゴリ分類

| カテゴリ | 対象ショット |
|---------|-------------|
| SG: Off the Tee | ティーショット（Par4, Par5） |
| SG: Approach | 100ヤード以上のショット（ティー除く） |
| SG: Around the Green | 100ヤード未満、グリーン外からのショット |
| SG: Putting | グリーン上からのショット |

### 6.5 計算実装

```python
# backend/app/services/strokes_gained.py

def calculate_shot_sg(
    hole_number: int,
    stroke_number: int,
    current_distance: float,
    current_lie: str,
    next_distance: float,
    next_lie: str,
    holed: bool = False,
    penalty: str = ""
) -> dict:
    """
    単一ショットのSG値を計算
    
    Returns:
        {
            "sg_total": float,
            "sg_category": str,  # "off_tee", "approach", "around_green", "putting"
            "expected_start": float,
            "expected_end": float
        }
    """
    # ペナルティがある場合は固定値
    if penalty:
        penalty_count = extract_penalty_count(penalty)
        return {"sg_total": -1.0 * penalty_count, ...}
    
    # 期待打数を取得
    expected_start = get_expected_strokes(current_distance, current_lie)
    expected_end = 0 if holed else get_expected_strokes(next_distance, next_lie)
    
    # SG計算
    sg_value = expected_start - expected_end - 1.0
    
    # カテゴリ判定
    category = determine_sg_category(current_lie, current_distance, stroke_number)
    
    return {
        "sg_total": sg_value,
        "sg_category": category,
        "expected_start": expected_start,
        "expected_end": expected_end
    }
```

### 6.6 フロントエンド計算

```typescript
// frontend/src/pages/Shots.tsx

const calculateLocalSG = (
  startDistance: number,
  startLie: string,
  endDistance: number,
  endLie: string,
  holed: boolean,
  penaltyCount: number
): number => {
  // ペナルティ処理
  if (penaltyCount > 0) {
    return -1.0 * penaltyCount;
  }

  // 期待打数取得（参照データから）
  const expectedStart = getExpectedStrokes(startDistance, startLie);
  const expectedEnd = holed || endDistance <= 0 ? 0 : getExpectedStrokes(endDistance, endLie);

  // SG計算
  return expectedStart - expectedEnd - 1.0;
};
```

### 6.7 ラウンド全体のSG集計

```python
def calculate_round_sg(round_id: str) -> dict:
    """ラウンド全体のSG統計を計算"""
    shots = get_shots_for_round(round_id)
    
    sg_totals = {
        "sg_total": 0,
        "sg_off_tee": 0,
        "sg_approach": 0,
        "sg_around_green": 0,
        "sg_putting": 0
    }
    
    for shot in shots:
        sg_totals["sg_total"] += shot.sg_value
        sg_totals[f"sg_{shot.category}"] += shot.sg_value
    
    return sg_totals
```

---

## 7. API仕様

### 7.1 エンドポイント一覧

#### 認証
| メソッド | パス | 説明 |
|---------|------|------|
| POST | `/api/v1/auth/signup` | ユーザー登録 |
| POST | `/api/v1/auth/login` | ログイン |
| POST | `/api/v1/auth/logout` | ログアウト |
| GET | `/api/v1/auth/me` | 現在のユーザー情報 |

#### ユーザー
| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/v1/users/me` | プロフィール取得 |
| PATCH | `/api/v1/users/me` | プロフィール更新 |
| GET | `/api/v1/users/me/club-preferences` | クラブ設定取得 |
| PUT | `/api/v1/users/me/club-preferences` | クラブ設定更新 |

#### ラウンド
| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/v1/rounds` | ラウンド一覧 |
| POST | `/api/v1/rounds` | ラウンド作成 |
| GET | `/api/v1/rounds/{round_id}` | ラウンド詳細 |
| PUT | `/api/v1/rounds/{round_id}` | ラウンド更新 |
| DELETE | `/api/v1/rounds/{round_id}` | ラウンド削除 |
| POST | `/api/v1/rounds/{round_id}/complete` | ラウンド完了 |
| POST | `/api/v1/rounds/{round_id}/uncomplete` | 完了解除 |

#### ショット（バッチ対応）
| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/v1/rounds/{round_id}/shots/batch` | 全ショット取得 |
| POST | `/api/v1/rounds/{round_id}/shots/batch` | 全ショット保存 |
| GET | `/api/v1/rounds/{round_id}/holes/{hole}/shots/batch` | ホール別ショット |

#### 日誌
| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/v1/journals` | 日誌一覧 |
| POST | `/api/v1/journals` | 日誌作成 |
| GET | `/api/v1/journals/{date}` | 日誌取得（日付指定） |
| PUT | `/api/v1/journals/{id}` | 日誌更新 |
| DELETE | `/api/v1/journals/{id}` | 日誌削除 |

#### コース
| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/v1/courses/search` | コース検索 |
| GET | `/api/v1/courses/{course_id}` | コース詳細 |

#### グループ（27エンドポイント）
| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/v1/groups` | グループ一覧 |
| POST | `/api/v1/groups` | グループ作成 |
| POST | `/api/v1/groups/join` | グループ参加 |
| GET | `/api/v1/groups/{id}` | グループ詳細 |
| PATCH | `/api/v1/groups/{id}` | グループ更新 |
| DELETE | `/api/v1/groups/{id}` | グループ削除 |
| GET | `/api/v1/groups/{id}/members` | メンバー一覧 |
| ... | ... | （詳細は9章参照） |

#### 管理者
| メソッド | パス | 説明 |
|---------|------|------|
| POST | `/admin/import-excel` | Excelインポート |
| POST | `/admin/rounds/prune` | ラウンド削除 |
| GET | `/admin/download-users-xlsx` | ユーザーリストDL |

### 7.2 共通レスポンス形式

**成功時**:
```json
{
  "data": { ... },
  "message": "成功メッセージ"
}
```

**エラー時**:
```json
{
  "detail": "エラーメッセージ",
  "code": "ERROR_CODE"
}
```

**HTTPステータスコード**:
| コード | 意味 |
|-------|------|
| 200 | 成功 |
| 201 | 作成成功 |
| 400 | リクエスト不正 |
| 401 | 認証エラー |
| 403 | 権限エラー |
| 404 | リソース未発見 |
| 500 | サーバーエラー |

---

## 8. フロントエンド仕様

### 8.1 ページ構成

| パス | コンポーネント | 説明 |
|-----|---------------|------|
| `/` | Home | ダッシュボード |
| `/login` | Login | ログイン |
| `/signup` | SignUp | 新規登録 |
| `/rounds` | Rounds | ラウンド一覧 |
| `/rounds/new` | NewRound | ラウンド作成 |
| `/rounds/:id` | RoundDetail | ラウンド詳細 |
| `/rounds/:id/shots` | Shots | ショット入力 |
| `/rounds/:id/setup` | HoleSetup | ホール設定 |
| `/stats` | Stats | 統計 |
| `/handicap` | Handicap | ハンディキャップ |
| `/journals` | Journals | 日誌 |
| `/groups` | Groups | グループ一覧 |
| `/groups/:id` | GroupFeed | グループフィード |
| `/groups/:id/rankings` | GroupRankings | ランキング |
| `/groups/:id/compare` | GroupComparison | 比較 |
| `/training` | Training | トレーニング |
| `/admin` | AdminHome | 管理画面 |

### 8.2 状態管理

**認証状態**: `contexts/AuthContext.tsx`
```typescript
interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}
```

**ラウンド状態**: ローカルステート + LocalStorage
```typescript
// LocalStorageキー
const SHOTS_KEY = `shots_${roundId}`;
const SYNC_META_KEY = `shots_sync_meta_${roundId}`;

// データ構造
{
  shots: Shot[],
  timestamp: number  // 最終更新時刻
}
```

### 8.3 オフライン対応

1. **LocalStorage活用**
   - ショットデータの一時保存
   - オフライン時も入力継続可能

2. **同期フロー**
   ```
   ショット入力
   ↓
   LocalStorage保存
   ↓
   「一時保存」or「登録」ボタン
   ↓
   API送信（オンライン時）
   ↓
   LocalStorageクリア
   ```

3. **競合解決**
   - DBデータとLocalStorageの比較
   - 競合時はモーダルで選択肢提示

### 8.4 UIコンポーネント

**共通コンポーネント**:
- `Button`: 各種ボタン
- `Card`: カード型レイアウト
- `Modal`: モーダルダイアログ
- `Toast`: 通知表示
- `Spinner`: ローディング
- `NumPad`: 数字入力パッド

**チャート**:
- `RadarChart`: SG 4カテゴリ
- `LineChart`: SG推移
- `BarChart`: 距離別パフォーマンス

### 8.5 スタイリング

**Tailwind CSS設定**:
```javascript
// tailwind.config.js
module.exports = {
  content: ['./src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#0ea5e9',    // sky-500
        secondary: '#22c55e',  // green-500
        accent: '#f97316',     // orange-500
      },
    },
  },
};
```

**レスポンシブブレークポイント**:
| 名前 | サイズ | 対象 |
|-----|-------|------|
| sm | 640px | 小型スマホ |
| md | 768px | タブレット |
| lg | 1024px | デスクトップ |

---

## 9. グループ機能仕様

### 9.1 概要

グループ機能により、チームや部活動のメンバー間でデータを共有・比較・競争できる。

### 9.2 データモデル

#### SGComparisonGroup
```typescript
interface SGComparisonGroup {
  id: string;
  owner_id: string;           // 作成者
  name: string;               // グループ名
  description?: string;
  invite_token: string;       // 24文字のランダム文字列
  created_at: Timestamp;
}
```

#### GroupMembership
```typescript
interface GroupMembership {
  id: string;
  group_id: string;
  user_id: string;
  role: 'admin' | 'member';
  joined_at: Timestamp;
}
```

#### GroupSharedContent
```typescript
interface GroupSharedContent {
  id: string;
  group_id: string;
  user_id: string;
  content_type: 'round' | 'journal';
  content_id: string;
  title: string;
  description?: string;
  metadata: object;           // コンテンツ種別ごとの詳細
  like_count: number;
  comment_count: number;
  shared_at: Timestamp;
}
```

### 9.3 APIエンドポイント（27個）

#### グループ管理（10個）
| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/v1/groups` | 自分のグループ一覧 |
| POST | `/api/v1/groups` | グループ作成 |
| POST | `/api/v1/groups/join` | グループ参加 |
| GET | `/api/v1/groups/{id}` | グループ詳細 |
| PATCH | `/api/v1/groups/{id}` | グループ更新 |
| DELETE | `/api/v1/groups/{id}` | グループ削除 |
| GET | `/api/v1/groups/{id}/members` | メンバー一覧 |
| PATCH | `/api/v1/groups/{id}/members/{user_id}` | メンバー役割更新 |
| DELETE | `/api/v1/groups/{id}/members/{user_id}` | メンバー削除 |
| POST | `/api/v1/groups/{id}/regenerate-token` | トークン再生成 |

#### 共有機能（5個）
| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/v1/groups/{id}/shared-content` | 共有コンテンツ一覧 |
| POST | `/api/v1/groups/{id}/share/round/{round_id}` | ラウンド共有 |
| POST | `/api/v1/groups/{id}/share/journal/{journal_id}` | 日誌共有 |
| DELETE | `/api/v1/groups/{id}/share/{content_id}` | 共有解除 |
| GET | `/api/v1/groups/{id}/activity` | アクティビティ |

#### ランキング（3個）
| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/v1/groups/{id}/rankings` | 全ランキング |
| GET | `/api/v1/groups/{id}/rankings/{category}` | カテゴリ別 |
| POST | `/api/v1/groups/{id}/rankings/refresh` | 再計算 |

#### 比較機能（3個）
| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/v1/groups/{id}/compare/sg-stats` | SG統計比較 |
| GET | `/api/v1/groups/{id}/compare/rounds` | ラウンド比較 |
| GET | `/api/v1/groups/{id}/compare/activity` | 活動量比較 |

#### コメント・いいね（6個）
| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/v1/groups/{id}/content/{cid}/comments` | コメント一覧 |
| POST | `/api/v1/groups/{id}/content/{cid}/comments` | コメント投稿 |
| DELETE | `/api/v1/groups/{id}/content/{cid}/comments/{comment_id}` | コメント削除 |
| GET | `/api/v1/groups/{id}/content/{cid}/likes` | いいね一覧 |
| POST | `/api/v1/groups/{id}/content/{cid}/like` | いいね追加 |
| DELETE | `/api/v1/groups/{id}/content/{cid}/like` | いいね削除 |

### 9.4 ランキングカテゴリ

| カテゴリ | 説明 | 算出方法 |
|---------|------|---------|
| sg_total | SG合計 | 直近10Rの平均 |
| sg_off_tee | ティーショット | 直近10Rの平均 |
| sg_approach | アプローチ | 直近10Rの平均 |
| sg_putting | パッティング | 直近10Rの平均 |
| average_score | 平均スコア | 直近10Rの平均 |
| rounds_played | ラウンド数 | 期間内の合計 |
| practice_time | 練習時間 | 期間内の合計 |
| training_time | トレーニング時間 | 期間内の合計 |

### 9.5 ランキング期間

| 期間 | 説明 |
|-----|------|
| monthly | 直近30日 |
| quarterly | 直近90日 |
| half_yearly | 直近180日 |
| yearly | 直近365日 |

---

## 10. データインポート仕様

### 10.1 概要

管理者がExcelファイルからラウンドデータとユーザーを一括インポートできる機能。

### 10.2 Excelフォーマット

**シート構成**:
- 各シート = 1プレーヤーのデータ
- シート名 = プレーヤー名

**列構成**:
| 列 | 内容 |
|----|------|
| A | ホール番号 |
| B | パー |
| C | ショット1（クラブ） |
| D | ショット1（距離） |
| E | ショット1（ライ） |
| ... | ... |

### 10.3 インポートAPI

```
POST /admin/import-excel
Content-Type: multipart/form-data

file: <Excel ファイル>
```

**レスポンス**:
```json
{
  "import_id": "import_20251120103045",
  "users_created": 5,
  "rounds_created": 10,
  "shots_created": 500,
  "message": "インポート完了"
}
```

### 10.4 インポート後処理

1. **ユーザー情報取得**:
   ```
   GET /admin/download-users-xlsx?import_id=import_xxx
   ```

2. **グループ共有**:
   ```bash
   python scripts/share_group_rounds.py --env dev --group "グループ名"
   ```

### 10.5 可視性設定

- インポートされたラウンド: `visibility = 'private'`
- グループ共有後: `visibility = 'unlisted'`

---

## 11. 非機能要件

### 11.1 パフォーマンス

| 項目 | 目標 |
|-----|------|
| ページロード | 初回3秒以内、2回目以降1秒以内 |
| API応答 | 500ms以内（統計計算除く） |
| 統計計算 | 5秒以内 |

### 11.2 セキュリティ

- **認証**: Firebase Authentication（JWT）
- **通信**: HTTPS必須
- **データアクセス**: ユーザーIDベースの権限チェック
- **環境変数**: 機密情報はコードに含めない

### 11.3 可用性

| 項目 | 目標 |
|-----|------|
| アップタイム | 99%以上 |
| バックアップ | Firestore自動バックアップ |

### 11.4 スケーラビリティ

| 項目 | 想定 |
|-----|------|
| 同時ユーザー | 100名 |
| ラウンドデータ | 10,000件 |
| ショットデータ | 500,000件 |

---

## 12. 開発・運用ガイド

### 12.1 開発環境セットアップ

**バックエンド**:
```bash
cd SG-Tracker-New/backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

**フロントエンド**:
```bash
cd SG-Tracker-New/frontend
npm install
npm run dev
```

### 12.2 環境変数

**バックエンド** (`.env`):
```
FIRESTORE_ENV=dev
GOOGLE_APPLICATION_CREDENTIALS=./firebase-credentials.json
ADMIN_EMAIL=admin@example.com
```

**フロントエンド** (`.env.local`):
```
VITE_API_BASE_URL=http://localhost:8000
VITE_FIREBASE_API_KEY=xxx
VITE_FIREBASE_AUTH_DOMAIN=xxx
VITE_FIREBASE_PROJECT_ID=xxx
```

### 12.3 デプロイ

**バックエンド（Cloud Run）**:
```bash
gcloud run deploy sg-tracker-backend \
  --source . \
  --region asia-northeast1 \
  --allow-unauthenticated
```

**フロントエンド（Firebase Hosting）**:
```bash
cd frontend
npm run build
firebase deploy --only hosting
```

### 12.4 テスト

**バックエンド**:
```bash
cd backend
pytest tests/
```

**フロントエンド**:
```bash
cd frontend
npm run test
```

### 12.5 監視・ログ

- **Cloud Run**: Cloud Console でログ確認
- **Firestore**: Cloud Console で使用量確認
- **Firebase**: Firebase Console で認証状況確認

---

## 改訂履歴

| 版 | 日付 | 内容 |
|----|------|------|
| 1.0 | 2025-10-16 | 初版（Django版） |
| 2.0 | 2025-10-16 | React+FastAPI+Firestore版 |
| 3.0 | 2025-11-29 | 完全仕様書として統合・再構成 |

---

**以上**
