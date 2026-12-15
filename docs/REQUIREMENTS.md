# SG Tracker - システム要件定義書

## 1. プロジェクト概要

### 1.1 プロジェクト名
SG Tracker（ストロークスゲインド・トラッカー）

### 1.2 目的
ゴルフのショット分析と練習管理を行うWebアプリケーション。ストロークスゲインド（SG）理論に基づいた詳細な統計分析により、プレーヤーのパフォーマンスを可視化し、改善ポイントを明確化する。

### 1.3 想定利用者
- ゴルフプレーヤー（アマチュア～セミプロ）
- ゴルフコーチ
- 部活動でゴルフに取り組む学生
- ゴルフの統計分析に興味がある方

### 1.4 デバイス要件
- **プライマリデバイス**: スマートフォン（横幅375px想定）
- **対応ブラウザ**: モダンブラウザ（Chrome, Safari）
- **PWA対応**: オフライン機能、ホーム画面追加可能

---

## 2. システムアーキテクチャ

### 2.1 技術スタック

#### バックエンド
- **フレームワーク**: FastAPI 0.109.0
- **Python**: 3.11+
- **データベース**: Google Cloud Firestore
- **認証**: Firebase Authentication（Google OAuth 2.0）
- **API**: RESTful JSON API
- **バリデーション**: Pydantic 2.5.3

#### フロントエンド
- **フレームワーク**: React 18.2.0
- **ビルドツール**: Vite 5.0.11
- **言語**: TypeScript 5.3.3
- **CSSフレームワーク**: Tailwind CSS 3.4.1
- **状態管理**: React Hooks（useState, useEffect）
- **HTTP クライアント**: Axios
- **チャート**: Recharts
- **PWA**: Vite PWA Plugin

#### インフラ・デプロイ
- **本番環境**: Google Cloud Platform
- **バックエンドホスティング**: Cloud Run（コンテナ）
- **フロントエンドホスティング**: Firebase Hosting
- **データベース**: Cloud Firestore
- **認証**: Firebase Authentication
- **ストレージ**: Cloud Storage（将来の画像対応）
- **CI/CD**: GitHub Actions（将来実装）

#### 開発ツール
- **リンター**: ESLint, Prettier
- **テスト**: pytest（バックエンド）、Vitest（フロントエンド）
- **型チェック**: TypeScript, mypy
- **コード品質**: Black, isort, flake8

### 2.2 アプリケーション構成

```
sg-tracker-v2/
├── backend/                # FastAPI バックエンド
│   ├── app/
│   │   ├── main.py        # FastAPI アプリケーション
│   │   ├── config.py      # 設定管理
│   │   ├── dependencies.py # 依存性注入
│   │   ├── models/        # Pydantic モデル
│   │   ├── routers/       # API エンドポイント
│   │   ├── services/      # ビジネスロジック
│   │   ├── repositories/  # Firestore データアクセス
│   │   └── auth/          # 認証・認可
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .env
│
├── frontend/              # React フロントエンド
│   ├── src/
│   │   ├── main.tsx      # エントリーポイント
│   │   ├── App.tsx       # ルートコンポーネント
│   │   ├── components/   # 共通コンポーネント
│   │   ├── pages/        # ページコンポーネント
│   │   ├── services/     # API クライアント
│   │   ├── hooks/        # カスタムフック
│   │   └── types/        # TypeScript 型定義
│   ├── public/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── tailwind.config.js
│   ├── firebase.json
│   └── .firebaserc
│
└── shared/               # 共有リソース
    ├── firestore.rules   # Firestore セキュリティルール
    ├── firestore.indexes.json
    └── firebase-credentials.json  # サービスアカウントキー
```

---

## 3. 機能要件

### 3.1 認証・会員管理

#### 3.1.1 Google OAuth認証
- **必須機能**:
  - Google アカウントによるシングルサインオン（SSO）
  - パスワード不要の認証フロー
  - 初回ログイン時の自動ユーザー登録
  - プロフィール・メンバーシップの自動初期化

- **技術仕様**:
  - Google OAuth 2.0 プロトコル
  - 環境変数でクライアントID/シークレット管理

#### 3.1.2 ローカルログイン（デバッグ用）
- **オプション機能**:
  - 環境変数 `ACCOUNT_LOCAL_LOGIN_ENABLED=1` で有効化
  - ユーザー名+パスワード認証
  - 開発環境のみ使用想定

#### 3.1.3 会員プラン管理
- **プラン種別**:
  - **無料会員（FREE）**: 現時点では全機能利用可能
  - **有料会員（PREMIUM）**: 全機能利用可能

- **管理機能**:
  - メンバーシップアクティベーションコード
  - 有効期限管理
  - 自動更新設定
  - 利用回数制限

### 3.2 ホーム機能（core.home）

#### 3.2.1 ダッシュボード
- **表示内容**:
  - クイックアクションボタン
    - ラウンド記録開始
    - 統計確認
    - 日誌作成
  - クラブプリセット編集
  - スプレッドシート取り込み
  - 最近のラウンド履歴

#### 3.2.2 クラブプリセット管理
- **機能**:
  - クラブリストのカスタマイズ
  - 並び順の保存
  - JSON形式でユーザー設定保存
  - ラウンド記録時にプリセット利用

### 3.3 ショット・ラウンド管理（strokes）

#### 3.3.1 ラウンド記録
- **基本情報**:
  - コース選択（コース検索機能）
  - プレー日
  - ティー選択
  - スコア（総打数、対パー）
  - 備考・メモ

- **ハンディキャップ情報**:
  - 調整後グロススコア
  - コースレート
  - スロープレート
  - コースパー

- **公開設定**:
  - `PUBLIC`: 公開
  - `UNLISTED`: 限定公開
  - `PRIVATE`: 非公開

#### 3.3.2 ショット記録（PWA UI）
- **ホール別管理**:
  - ホールカルーセル（18ホール対応）
  - ホール別パー、ヤーデージ表示
  - ホール別ショット履歴

- **ショット入力**:
  - ショット番号（自動採番）
  - クラブ選択（プリセットから）
  - 残り距離（ヤード）
  - ライ状態（Tee, Fairway, Rough, Sand, Recovery, Green, Holed）
  - ペナルティ記録
  - **ボール位置入力（2モード対応）**:
    - **ピンに対する角度入力モード**:
      - 円形図による角度選択（-180°～180°）
      - 12段階のクイック選択ボタン
      - 残り距離から自動的にオフセット計算可能
      - データ保存: `isToPin: true, angle: 角度値`
    - **ターゲットに対するオフセット入力モード**:
      - 水平スライダーによるオフセット選択（-70yd～+70yd）
      - 9段階のクイック選択ボタン
      - 左が負の値、右が正の値
      - データ保存: `isToPin: false, offset: オフセット値(yd)`
    - モード切り替えボタンでピン/ターゲットモードを切替
    - SVG円形図表示（ピンモード時）
    - グラデーション付き水平バー表示（ターゲットモード時）
  - SG値の自動計算

- **UI特徴**:
  - スマートフォン最適化（375px幅）
  - オフライン対応（Service Worker）
  - LocalStorage活用
  - リアルタイムSG計算

#### 3.3.3 ラウンドインポート
- **機能**:
  - Excelファイル（.xlsx）からの一括取り込み
  - Dry-run モード（プレビュー）
  - Commit モード（実際の登録）
  - エラーバリデーション

- **対応データ**:
  - ラウンド基本情報
  - ホール別スコア
  - ショット詳細

#### 3.3.4 ストロークスゲインド（SG）計算
- **SG カテゴリ**:
  - **SG: Off the Tee** - ティーショット
  - **SG: Approach** - アプローチ
  - **SG: Around the Green** - グリーン周り
  - **SG: Putting** - パッティング
  - **SG: Total** - 合計

- **計算ロジック**:
  - 参照データ（StrokesGainedReference）を使用
  - ライ・距離に応じた期待打数との差分
  - ショット単位でのSG算出
  - ラウンド・ユーザー単位での集計

- **統計区分**:
  - 距離帯別（例: 0-50y, 50-100y, 100-150y...）
  - ライ別（Tee, Fairway, Rough, Sand等）
  - ショット/パット別

### 3.4 統計・分析機能（core.stats）

#### 3.4.1 統計フィルタ
- **フィルタ項目**:
  - 期間指定（開始日～終了日）
  - ラウンド数制限
  - コース指定
  - ライ別絞り込み
  - 統計対象フラグ（include_in_stats）

#### 3.4.2 統計表示
- **要約カード**:
  - 平均ハンディキャップ
  - 平均スコア
  - ラウンド数
  - SG合計平均

- **距離別テーブル**:
  - ショット: 距離帯別のSG平均、サンプル数
  - パット: 距離帯別のSG平均、サンプル数

- **レーダーチャート**:
  - SG 4カテゴリの可視化
  - PGAトッププレーヤーとの比較
  - Chart.js使用

#### 3.4.3 PGA比較機能
- **データソース**:
  - PGA統計データ（JSON）
  - トッププレーヤーの平均値

- **比較項目**:
  - SG: Off the Tee
  - SG: Approach
  - SG: Around the Green
  - SG: Putting

### 3.5 ハンディキャップ管理（core.handicap）

#### 3.5.1 ハンディキャップ算出
- **算出方式**:
  - USGA方式準拠
  - コースレート、スロープレートを考慮
  - 調整後グロススコアを使用

- **表示内容**:
  - ラウンド一覧
  - 各ラウンドのスコア差分
  - ハンディキャップ指数
  - 計算根拠

#### 3.5.2 スコア履歴（core.score_history）
- **一覧表示**:
  - ラウンド基本情報
  - スコア、対パー
  - SG各カテゴリ
  - 公開設定

- **検索・フィルタ**:
  - キーワード検索
  - 日付範囲
  - コース名
  - ソート（日付、スコア、SG等）

- **一括操作**:
  - 公開範囲の一括変更
  - 統計対象の一括切り替え

- **詳細表示**:
  - ラウンド詳細情報
  - ホール別スコア
  - ショット履歴
  - SG内訳

### 3.6 練習日誌（core.journal）

#### 3.6.1 日誌エントリ
- **記録日**: 日付単位（ユーザー・日付で一意）

#### 3.6.2 体調管理
- **睡眠**:
  - 就寝時刻
  - 起床時刻
- **疲労度**: 5段階評価（1～5）
- **体調メモ**: 自由記述

#### 3.6.3 練習記録
- **打球練習**:
  - 実施有無
  - 練習時間（分）
  - 打球数
  - 練習内容（自由記述）
  - 強度（1～5）

- **パッティング練習**:
  - 実施有無
  - 練習時間（分）
  - 練習内容（自由記述）
  - 強度（1～5）

#### 3.6.4 ラウンド記録
- **実施有無**
- **ホール数**
- **カテゴリ**:
  - 部活動
  - 大会練習
  - 大会
  - プライベート
- **強度**: 1～5
- **試合自己評価**: 1～5

#### 3.6.5 トレーニング記録
- **朝トレーニング**:
  - 実施有無
  - トレーニング種類
    - TPIトレーニング
    - 4km走
    - その他

- **その他トレーニング**:
  - 実施有無
  - 時間（分）
  - トレーニング目標（複数選択可）:
    - 筋肥大
    - 最大筋力の向上
    - 有酸素持久力の向上
    - 筋持久力の向上
    - 瞬発力・スピードの向上
    - 柔軟性・可動性の向上
  - 強度（1～5）
  - 詳細（自由記述）

#### 3.6.6 ゴルフコンディション
- **調子**: 5段階評価（1～5）

#### 3.6.7 公開設定
- `PUBLIC`: 公開
- `UNLISTED`: 限定公開
- `PRIVATE`: 非公開

#### 3.6.8 日誌履歴
- **一覧表示**:
  - カレンダー形式 or カード形式
  - 各エントリのサマリ表示
- **フィルタ**:
  - 期間指定
  - 公開範囲
  - キーワード検索
  - 活動種別（練習、ラウンド等）
- **ページネーション対応**

### 3.7 グループ機能（groups）

#### 3.7.1 グループ管理
- **作成機能**:
  - グループ名設定
  - 招待トークン自動生成

- **一覧表示**:
  - 所属グループ一覧
  - 管理グループと参加グループの区別

#### 3.7.2 招待機能
- **招待トークン**:
  - 24文字のランダム文字列
  - URL形式で共有可能

- **承認フロー**:
  - トークンからの参加申請
  - 自動承認（トークン所持で参加可）

#### 3.7.3 グループ比較
- **比較データ**:
  - メンバー別SG推移
  - 期間指定
  - カテゴリ別比較
  - グラフ表示（Chart.js）

- **スナップショット機能**:
  - 定期的なデータ保存
  - 履歴比較

#### 3.7.4 権限管理
- **ロール**:
  - **管理者（admin）**: グループ設定変更、メンバー管理
  - **メンバー（member）**: 閲覧、自己データ提供

### 3.8 コース管理（courses）

#### 3.8.1 コース情報
- **基本情報**:
  - コース名、略称
  - 楽天GORAコースID
  - 住所、電話番号
  - 都道府県、郵便番号

#### 3.8.2 コース構造
- **階層構造**:
  ```
  Course (ゴルフ場)
    ├── CourseLoop (サブコース: OUT, IN等)
    │     ├── CourseHole (ホール情報)
    │     └── CourseLoopTee (ティー設定)
    │           └── CourseLoopTeeYardage (ティー別ヤーデージ)
  ```

- **ループ（サブコース）**:
  - OUT/IN等のコース区分
  - 9ホール or 18ホール
  - 表示順設定

- **ホール情報**:
  - ホール番号（1～18）
  - パー（3～6）
  - ヤーデージ

- **ティー設定**:
  - ティー名（Regular, Black, Gold等）
  - カラーコード
  - コースレート
  - スロープレート
  - ティー別ヤーデージ

#### 3.8.3 コース検索
- **検索API**:
  - コース名での部分一致検索
  - 都道府県での絞り込み
  - JSON形式でのレスポンス

- **詳細取得API**:
  - コースIDから詳細情報取得
  - ループ・ホール情報含む
  - シリアライズされた構造データ

#### 3.8.4 データインポート（管理者向け）
- **楽天GORA連携**:
  - コースリストの自動取得
  - 差分更新
  - 管理コマンド（`import_gora_course_list.py`）

- **管理UI**:
  - スタッフユーザー限定
  - コース一覧表示
  - コース作成・編集・削除
  - ループ・ホール・ティー管理

### 3.9 機能制御（Feature Flags）

#### 3.9.1 機能一覧
| 機能キー | 機能名 | デフォルトプラン |
|---------|-------|---------------|
| `core.home` | ホーム | FREE |
| `core.stats` | 統計 | FREE |
| `core.score_history` | スコア履歴 | FREE |
| `core.club_preset` | クラブプリセット | FREE |
| `core.round_import` | スプレッドシート取り込み | FREE |
| `groups.access` | グループ機能 | FREE |
| `groups.compare` | グループ比較 | FREE |
| `strokes.tracker` | ラウンド記録 | FREE |

#### 3.9.2 制御方法
- **設定**: `settings.FEATURE_ACCESS_RULES` で上書き可能
- **判定**: ユーザープランレベルで制御
- **テンプレート**: `context_processors` で各ビューに注入

---

## 4. 非機能要件

### 4.1 パフォーマンス

#### 4.1.1 レスポンスタイム
- **ページロード**: 初回3秒以内、2回目以降1秒以内（Service Worker活用）
- **API応答**: 500ms以内（統計計算除く）
- **統計計算**: 5秒以内（複雑なフィルタ含む）

#### 4.1.2 同時接続
- **想定ユーザー数**: 100名程度（初期）
- **スケーラビリティ**: Render.comのオートスケール対応

### 4.2 セキュリティ

#### 4.2.1 認証・認可
- **OAuth 2.0**: Google認証のみ
- **CSRF保護**: Django標準機能
- **XSS対策**: テンプレートエスケープ
- **SQL Injection対策**: ORMの使用

#### 4.2.2 データ保護
- **SSL/TLS**: HTTPS必須（Render.com提供）
- **環境変数**: 機密情報はコードに含めない
- **パスワード不要**: OAuth完全依存

#### 4.2.3 プライバシー
- **公開設定**: ラウンド・日誌単位で制御
- **グループ**: 招待トークン方式
- **データ削除**: ユーザー削除でカスケード削除

### 4.3 可用性

#### 4.3.1 アップタイム
- **目標**: 99%以上
- **メンテナンス**: 事前告知の上実施

#### 4.3.2 バックアップ
- **データベース**: Render.com自動バックアップ
- **頻度**: 日次
- **保持期間**: 7日間

### 4.4 ユーザビリティ

#### 4.4.1 モバイルファースト
- **対象横幅**: 375px
- **レスポンシブ**: Tailwind CSSで対応
- **タッチ操作**: スマートフォン最適化

#### 4.4.2 PWA対応
- **オフライン**: ラウンド記録機能
- **ホーム画面追加**: manifest.json
- **Service Worker**: キャッシュ戦略

#### 4.4.3 日本語対応
- **UI**: 完全日本語
- **エラーメッセージ**: 日本語
- **ヘルプ**: 日本語ドキュメント

### 4.5 保守性

#### 4.5.1 コード品質
- **リンター**: ESLint, Stylelint, HTMLHint
- **テストカバレッジ**: 主要機能のユニットテスト
- **E2Eテスト**: Playwright（ショット入力画面）

#### 4.5.2 ドキュメント
- **README**: セットアップ手順
- **コメント**: 複雑なロジックに記載
- **API仕様**: docstring

### 4.6 互換性

#### 4.6.1 ブラウザ
- **Chrome**: 最新版
- **Safari**: 最新版（iOS含む）
- **Edge**: 最新版
- **Firefox**: 最新版

#### 4.6.2 データ形式
- **インポート**: Excel (.xlsx)
- **エクスポート**: JSON（API）
- **画像**: PNG, JPG（manifest用）

---

## 5. データモデル要件

### 5.1 ユーザー・認証

#### User（Django標準）
- Djangoのデフォルトユーザーモデル
- `username`, `email`, `password`（OAuth使用時はpassword不要）

#### UserMembership
- `user`: User（1対1）
- `plan`: FREE / PREMIUM
- `activated_at`: 有効化日時
- `expires_at`: 有効期限
- `auto_renew`: 自動更新フラグ

#### MembershipActivationCode
- `code`: アクティベーションコード（一意）
- `plan`: 付与するプラン
- `max_uses`: 最大利用回数
- `use_count`: 利用回数
- `expires_at`: 有効期限

#### UserClubPreference
- `user`: User（1対1）
- `clubs`: JSONField（クラブリスト）
- `updated_at`: 更新日時

### 5.2 ラウンド・ショット

#### Round
- `user`: User
- `course`: Course（外部キー）
- `round_name`: ラウンド名
- `played_at`: プレー日
- `total_strokes`: 総打数
- `to_par`: 対パー
- `adjusted_gross_score`: 調整後スコア
- `course_rating`: コースレート
- `slope_rating`: スロープレート
- `course_par`: パー合計
- `tee_name`: ティー名
- `sg_total`, `sg_off_tee`, `sg_approach`, `sg_around_green`, `sg_putting`: SG各カテゴリ
- `putts`: パット数
- `fairways_hit`: フェアウェイキープ数
- `holes_played`: プレーホール数
- `include_in_stats`: 統計対象フラグ
- `visibility`: 公開設定

#### RoundHole
- `round`: Round
- `hole_number`: ホール番号
- `par`: パー
- `strokes`: 打数
- `putts`: パット数
- `fairway_hit`: フェアウェイキープ
- `green_in_regulation`: パーオン

#### Shot
- `round`: Round
- `hole_number`: ホール番号
- `shot_number`: ショット番号
- `club`: クラブ名
- `distance_remaining`: 残り距離
- `lie`: ライ状態
- `penalty`: ペナルティ
- `ball_position`: ボール位置（オブジェクト、オプション）
  - `isToPin`: boolean（true: ピンに対する角度、false: ターゲットに対するオフセット）
  - `angle`: number（ピンに対する角度[度]、-180～180）- isPinがtrueの場合のみ
  - `offset`: number（ターゲットに対するオフセット[yd]、-70～70）- isPinがfalseの場合のみ。左が負、右が正
- `sg_value`: SG値

#### UserSGStat
- `user`: User
- `category`: shot / putt
- `lie`: ライ状態（Tee, Fairway等）
- `unit`: yds
- `range_start`, `range_end`: 距離範囲
- `label`: ラベル
- `sample_count`: サンプル数
- `sg_total`: SG合計
- `sg_average`: SG平均

#### StrokesGainedReference
- `lie`: ライ状態
- `unit`: yds
- `distance`: 距離
- `expected_strokes`: 期待打数

### 5.3 コース

#### Course
- `name`: コース名
- `gora_course_id`: 楽天GORA ID
- `short_name`: 略称
- `prefecture`: 都道府県
- `address`: 住所
- `phone_number`: 電話番号

#### CourseLoop
- `course`: Course
- `name`: ループ名（OUT, IN等）
- `short_name`: 略称
- `order`: 表示順
- `holes_expected`: ホール数

#### CourseHole
- `course`: Course
- `loop`: CourseLoop
- `number`: ホール番号
- `par`: パー
- `yardage`: ヤーデージ

#### CourseLoopTee
- `loop`: CourseLoop
- `name`: ティー名
- `color`: カラーコード
- `rating`: コースレート
- `slope`: スロープレート
- `order`: 表示順

#### CourseLoopTeeYardage
- `tee`: CourseLoopTee
- `hole`: CourseHole
- `yardage`: ヤーデージ

### 5.4 日誌

#### JournalEntry
- `user`: User
- `entry_date`: 記録日（ユーザー・日付で一意）
- **睡眠・体調**:
  - `sleep_start`, `wake_time`: 睡眠時間
  - `fatigue_level`: 疲労度（1～5）
  - `body_notes`: 体調メモ
- **打球練習**:
  - `did_practice`: 実施有無
  - `practice_minutes`, `practice_balls`, `practice_content`, `practice_intensity`
- **パッティング**:
  - `did_putting`: 実施有無
  - `putting_minutes`, `putting_content`, `putting_intensity`
- **ラウンド**:
  - `did_round`: 実施有無
  - `round_holes`, `round_category`, `round_intensity`, `match_self_rating`
- **トレーニング**:
  - `did_morning_training`, `morning_training_type`
  - `did_other_training`, `other_training_minutes`, `other_training_goals`, `other_training_intensity`, `other_training_details`
- **その他**:
  - `golf_condition`: ゴルフ調子（1～5）
  - `visibility`: 公開設定

### 5.5 グループ

#### SGComparisonGroup
- `owner`: User
- `name`: グループ名
- `invite_token`: 招待トークン（一意）

#### GroupMembership
- `group`: SGComparisonGroup
- `user`: User
- `role`: admin / member
- `joined_at`: 参加日時

---

## 6. API仕様

### 6.1 認証API

#### Google OAuth
- **エンドポイント**: `/accounts/google/login/`
- **説明**: Googleログインリダイレクト
- **認証**: 不要

#### ログアウト
- **エンドポイント**: `/accounts/logout/`
- **メソッド**: POST
- **認証**: 必須

### 6.2 ラウンド・ショットAPI

#### ラウンド状態取得
- **エンドポイント**: `/strokes/rounds/<round_id>/state/`
- **メソッド**: GET
- **認証**: 必須
- **レスポンス**: JSON（ラウンド情報、ホール情報、ショット履歴）

#### ショット登録
- **エンドポイント**: `/strokes/shots/entry/`
- **メソッド**: POST
- **認証**: 必須
- **リクエスト**: JSON（round_id, hole_number, shot_number, club, distance_remaining, lie, penalty）
- **レスポンス**: JSON（登録されたショット情報、sg_value）

#### ショット更新
- **エンドポイント**: `/strokes/shots/entry/`
- **メソッド**: PUT
- **認証**: 必須
- **リクエスト**: JSON（shot_id, ...更新項目）

#### ショット削除
- **エンドポイント**: `/strokes/shots/entry/`
- **メソッド**: DELETE
- **認証**: 必須
- **リクエスト**: JSON（shot_id）

#### ラウンド履歴
- **エンドポイント**: `/strokes/rounds/history/`
- **メソッド**: GET
- **認証**: 必須
- **レスポンス**: JSON（ラウンド一覧）

### 6.3 クラブ設定API

#### クラブプリセット取得
- **エンドポイント**: `/strokes/clubs/preferences/`
- **メソッド**: GET
- **認証**: 必須
- **レスポンス**: JSON（clubs: ["1W", "3W", ...]）

#### クラブプリセット更新
- **エンドポイント**: `/strokes/clubs/preferences/`
- **メソッド**: POST
- **認証**: 必須
- **リクエスト**: JSON（clubs: [...]）

### 6.4 コースAPI

#### コース検索
- **エンドポイント**: `/courses/data/`
- **メソッド**: GET
- **認証**: 必須
- **パラメータ**: `q`（検索キーワード）
- **レスポンス**: JSON（コース一覧）

#### コース詳細
- **エンドポイント**: `/courses/data/<course_id>/`
- **メソッド**: GET
- **認証**: 必須
- **レスポンス**: JSON（コース構造、ループ、ホール、ティー情報）

### 6.5 Service Worker

#### Service Worker取得
- **エンドポイント**: `/service-worker.js`
- **メソッド**: GET
- **認証**: 不要
- **レスポンス**: JavaScript（Service Worker スクリプト）
- **ヘッダー**: `Content-Type: application/javascript`

---

## 7. UI/UX要件

### 7.1 ナビゲーション

#### メインメニュー
- ホーム
- 統計
- ハンディキャップ
- スコア履歴
- 日誌
- グループ
- ストロークゲインド（トラッカー）
- コース管理（管理者のみ）

#### 権限制御
- 未ログイン: ログインページのみ
- ログイン済: 全機能アクセス可能（プランに応じて制御）
- スタッフ: コース管理機能追加

### 7.2 レスポンシブデザイン

#### ブレークポイント
- **モバイル**: 375px（プライマリ）
- **タブレット**: 768px
- **デスクトップ**: 1024px以上

#### レイアウト
- **モバイル**: 単一カラム、カード形式
- **デスクトップ**: 2～3カラム可能、テーブル表示

### 7.3 カラースキーム

#### ベースカラー
- **プライマリ**: 青系（ゴルフの空・水をイメージ）
- **セカンダリ**: 緑系（芝生）
- **アクセント**: オレンジ系（ボール、アクション）

#### セマンティックカラー
- **成功**: 緑
- **警告**: 黄
- **エラー**: 赤
- **情報**: 青

### 7.4 フォント

#### 日本語
- **ゴシック体**: メインフォント（Noto Sans JP推奨）

#### 英数字
- **サンセリフ**: 数値・見出し
- **等幅**: コード・ID表示

### 7.5 アイコン

#### 使用ライブラリ
- **Font Awesome** または **Material Icons**

#### 主要アイコン
- ホーム: 家
- 統計: グラフ
- 日誌: カレンダー/ノート
- グループ: 複数人
- 設定: 歯車

### 7.6 フォーム

#### バリデーション
- **クライアント側**: HTML5バリデーション、JavaScript
- **サーバー側**: Djangoフォームバリデーション
- **エラー表示**: フィールド直下に赤字で表示

#### 入力補助
- **日付ピッカー**: 日付入力
- **数値スピナー**: 数値入力
- **オートコンプリート**: コース検索
- **スイッチ**: ON/OFF切替（yes/no）

### 7.7 フィードバック

#### ローディング
- **スピナー**: API通信中
- **プログレスバー**: データインポート

#### 通知
- **トースト**: 成功・エラーメッセージ
- **モーダル**: 重要な確認・エラー

---

## 8. テスト要件

### 8.1 ユニットテスト

#### Django Test
- **対象**: モデル、ビュー、フォーム、ビジネスロジック
- **カバレッジ**: 主要機能80%以上
- **実行**: `python manage.py test`

#### テストケース例
- ユーザー登録・ログイン
- ラウンド作成・編集・削除
- SG計算ロジック
- 日誌作成・フィルタリング
- グループ招待・参加

### 8.2 統合テスト

#### API テスト
- **対象**: JSON API エンドポイント
- **検証**: レスポンス形式、認証、権限

### 8.3 E2Eテスト

#### Playwright
- **対象**: ショット入力画面（tracker.html）
- **検証**: UI要素の存在、レイアウト、インタラクション
- **実行**: `python tools/layout_check.py`

### 8.4 静的解析

#### JavaScript
- **ツール**: ESLint
- **設定**: `.eslintrc.json`
- **実行**: `npm run lint:js`

#### CSS
- **ツール**: Stylelint
- **設定**: `.stylelintrc.json`
- **実行**: `npm run lint:css`

#### HTML
- **ツール**: HTMLHint
- **設定**: `.htmlhintrc`
- **実行**: `npm run lint:html`

### 8.5 手動テスト

#### デバイステスト
- **対象**: iOS Safari、Android Chrome
- **検証**: タッチ操作、PWA動作

#### ブラウザテスト
- **対象**: Chrome, Safari, Edge, Firefox最新版
- **検証**: レイアウト、機能動作

---

## 9. デプロイ・運用要件

### 9.1 環境

#### 開発環境
- **OS**: macOS, Windows, Linux
- **Python**: 3.13.4
- **データベース**: SQLite
- **サーバー**: Django runserver

#### 本番環境
- **プラットフォーム**: Render.com
- **プラン**: Free（初期）→ スケールアップ可能
- **データベース**: PostgreSQL（Render提供）
- **サーバー**: Gunicorn

### 9.2 環境変数

#### 必須
- `DJANGO_SECRET_KEY`: Django シークレットキー
- `GOOGLE_OAUTH_CLIENT_ID`: Google OAuth クライアントID
- `GOOGLE_OAUTH_CLIENT_SECRET`: Google OAuth クライアントシークレット
- `DATABASE_URL`: データベース接続URL（本番のみ）

#### オプション
- `ACCOUNT_LOCAL_LOGIN_ENABLED`: ローカルログイン有効化（0/1）
- `DEBUG`: デバッグモード（0/1）
- `REQUIRE_DB_SSL`: DB SSL接続要求（0/1）
- `FEATURE_ACCESS_RULES`: 機能制御ルール（JSON）

### 9.3 デプロイフロー

#### 手動デプロイ（Render）
1. GitHub リポジトリプッシュ
2. Render が自動ビルド
3. `render.yaml` の設定に従いデプロイ
4. 環境変数設定（Renderダッシュボード）
5. マイグレーション実行（自動 or 手動）

#### CI/CD（将来）
- GitHub Actions
- 自動テスト実行
- ステージング環境へのデプロイ
- 本番環境への承認デプロイ

### 9.4 マイグレーション

#### 実行
- **開発**: `python manage.py migrate`
- **本番**: デプロイ時自動実行 or コンソールから手動実行

#### 管理
- マイグレーションファイルはGit管理
- ロールバック対応

### 9.5 静的ファイル

#### 収集
- **コマンド**: `python manage.py collectstatic --noinput`
- **タイミング**: デプロイ時（render.yaml の buildCommand）

#### 配信
- **開発**: Django runserver
- **本番**: WhiteNoise（CDN不要）

### 9.6 ログ・モニタリング

#### ログ
- **出力**: 標準出力（Renderが収集）
- **レベル**: INFO（本番）、DEBUG（開発）

#### モニタリング
- **ヘルスチェック**: Render標準機能
- **エラートラッキング**: 将来的に Sentry 等導入検討

### 9.7 バックアップ

#### データベース
- **自動**: Render.com の自動バックアップ（日次）
- **手動**: `pg_dump` コマンド

#### アップロードファイル
- 現状: ユーザーアップロード機能なし（将来対応時に検討）

---

## 10. 制約・前提

### 10.1 技術的制約

- **データベース**: PostgreSQL必須（本番）
- **Python**: 3.13.4 指定
- **Django**: 4.2.24（LTS）
- **OAuth**: Google のみ対応

### 10.2 ビジネス制約

- **無料プラン**: 機能制限なし（初期）
- **有料プラン**: 将来的な拡張予定
- **データ保持期間**: 無制限（ストレージ許容範囲）

### 10.3 法的制約

- **個人情報保護**: Google OAuth で最小限の情報取得
- **利用規約**: ユーザー登録時に同意必須（将来実装）
- **プライバシーポリシー**: Google OAuth 利用に関する記載必須

### 10.4 前提条件

- ユーザーはGoogleアカウントを所持
- ユーザーはスマートフォンを所持
- ラウンド中はオンライン環境推奨（オフライン対応も可）
- ブラウザはJavaScript有効

---

## 11. 用語集

| 用語 | 説明 |
|-----|------|
| **SG (Strokes Gained)** | ストロークスゲインド。期待打数との差分で技術を数値化する指標 |
| **SG: Off the Tee** | ティーショットのSG |
| **SG: Approach** | アプローチショットのSG |
| **SG: Around the Green** | グリーン周りのSG |
| **SG: Putting** | パッティングのSG |
| **ライ (Lie)** | ボールの位置・状態（Tee, Fairway, Rough等） |
| **コースレート** | コースの難易度を示す数値 |
| **スロープレート** | ハンディキャップ算出用の傾斜値（55～155） |
| **調整後グロススコア** | ハンディキャップ算出用の調整済みスコア |
| **パーオン (GIR)** | 規定打数-2以内でグリーンに乗せること |
| **PWA** | Progressive Web App。Webアプリをネイティブアプリのように動作させる技術 |
| **Service Worker** | ブラウザのバックグラウンドで動作するスクリプト。オフライン対応に使用 |
| **Django Allauth** | Django用のサードパーティ認証ライブラリ |
| **WhiteNoise** | Django用の静的ファイル配信ライブラリ |

---

## 12. 今後の拡張予定

### 12.1 機能追加
- 動画アップロード・スイング分析
- AI によるスイング診断
- 練習メニューレコメンデーション
- ゴルフコーチとの連携機能
- トーナメントモード
- リーダーボード

### 12.2 技術状況
- ✅ **バックエンド**: FastAPI へ移行完了
- ✅ **データベース**: Firestore 対応完了
- ✅ **フロントエンド**: React/TypeScript 導入完了
- 🔄 **API**: GraphQL 対応検討中
- ⏺️ **認証**: Firebase Authentication 設定中

### 12.3 インフラ
- CDN 導入（画像・静的ファイル配信）
- キャッシュサーバー（Redis）
- 分析基盤（BigQuery等）

---

## 13. 参考資料

### 13.1 関連ドキュメント
- `/README.md`: セットアップ手順
- `/For you.txt`: 開発方針
- `/summary.txt`: システム概要
- `.env.example`: 環境変数テンプレート

### 13.2 外部リンク
- [Django 公式ドキュメント](https://docs.djangoproject.com/)
- [Django Allauth](https://django-allauth.readthedocs.io/)
- [Tailwind CSS](https://tailwindcss.com/)
- [Chart.js](https://www.chartjs.org/)
- [Render.com](https://render.com/)

### 13.3 API参照
- [楽天GORA API](https://webservice.rakuten.co.jp/api/goragolf/)（コース情報取得）
- [Google OAuth 2.0](https://developers.google.com/identity/protocols/oauth2)

---

## 改訂履歴

| 版 | 日付 | 作成者 | 変更内容 |
|----|------|--------|---------|
| 1.0 | 2025-10-16 | GitHub Copilot | 初版作成（Django版） |
| 2.0 | 2025-10-16 | GitHub Copilot | React+FastAPI+Firestore+GCP Cloud Run版に全面改訂 |

---

**以上**
