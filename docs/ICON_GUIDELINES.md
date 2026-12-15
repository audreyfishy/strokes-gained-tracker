# アイコン使用ガイドライン

## 概要

このドキュメントは、SG Tracker全体でアイコンの一貫性を保つためのガイドラインです。
同じ機能・概念には、全ての画面で同じアイコンを使用します。

## 使用ライブラリ

- **Bootstrap Icons** (`bootstrap-icons`)
- 使用方法: `<i className="bi bi-{icon-name}" aria-hidden="true" />`

---

## アイコン定義一覧

### ナビゲーション・一般操作

| 機能 | アイコン | クラス名 |
|------|----------|----------|
| ホーム | 🏠 | `bi-house` |
| 戻る | ← | `bi-arrow-left-short` |
| 閉じる | × | `bi-x` |
| 設定 | ⚙️ | `bi-gear` |
| メニュー | ☰ | `bi-list` |
| 検索 | 🔍 | `bi-search` |
| フィルター | ⚙️ | `bi-funnel` |
| 更新 | 🔄 | `bi-arrow-clockwise` |
| 詳細を見る | → | `bi-chevron-right` |

### ユーザー・グループ関連

| 機能 | アイコン | クラス名 |
|------|----------|----------|
| ユーザー（単体） | 👤 | `bi-person-fill` |
| ユーザープロフィール | 👤📋 | `bi-person-lines-fill` |
| メンバー招待 | 👤+ | `bi-person-plus` |
| グループ・メンバー一覧 | 👥 | `bi-people` |
| マイページ（グループ内） | 🪪 | `bi-person-badge` |

### ラウンド・ショット関連

| 機能 | アイコン | クラス名 |
|------|----------|----------|
| ラウンド | 🚩 | `bi-flag` |
| ラウンド追加 | ➕ | `bi-plus-circle` |
| ホール | 🕳️ | `bi-bullseye` |
| ショット | ⛳ | `bi-bullseye` |

### 分析・統計関連

| 機能 | アイコン | クラス名 |
|------|----------|----------|
| 統計・グラフ | 📊 | `bi-graph-up` または `bi-graph-up-arrow` |
| 棒グラフ・比較 | 📊 | `bi-bar-chart` |
| トレンド | 📈 | `bi-graph-up-arrow` |
| ランキング | 🏆 | `bi-trophy` |
| SG Total・アクティビティ量 | 📊 | `bi-bar-chart` |

### 記録・日誌関連

| 機能 | アイコン | クラス名 |
|------|----------|----------|
| 日誌・ジャーナル | 📓 | `bi-journal` |
| 日誌追加 | 📓+ | `bi-journal-plus` |
| 日誌履歴 | 📖 | `bi-journal-text` |
| ノート・メモ | 📝 | `bi-file-text` |

### 練習・トレーニング関連

| 機能 | アイコン | クラス名 |
|------|----------|----------|
| トレーニング | ❤️ | `bi-heart-pulse` |
| ストップウォッチ・時間 | ⏱️ | `bi-stopwatch` |
| 時計 | 🕐 | `bi-clock` |
| カレンダー | 📅 | `bi-calendar` |
| カレンダー（日付選択） | 📅 | `bi-calendar-event` |

### コンテンツ・共有関連

| 機能 | アイコン | クラス名 |
|------|----------|----------|
| 共有 | 🔗 | `bi-share` |
| コンテンツ共有アナウンス | 📢 | `bi-megaphone` |
| コメント | 💬 | `bi-chat` |
| いいね | ❤️ | `bi-heart` |

### アクション関連

| 機能 | アイコン | クラス名 |
|------|----------|----------|
| 追加 | ➕ | `bi-plus` または `bi-plus-circle` |
| 編集 | ✏️ | `bi-pencil` |
| 削除 | 🗑️ | `bi-trash` |
| 保存 | 💾 | `bi-save` |
| コピー | 📋 | `bi-clipboard` |
| ダウンロード | ⬇️ | `bi-download` |

### ステータス関連

| 機能 | アイコン | クラス名 |
|------|----------|----------|
| 成功・チェック | ✓ | `bi-check` または `bi-check-circle` |
| エラー・警告 | ⚠️ | `bi-exclamation-triangle` |
| 情報 | ℹ️ | `bi-info-circle` |

### 認証関連

| 機能 | アイコン | クラス名 |
|------|----------|----------|
| ログイン | 🔑 | `bi-box-arrow-in-right` |
| ログアウト | 🚪 | `bi-box-arrow-right` |
| パスワード | 🔒 | `bi-lock` |

---

## グループ機能専用アイコン

| 画面・機能 | アイコン | クラス名 | 説明 |
|------------|----------|----------|------|
| グループTOP（ホーム） | 🏠 | `bi-house` | グループのメイン画面へ |
| メンバータブ | 👥 | `bi-people` | メンバー一覧を表示 |
| メンバー詳細 | 👤 | `bi-person-fill` | 個別メンバーのアバター |
| 共有コンテンツ | 🔗 | `bi-share` | 共有されたコンテンツ |
| ランキング | 🏆 | `bi-trophy` | スコアランキング |
| 比較 | 📊 | `bi-bar-chart` | メンバー間の比較 |
| マイページ | 🪪 | `bi-person-badge` | グループ内の自分のページ |
| 設定 | ⚙️ | `bi-gear` | グループ設定 |

---

## 使用例

### TypeScript/React

```tsx
// 正しい使用法
<i className="bi bi-people" aria-hidden="true" />

// タブ定義
const tabs = [
  { value: 'members', label: 'メンバー', icon: 'bi-people' },
  { value: 'rankings', label: 'ランキング', icon: 'bi-trophy' },
  { value: 'comparison', label: '比較', icon: 'bi-bar-chart' },
];

// 動的な使用
{tabs.map((tab) => (
  <button key={tab.value}>
    <i className={`bi ${tab.icon}`} aria-hidden="true" />
    <span>{tab.label}</span>
  </button>
))}
```

---

## 変更履歴

| 日付 | 変更内容 |
|------|----------|
| 2025-12-03 | 初版作成。グループ機能のアイコンを統一 |

---

## 重要なルール

1. **同じ機能には同じアイコン**: 「メンバー一覧」は全画面で `bi-people` を使用
2. **aria-hidden="true"**: 装飾的アイコンには必ず設定
3. **セマンティクス**: アイコンのみの場合は `aria-label` を追加
4. **一貫性を最優先**: 新しいアイコンを追加する前に、このガイドラインを確認
