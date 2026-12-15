# SG Tracker フロントエンド仕様書

**最終更新**: 2025年11月29日  
**フレームワーク**: React 18.2+  
**言語**: TypeScript 5.3+

---

## 1. 概要

### 1.1 技術スタック

| カテゴリ | 技術 |
|---------|------|
| フレームワーク | React 18.2+ |
| 言語 | TypeScript 5.3+ |
| ビルドツール | Vite 5.0+ |
| スタイリング | Tailwind CSS 3.4+ |
| ルーティング | React Router v6 |
| 認証 | Firebase Authentication |
| HTTP Client | Axios |
| チャート | Chart.js 4.x / react-chartjs-2 |
| 通知 | react-hot-toast |
| ホスティング | Firebase Hosting |

### 1.2 ディレクトリ構造

```
frontend/
├── public/                    # 静的ファイル
│   ├── manifest.json          # PWAマニフェスト
│   └── icons/                 # アプリアイコン
├── src/
│   ├── api/                   # API呼び出し関連
│   │   └── training.ts        # トレーニングAPI
│   ├── components/            # 共通コンポーネント
│   │   ├── Header.tsx         # ヘッダー
│   │   ├── ClubSelector.tsx   # クラブ選択
│   │   ├── CustomSelect.tsx   # カスタムセレクト
│   │   ├── LoadingSpinner.tsx # ローディング
│   │   ├── Modal.tsx          # モーダル
│   │   ├── ModalContext.tsx   # モーダルコンテキスト
│   │   ├── ProtectedRoute.tsx # 認証ガード
│   │   ├── SGDistanceBarChart.tsx  # SG距離グラフ
│   │   ├── SGHeatmap.tsx      # SGヒートマップ
│   │   ├── SGRadarChart.tsx   # SGレーダーチャート
│   │   ├── SGTrendChart.tsx   # SG推移グラフ
│   │   ├── ShareToGroupModal.tsx   # 共有モーダル
│   │   └── SharedContentDetail.tsx # 共有詳細
│   ├── contexts/              # React Context
│   │   └── AuthContext.tsx    # 認証コンテキスト
│   ├── lib/                   # ライブラリ・ユーティリティ
│   │   ├── api.ts             # API関数
│   │   ├── apiClient.ts       # Axiosクライアント
│   │   ├── cacheBuster.ts     # キャッシュバスター
│   │   └── firebase.ts        # Firebase設定
│   ├── pages/                 # ページコンポーネント
│   │   ├── Home.tsx           # ホーム
│   │   ├── Login.tsx          # ログイン
│   │   ├── SignUp.tsx         # サインアップ
│   │   ├── Rounds.tsx         # ラウンド一覧
│   │   ├── RoundDetail.tsx    # ラウンド詳細
│   │   ├── NewRound.tsx       # 新規ラウンド
│   │   ├── EditRound.tsx      # ラウンド編集
│   │   ├── Shots.tsx          # ショット入力
│   │   ├── HoleSetup.tsx      # ホール設定
│   │   ├── Stats.tsx          # 統計
│   │   ├── Journals.tsx       # 日誌
│   │   ├── Groups.tsx         # グループ一覧
│   │   ├── GroupFeed.tsx      # グループフィード
│   │   ├── GroupMyPage.tsx    # グループマイページ
│   │   ├── GroupRankings.tsx  # ランキング
│   │   ├── GroupComparison.tsx # 比較
│   │   └── ...
│   ├── types/                 # 型定義
│   │   ├── index.ts           # 共通型定義
│   │   └── *.ts               # 各種型定義
│   ├── utils/                 # ユーティリティ
│   │   └── golfUtils.ts       # ゴルフ関連ユーティリティ
│   ├── styles/                # グローバルスタイル
│   ├── App.tsx                # ルートコンポーネント
│   ├── main.tsx               # エントリーポイント
│   └── index.css              # グローバルCSS
├── package.json
├── vite.config.ts
├── tailwind.config.js
└── tsconfig.json
```

---

## 2. ルーティング構成

### 2.1 公開ルート

| パス | ページ | 説明 |
|-----|--------|------|
| `/login` | Login | ログインページ |
| `/signup` | SignUp | サインアップページ |
| `/reset-password` | ResetPassword | パスワードリセット |

### 2.2 認証必須ルート

| パス | ページ | 説明 |
|-----|--------|------|
| `/` | Home | ホームダッシュボード |
| `/rounds` | Rounds | ラウンド一覧 |
| `/rounds/new` | NewRound | 新規ラウンド作成 |
| `/rounds/:roundId` | RoundDetail | ラウンド詳細 |
| `/rounds/:roundId/edit` | EditRound | ラウンド編集 |
| `/rounds/:roundId/setup` | HoleSetup | ホール設定 |
| `/rounds/:roundId/shots` | Shots | ショット入力 |
| `/stats` | Stats | 統計・分析 |
| `/handicap` | Handicap | ハンディキャップ |
| `/journals` | Journals | 日誌 |
| `/training` | Training | トレーニング記録 |
| `/training/history` | TrainingHistory | トレーニング履歴 |
| `/training/stats` | TrainingStats | トレーニング統計 |
| `/groups` | Groups | グループ一覧 |
| `/groups/:groupId` | GroupMyPage | グループマイページ |
| `/groups/:groupId/feed` | GroupFeed | グループフィード |
| `/groups/:groupId/rankings` | GroupRankings | ランキング |
| `/groups/:groupId/comparison` | GroupComparison | メンバー比較 |
| `/account/security` | AccountSecurity | アカウントセキュリティ |
| `/complete-account-setup` | CompleteAccountSetup | アカウント設定完了 |

### 2.3 管理者専用ルート

| パス | ページ | 説明 |
|-----|--------|------|
| `/0879b553-.../admin` | AdminHome | 管理者ホーム |
| `/0879b553-.../admin/import` | AdminImport | Excelインポート |
| `/0879b553-.../admin/users` | AdminUsers | ユーザー管理 |
| `/0879b553-.../admin/users/:userId` | AdminUserDetail | ユーザー詳細 |
| `/courses` | Courses | コース管理（管理者のみ） |

---

## 3. コンポーネント仕様

### 3.1 AuthContext

認証状態を管理するReact Context。

**提供する値**:
```typescript
interface AuthContextValue {
  user: User | null;           // Firebase Userオブジェクト
  userProfile: UserProfile | null;  // バックエンドのユーザー情報
  loading: boolean;            // 認証状態読み込み中
  isAdmin: boolean;           // 管理者フラグ
  login: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
}
```

**使用例**:
```tsx
import { useAuth } from '../contexts/AuthContext';

function MyComponent() {
  const { user, userProfile, isAdmin, logout } = useAuth();
  
  if (!user) return <Navigate to="/login" />;
  
  return (
    <div>
      <p>ようこそ、{userProfile?.display_name}さん</p>
      <button onClick={logout}>ログアウト</button>
    </div>
  );
}
```

### 3.2 ProtectedRoute

認証が必要なルートを保護するコンポーネント。

**Props**:
```typescript
interface ProtectedRouteProps {
  children: React.ReactNode;
  requireAdmin?: boolean;      // 管理者権限が必要かどうか
}
```

**動作**:
1. 認証状態確認中 → ローディング表示
2. 未認証 → `/login` にリダイレクト
3. 管理者権限が必要で非管理者 → `/` にリダイレクト
4. 認証済み → 子コンポーネントを表示

### 3.3 Header

アプリケーションヘッダー。

**機能**:
- ロゴ/アプリ名表示
- ナビゲーションメニュー
- ユーザーメニュー（プロフィール、ログアウト）
- レスポンシブ対応（モバイルハンバーガーメニュー）

### 3.4 ClubSelector

クラブ選択コンポーネント。

**Props**:
```typescript
interface ClubSelectorProps {
  value: string;               // 選択中のクラブ
  onChange: (club: string) => void;
  disabled?: boolean;
  clubs?: string[];            // カスタムクラブリスト
}
```

**デフォルトクラブ**:
```
DW, 3W, 5W, UT, 3I, 4I, 5I, 6I, 7I, 8I, 9I, PW, AW, SW, LW, PT
```

### 3.5 SGチャートコンポーネント

#### SGRadarChart
SG4カテゴリをレーダーチャートで表示。

**Props**:
```typescript
interface SGRadarChartProps {
  data: {
    sg_off_tee: number;
    sg_approach: number;
    sg_around_green: number;
    sg_putting: number;
  };
  comparison?: {
    sg_off_tee: number;
    sg_approach: number;
    sg_around_green: number;
    sg_putting: number;
  };
}
```

#### SGTrendChart
SG推移を折れ線グラフで表示。

**Props**:
```typescript
interface SGTrendChartProps {
  data: Array<{
    date: string;
    sg_total: number;
    sg_off_tee: number;
    sg_approach: number;
    sg_around_green: number;
    sg_putting: number;
  }>;
  categories?: ('total' | 'off_tee' | 'approach' | 'around_green' | 'putting')[];
}
```

#### SGDistanceBarChart
距離別SG棒グラフ。

**Props**:
```typescript
interface SGDistanceBarChartProps {
  data: Array<{
    range: string;
    sg_average: number;
    sample_count: number;
  }>;
  title?: string;
}
```

#### SGHeatmap
距離×Lie別のSGヒートマップ。

**Props**:
```typescript
interface SGHeatmapProps {
  data: Array<{
    distance_range: string;
    lie: string;
    sg_average: number;
    sample_count: number;
  }>;
}
```

### 3.6 Modal

汎用モーダルコンポーネント。

**Props**:
```typescript
interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}
```

### 3.7 ShareToGroupModal

グループへの共有モーダル。

**Props**:
```typescript
interface ShareToGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  contentType: 'round' | 'journal';
  contentId: string;
  onSuccess?: () => void;
}
```

---

## 4. ページコンポーネント仕様

### 4.1 Home（ホーム）

**機能**:
- 直近のラウンドサマリー
- SG推移グラフ
- 今週の練習時間
- クイックアクション（新規ラウンド、日誌記入）

### 4.2 Rounds（ラウンド一覧）

**機能**:
- ラウンド一覧表示（カード形式）
- ステータスフィルタ（draft/completed）
- 日付フィルタ
- 無限スクロール / ページネーション
- 削除機能

### 4.3 NewRound（新規ラウンド）

**機能**:
- コース検索・選択
- ループ選択（OUT/IN等）
- ティー選択
- プレー日入力
- 作成後 → ショット入力画面へ遷移

### 4.4 Shots（ショット入力）

**機能**:
- ホール選択タブ
- ショット一覧表示
- ショット追加/編集/削除
- ローカルSG計算
- DB同期（保存）
- ホール完了/ラウンド完了

**ショット入力フォーム**:
```typescript
interface ShotInput {
  shot_number: number;
  club: string;
  distance_remaining: number;  // ヤード
  lie: string;                 // Tee, Fairway, Rough, Bunker, Green, Recovery, Penalty
  penalty: string;             // '', OB, Drop, Water
  holed: boolean;
  ball_position?: {
    isToPin: boolean;
    offset?: number;           // isToPin=falseの場合のヤードオフセット
    angle?: number;            // isToPin=trueの場合の時計角度
  };
}
```

**Lie選択肢**:
| 値 | 表示名 | 説明 |
|---|-------|------|
| Tee | ティー | ティーショット |
| Fairway | フェアウェイ | フェアウェイ |
| Rough | ラフ | ラフ |
| Bunker | バンカー | バンカー |
| Green | グリーン | パット |
| Recovery | リカバリー | 林の中等 |
| Penalty | ペナルティ | ペナルティ後 |

### 4.5 Stats（統計）

**機能**:
- SG4カテゴリレーダーチャート
- SG推移グラフ
- 距離別SG分析
- ライ別SG分析
- フィルタ（期間、ラウンド数）

### 4.6 Journals（日誌）

**機能**:
- カレンダービュー
- 日付選択で日誌表示/編集
- 練習記録
- ラウンド記録（自動連携）
- コンディション記録

### 4.7 Groups（グループ）

**機能**:
- 参加グループ一覧
- グループ作成
- 招待トークンで参加
- グループ詳細へ遷移

### 4.8 GroupFeed（グループフィード）

**機能**:
- 共有コンテンツ一覧
- ラウンド/日誌の詳細表示
- いいね/コメント
- 自分のコンテンツ共有

### 4.9 GroupRankings（ランキング）

**機能**:
- 期間切り替え（月/四半期/半年/年）
- カテゴリ切り替え
- ランキング表示（順位、ユーザー、数値）

### 4.10 GroupComparison（メンバー比較）

**機能**:
- メンバー選択（複数）
- SG統計比較
- レーダーチャート重ね表示
- 期間指定

---

## 5. APIクライアント

### 5.1 apiClient.ts

Axiosベースのクライアント。

**機能**:
- ベースURL設定
- 認証トークン自動付与
- 401エラー時のトークン自動更新
- エラーハンドリング

**設定**:
```typescript
const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});
```

### 5.2 api.ts

API呼び出し関数群。

```typescript
// ラウンド関連
export const getRounds = (params?: RoundListParams) => apiClient.get('/rounds', { params });
export const getRound = (roundId: string) => apiClient.get(`/rounds/${roundId}`);
export const createRound = (data: CreateRoundData) => apiClient.post('/rounds', data);
export const updateRound = (roundId: string, data: UpdateRoundData) => apiClient.put(`/rounds/${roundId}`, data);
export const deleteRound = (roundId: string) => apiClient.delete(`/rounds/${roundId}`);
export const completeRound = (roundId: string) => apiClient.post(`/rounds/${roundId}/complete`);

// ショット関連（バッチ）
export const getShots = (roundId: string) => apiClient.get(`/rounds/${roundId}/shots/batch`);
export const saveShots = (roundId: string, shots: Shot[]) => apiClient.post(`/rounds/${roundId}/shots/batch`, shots);

// 統計関連
export const getSGStats = (params?: StatsParams) => apiClient.get('/stats/sg', { params });

// グループ関連
export const getGroups = () => apiClient.get('/groups');
export const createGroup = (data: CreateGroupData) => apiClient.post('/groups', data);
export const joinGroup = (token: string) => apiClient.post('/groups/join', { invite_token: token });
// ... 他多数
```

---

## 6. 型定義

### 6.1 ユーザー関連

```typescript
interface User {
  uid: string;
  email: string;
  display_name: string;
  photo_url?: string;
  role: 'admin' | 'member';
  club_preference?: string[];
  created_at: string;
}
```

### 6.2 ラウンド関連

```typescript
interface Round {
  id: string;
  user_id: string;
  course_id: string;
  course_name: string;
  round_name: string;
  played_at: string;
  total_strokes: number;
  to_par: number;
  putts: number;
  fairways_hit: number;
  holes_played: number;
  sg_total: number;
  sg_off_tee: number;
  sg_approach: number;
  sg_around_green: number;
  sg_putting: number;
  status: 'draft' | 'completed';
  visibility: 'private' | 'public';
  include_in_stats: boolean;
  created_at: string;
  updated_at: string;
}
```

### 6.3 ショット関連

```typescript
interface Shot {
  id?: string;
  round_id: string;
  hole_number: number;
  shot_number: number;
  club: string;
  distance_remaining: number;
  lie: 'Tee' | 'Fairway' | 'Rough' | 'Bunker' | 'Green' | 'Recovery' | 'Penalty';
  penalty: '' | 'OB' | 'Drop' | 'Water';
  holed: boolean;
  sg_value?: number;
  ball_position?: BallPosition;
}

interface BallPosition {
  isToPin: boolean;
  offset?: number;
  angle?: number;
}
```

### 6.4 日誌関連

```typescript
interface Journal {
  id: string;
  user_id: string;
  entry_date: string;
  sleep_start?: string;
  wake_time?: string;
  fatigue_level?: number;
  body_notes?: string;
  did_practice: boolean;
  practice_minutes?: number;
  practice_balls?: number;
  practice_content?: string;
  practice_intensity?: number;
  did_putting: boolean;
  putting_minutes?: number;
  putting_content?: string;
  putting_intensity?: number;
  did_round: boolean;
  did_morning_training: boolean;
  morning_training_type?: string[];
  did_other_training: boolean;
  golf_condition?: number;
  visibility: 'private' | 'public';
  created_at: string;
  updated_at: string;
}
```

### 6.5 グループ関連

```typescript
interface Group {
  id: string;
  name: string;
  description?: string;
  owner_id: string;
  member_count: number;
  invite_token?: string;
  my_role?: 'owner' | 'admin' | 'member';
  created_at: string;
}

interface GroupMember {
  user_id: string;
  display_name: string;
  photo_url?: string;
  role: 'owner' | 'admin' | 'member';
  joined_at: string;
}

interface SharedContent {
  id: string;
  group_id: string;
  content_type: 'round' | 'journal';
  content_id: string;
  user_id: string;
  title: string;
  description?: string;
  shared_at: string;
  like_count: number;
  comment_count: number;
  has_liked: boolean;
}
```

---

## 7. スタイリング規約

### 7.1 Tailwind CSS

**基本方針**:
- ユーティリティファーストで実装
- コンポーネント固有のスタイルはCSS Modulesを併用可
- レスポンシブデザインはTailwindのブレークポイントを使用

**ブレークポイント**:
```
sm: 640px
md: 768px
lg: 1024px
xl: 1280px
2xl: 1536px
```

### 7.2 カラーパレット

```css
/* プライマリ */
--primary-50: #f0f9ff;
--primary-100: #e0f2fe;
--primary-500: #0ea5e9;
--primary-600: #0284c7;
--primary-700: #0369a1;

/* セカンダリ（ゴールド） */
--secondary-500: #f59e0b;
--secondary-600: #d97706;

/* グレースケール */
--gray-50: #f9fafb;
--gray-100: #f3f4f6;
--gray-500: #6b7280;
--gray-900: #111827;

/* セマンティック */
--success: #10b981;
--warning: #f59e0b;
--error: #ef4444;
```

### 7.3 コンポーネントスタイル例

```tsx
// ボタン
<button className="
  px-4 py-2 
  bg-primary-600 hover:bg-primary-700 
  text-white font-medium 
  rounded-lg 
  transition-colors
  disabled:opacity-50 disabled:cursor-not-allowed
">
  保存
</button>

// カード
<div className="
  bg-white 
  rounded-lg 
  shadow-md 
  p-4 md:p-6
  border border-gray-200
">
  {children}
</div>

// フォーム入力
<input className="
  w-full 
  px-3 py-2 
  border border-gray-300 
  rounded-md 
  focus:ring-2 focus:ring-primary-500 focus:border-primary-500
  placeholder-gray-400
"/>
```

---

## 8. 状態管理

### 8.1 管理方針

- **グローバル状態**: React Context（認証、モーダル）
- **サーバー状態**: コンポーネント内useState + useEffect
- **ローカル状態**: useState

### 8.2 データフェッチパターン

```tsx
function RoundsPage() {
  const [rounds, setRounds] = useState<Round[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchRounds = async () => {
      try {
        setLoading(true);
        const response = await getRounds();
        setRounds(response.data.rounds);
      } catch (err) {
        setError('ラウンドの取得に失敗しました');
        toast.error('ラウンドの取得に失敗しました');
      } finally {
        setLoading(false);
      }
    };
    fetchRounds();
  }, []);

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error} />;
  
  return <RoundList rounds={rounds} />;
}
```

---

## 9. エラーハンドリング

### 9.1 API エラー

```typescript
try {
  await apiCall();
  toast.success('成功しました');
} catch (error) {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.detail || 'エラーが発生しました';
    toast.error(message);
  } else {
    toast.error('予期せぬエラーが発生しました');
  }
}
```

### 9.2 フォームバリデーション

```tsx
const validateShot = (shot: ShotInput): string[] => {
  const errors: string[] = [];
  
  if (!shot.club) {
    errors.push('クラブを選択してください');
  }
  if (shot.distance_remaining < 0) {
    errors.push('残り距離は0以上で入力してください');
  }
  if (!shot.lie) {
    errors.push('ライを選択してください');
  }
  
  return errors;
};
```

---

## 10. PWA設定

### 10.1 manifest.json

```json
{
  "name": "SG Tracker",
  "short_name": "SG Tracker",
  "description": "ゴルフのショットデータとストロークスゲインドを管理",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#0ea5e9",
  "icons": [
    {
      "src": "/icons/icon-192.png",
      "sizes": "192x192",
      "type": "image/png"
    },
    {
      "src": "/icons/icon-512.png",
      "sizes": "512x512",
      "type": "image/png"
    }
  ]
}
```

---

## 11. 環境変数

### 11.1 開発環境 (.env.development)

```bash
VITE_API_BASE_URL=http://localhost:8000/api/v1
VITE_FIREBASE_API_KEY=xxx
VITE_FIREBASE_AUTH_DOMAIN=xxx.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=xxx
VITE_FIREBASE_STORAGE_BUCKET=xxx.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=xxx
VITE_FIREBASE_APP_ID=xxx
```

### 11.2 本番環境 (.env.production)

```bash
VITE_API_BASE_URL=https://sg-tracker-backend-xxx.run.app/api/v1
VITE_FIREBASE_API_KEY=xxx
# ... 他のFirebase設定
```

---

## 改訂履歴

| 日付 | 内容 |
|-----|------|
| 2025-11-29 | 初版作成 |

---

**以上**
