# SG Tracker ドキュメントインデックス

**最終更新**: 2025年12月15日

---

## 📚 ドキュメント一覧

### 🎯 主要仕様書（AI駆動開発用）

これらのドキュメントがシステム全体を理解するための主要リファレンスです。

| ドキュメント | 説明 | 対象者 |
|------------|------|--------|
| **[SPECIFICATION.md](./SPECIFICATION.md)** | **メイン仕様書** - システム全体の包括的な仕様 | 全員 |
| **[API_SPECIFICATION.md](./API_SPECIFICATION.md)** | REST API仕様の詳細 | バックエンド/フロントエンド開発者 |
| **[BACKEND_SPECIFICATION.md](./BACKEND_SPECIFICATION.md)** | バックエンド実装仕様 | バックエンド開発者 |
| **[FRONTEND_SPECIFICATION.md](./FRONTEND_SPECIFICATION.md)** | フロントエンド実装仕様 | フロントエンド開発者 |
| **[SG_CALCULATION_SPEC.md](./SG_CALCULATION_SPEC.md)** | Strokes Gained計算ロジック詳細 | 開発者/ドメインエキスパート |
| **[DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md)** | Firestoreデータベース設計 | バックエンド開発者 |

### 📋 機能仕様書

| ドキュメント | 説明 |
|------------|------|
| [GROUP_FEATURE_SPECIFICATION.md](./GROUP_FEATURE_SPECIFICATION.md) | グループ機能の詳細仕様 |
| [GROUP_IMPLEMENTATION_REPORT.md](./GROUP_IMPLEMENTATION_REPORT.md) | グループ機能実装レポート（27 APIエンドポイント） |
| [MULTIPLE_COURSES_SUPPORT.md](./MULTIPLE_COURSES_SUPPORT.md) | 複数コース（3コース以上）対応ガイド |
| [SG_DATA_IMPORT.md](./SG_DATA_IMPORT.md) | Excel SGデータインポート仕様 |

### 🛠️ 開発ガイド

| ドキュメント | 説明 |
|------------|------|
| [CSS_STYLE_GUIDELINES.md](./CSS_STYLE_GUIDELINES.md) | CSSスタイルガイドライン |
| [REQUIREMENTS.md](./REQUIREMENTS.md) | 初期要件定義書（参考用） |
| [PROGRESS.md](./PROGRESS.md) | 開発進捗トラッキング |

### 🔧 運用ガイド

| ドキュメント | 説明 |
|------------|------|
| [HOSTING_COST_OPTIMIZATION.md](./HOSTING_COST_OPTIMIZATION.md) | Firebase Hostingコスト最適化ガイド |
| [operations/FIRESTORE_BACKUP_COST.md](./operations/FIRESTORE_BACKUP_COST.md) | Firestoreバックアップのコスト計算 |
| [operations/LOCALSTORAGE_CAPACITY.md](./operations/LOCALSTORAGE_CAPACITY.md) | LocalStorageの容量と保存期間 |

### �📁 アーカイブ

古いドキュメントや統合済みドキュメントは `_trash/` フォルダに格納されています。

---

## 📖 ドキュメント構成

```
docs/
├── DOCUMENTATION_INDEX.md    # このファイル（インデックス）
│
├── [主要仕様書]
│   ├── SPECIFICATION.md      # メイン仕様書（包括的）
│   ├── API_SPECIFICATION.md  # API仕様
│   ├── BACKEND_SPECIFICATION.md   # バックエンド仕様
│   ├── FRONTEND_SPECIFICATION.md  # フロントエンド仕様
│   ├── SG_CALCULATION_SPEC.md     # SG計算仕様
│   └── DATABASE_SCHEMA.md         # DB設計
│
├── [機能仕様書]
│   ├── GROUP_FEATURE_SPECIFICATION.md
│   ├── GROUP_IMPLEMENTATION_REPORT.md
│   ├── MULTIPLE_COURSES_SUPPORT.md
│   └── SG_DATA_IMPORT.md
│
├── [開発ガイド]
│   ├── CSS_STYLE_GUIDELINES.md
│   ├── REQUIREMENTS.md
│   └── PROGRESS.md
│
└── _trash/                   # アーカイブ
    ├── firestore_schema.md   # 旧スキーマ（DATABASE_SCHEMA.mdに統合）
    ├── summary.txt           # 旧サマリー
    └── ...
```

---

## 🚀 クイックスタートガイド

### 新規開発者向け

1. **[SPECIFICATION.md](./SPECIFICATION.md)** を読んでシステム全体を把握
2. 担当領域に応じて詳細仕様を確認:
   - バックエンド: [BACKEND_SPECIFICATION.md](./BACKEND_SPECIFICATION.md)
   - フロントエンド: [FRONTEND_SPECIFICATION.md](./FRONTEND_SPECIFICATION.md)
   - API連携: [API_SPECIFICATION.md](./API_SPECIFICATION.md)

### AI駆動開発のためのコンテキスト提供

AI（Claude等）にシステムのコンテキストを提供する場合:

1. **基本コンテキスト**: `SPECIFICATION.md` を提供
2. **API開発時**: `API_SPECIFICATION.md` + `BACKEND_SPECIFICATION.md`
3. **UI開発時**: `FRONTEND_SPECIFICATION.md` + `CSS_STYLE_GUIDELINES.md`
4. **SG計算関連**: `SG_CALCULATION_SPEC.md`
5. **グループ機能**: `GROUP_FEATURE_SPECIFICATION.md`

---

## 📝 ドキュメント更新ルール

### 更新時の注意事項

1. 各ドキュメントの「最終更新」日付を更新
2. このインデックスファイルの日付も更新
3. 大きな変更は「改訂履歴」セクションに記録

### 新規ドキュメント追加時

1. このインデックスに追加
2. 適切なカテゴリに配置
3. 関連ドキュメントからのリンクを追加

### ドキュメント廃止時

1. `_trash/` に移動
2. このインデックスから削除
3. 統合先ドキュメントに注記を追加

---

## 📊 ドキュメントカバレッジ

| 領域 | カバー状況 | 主要ドキュメント |
|-----|----------|----------------|
| システム概要 | ✅ 完了 | SPECIFICATION.md |
| API仕様 | ✅ 完了 | API_SPECIFICATION.md |
| バックエンド | ✅ 完了 | BACKEND_SPECIFICATION.md |
| フロントエンド | ✅ 完了 | FRONTEND_SPECIFICATION.md |
| SG計算 | ✅ 完了 | SG_CALCULATION_SPEC.md |
| データベース | ✅ 完了 | DATABASE_SCHEMA.md |
| グループ機能 | ✅ 完了 | GROUP_FEATURE_SPECIFICATION.md |
| スタイリング | ✅ 完了 | CSS_STYLE_GUIDELINES.md |
| デプロイ | ⚠️ 部分的 | SPECIFICATION.md内 |
| テスト | ⏳ 未作成 | - |
| 運用・監視 | ⏳ 未作成 | - |

---

## 改訂履歴

| 日付 | 内容 |
|-----|------|
| 2025-12-15 | Firebase Hostingコスト最適化ガイド追加 |
| 2025-11-29 | 初版作成、主要仕様書の統合・整理完了 |

---

**以上**
