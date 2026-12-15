# Firebase Hosting コスト最適化ガイド

## 概要
2025年12月12日頃から Firebase Hosting のダウンロード料金が急増した問題の原因と対策をまとめた文書です。

## 問題の原因

### 1. 不適切なキャッシュ設定
- **index.html に `no-cache` が設定されていた**
  - SPA（Single Page Application）のため、すべてのページ遷移で index.html が読み込まれる
  - キャッシュされないため、毎回サーバーからダウンロードが発生
  - 影響度: **極めて高い** 🔴

### 2. JSON静的ファイルのキャッシュヘッダー未設定
- `jga_ratings.json` (11KB)
- `sg_reference_data.json` (33KB)
- これらのファイルにキャッシュヘッダーが設定されていなかった
- 影響度: **中程度** 🟡

### 3. Google Analytics の即時読み込み
- `<head>` タグ内で Google Analytics を同期的に読み込んでいた
- 毎回の訪問で外部スクリプトがダウンロードされる
- 影響度: **中程度** 🟡

## 実施した対策

### 1. firebase.json のキャッシュ設定を最適化

```json
{
  "hosting": {
    "headers": [
      {
        "source": "**/*.@(jpg|jpeg|gif|png|svg|webp|js|css|woff|woff2|ttf|otf)",
        "headers": [
          {
            "key": "Cache-Control",
            "value": "max-age=31536000, immutable"
          }
        ]
      },
      {
        "source": "**/*.@(json|xml|txt)",
        "headers": [
          {
            "key": "Cache-Control",
            "value": "max-age=3600, must-revalidate"
          }
        ]
      },
      {
        "source": "**/*.html",
        "headers": [
          {
            "key": "Cache-Control",
            "value": "max-age=300, must-revalidate"
          }
        ]
      },
      {
        "source": "/",
        "headers": [
          {
            "key": "Cache-Control",
            "value": "max-age=300, must-revalidate"
          }
        ]
      }
    ]
  }
}
```

**変更点:**
- **静的アセット**: `max-age=31536000, immutable` (1年間キャッシュ、変更不可)
- **JSON/XML/TXT**: `max-age=3600, must-revalidate` (1時間キャッシュ、再検証必要)
- **HTML ファイル**: `max-age=300, must-revalidate` (5分間キャッシュ、再検証必要)
- **ルートパス**: `max-age=300, must-revalidate` (5分間キャッシュ、再検証必要)

### 2. Google Analytics を遅延読み込みに変更

**変更前:** `<head>` タグ内で即時読み込み
```html
<head>
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-BLM9FFDN37"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag() { dataLayer.push(arguments); }
    gtag('js', new Date());
    gtag('config', 'G-BLM9FFDN37');
  </script>
</head>
```

**変更後:** `<body>` 末尾でページロード後2秒待機して読み込み
```html
<body>
  <!-- Google Analytics - Deferred Loading -->
  <script>
    window.addEventListener('load', function() {
      setTimeout(function() {
        var script = document.createElement('script');
        script.async = true;
        script.src = 'https://www.googletagmanager.com/gtag/js?id=G-BLM9FFDN37';
        document.head.appendChild(script);
        
        window.dataLayer = window.dataLayer || [];
        function gtag(){dataLayer.push(arguments);}
        gtag('js', new Date());
        gtag('config', 'G-BLM9FFDN37');
      }, 2000);
    });
  </script>
</body>
```

**効果:**
- ページの初期表示が高速化
- Google Analytics のダウンロードは必要時のみ発生
- ユーザー体験の向上

### 3. Vite ビルド設定の最適化

**vite.config.ts に追加:**
```typescript
build: {
  // 本番環境ではソースマップを無効化してファイルサイズとダウンロードコストを削減
  sourcemap: false,
  // チャンク分割の最適化
  rollupOptions: {
    output: {
      manualChunks: {
        'vendor-react': ['react', 'react-dom', 'react-router-dom'],
        'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore'],
        'vendor-ui': ['bootstrap', 'bootstrap-icons'],
      },
    },
  },
  // チャンクサイズ警告のしきい値を設定
  chunkSizeWarningLimit: 600,
}
```

**効果:**
- ベンダーライブラリを適切に分割してキャッシュ効率を向上
- 不要なソースマップの生成を防止
- ファイルサイズの削減

## 期待される効果

### コスト削減の試算

**前提条件:**
- 月間訪問者: 1,000人
- 1人あたり平均ページビュー: 10ページ
- index.html のサイズ: 5KB

**変更前:**
- index.html: 10,000回 × 5KB = 50MB
- JSON ファイル: 10,000回 × 44KB = 440MB
- **合計: 約490MB/月**

**変更後 (5分間キャッシュの場合):**
- index.html: キャッシュヒット率90% → 1,000回 × 5KB = 5MB
- JSON ファイル: キャッシュヒット率95% → 500回 × 44KB = 22MB
- **合計: 約27MB/月**

**削減率: 約94%** 🎉

Firebase Hosting の料金:
- 10GB/月まで無料
- 超過分: $0.15/GB

**月間コスト削減:**
- 変更前: $0 (無料枠内)
- 変更後: $0 (無料枠内)
- しかし、今後のスケールを考慮すると大幅なコスト削減効果が期待できる

## モニタリング方法

### 1. Firebase Console で確認

```bash
# Firebase Console にアクセス
https://console.firebase.google.com/project/sg-tracker-prod/hosting
```

**確認項目:**
- 日次・月次のデータ転送量
- リクエスト数の推移
- 帯域幅の使用状況

### 2. GCP Cloud Monitoring で確認

```bash
# GCP Console にアクセス
https://console.cloud.google.com/monitoring?project=sg-tracker-prod
```

**メトリクス:**
- `firebase.googleapis.com/hosting/sent_bytes_count` (送信バイト数)
- `firebase.googleapis.com/hosting/request_count` (リクエスト数)

### 3. Firebase CLI でログを確認

```bash
# Firebase プロジェクトを設定
cd /path/to/frontend
firebase use sg-tracker-prod

# Hosting の使用状況を確認
firebase hosting:channel:list
```

### 4. レスポンスヘッダーの確認

ブラウザの開発者ツールで確認:

```bash
# キャッシュヘッダーが正しく設定されているか確認
curl -I https://sg-tracker-prod.web.app/
curl -I https://sg-tracker-prod.web.app/jga_ratings.json
curl -I https://sg-tracker-prod.web.app/assets/index-*.js
```

**期待されるヘッダー:**
- HTML: `Cache-Control: max-age=300, must-revalidate`
- JSON: `Cache-Control: max-age=3600, must-revalidate`
- JS/CSS: `Cache-Control: max-age=31536000, immutable`

## デプロイ手順

1. **変更内容の確認**
   ```bash
   cd /Users/user/Applications/SG\ Tracker/SG-Tracker-New
   git status
   ```

2. **ローカルでビルドとテスト**
   ```bash
   cd frontend
   npm run build
   
   # Firebase エミュレータでテスト（オプション）
   firebase emulators:start --only hosting
   ```

3. **変更をコミット**
   ```bash
   git add frontend/firebase.json frontend/index.html frontend/vite.config.ts
   git commit -m "fix: optimize Firebase Hosting cache headers and reduce download costs"
   ```

4. **Dev ブランチにプッシュ**
   ```bash
   git push origin Dev
   ```

5. **動作確認後、Main ブランチにマージ**
   ```bash
   ./merge-to-main.sh
   ```

6. **GitHub Actions で自動デプロイ**
   - Main ブランチへのプッシュで自動的にデプロイが開始される
   - GitHub Actions のログで成功を確認

7. **デプロイ後の確認**
   ```bash
   # レスポンスヘッダーの確認
   curl -I https://sg-tracker-prod.web.app/
   
   # ブラウザで実際にアクセスして動作確認
   open https://sg-tracker-prod.web.app/
   ```

## 今後の推奨事項

### 1. CDN の活用を検討
Firebase Hosting は既に Google の CDN を使用していますが、さらなる最適化のために:
- 画像の WebP 形式への変換
- 画像の遅延読み込み（Lazy Loading）の実装

### 2. Service Worker の実装
PWA（Progressive Web App）機能を有効化してオフライン対応:
- `vite.config.ts` の VitePWA プラグインを有効化
- より積極的なキャッシュ戦略の実装

### 3. 定期的なモニタリング
- 週次でダウンロード量を確認
- 異常な増加があった場合はアラートを設定
- GCP の予算アラートを設定（月額$5など）

### 4. ファイルサイズの最適化
- 未使用のコードの削除
- Tree shaking の効果を最大化
- Bootstrap の必要な部分のみをインポート

### 5. 画像の最適化
```bash
# 画像サイズの確認
cd frontend/dist
du -sh img/
du -sh *.png

# 大きい画像があれば圧縮を検討
```

## トラブルシューティング

### キャッシュが効いているか確認できない場合

```bash
# ブラウザのキャッシュをクリアしてからアクセス
# Chrome: Cmd+Shift+Delete

# curl で確認（キャッシュなし）
curl -I https://sg-tracker-prod.web.app/ | grep -i cache-control
```

### デプロイ後もキャッシュヘッダーが変わらない場合

```bash
# Firebase Hosting のキャッシュをクリア（Firebase Console から）
# または再デプロイ
cd frontend
firebase deploy --only hosting
```

### ダウンロード量が依然として高い場合

1. **Firebase Console で詳細を確認**
   - どのファイルが頻繁にダウンロードされているか
   - どの地域からのアクセスが多いか

2. **Google Analytics で確認**
   - ボットによるアクセスがないか
   - 特定のページに異常なアクセスがないか

3. **robots.txt の確認**
   - クローラーが適切にブロックされているか

## 参考リンク

- [Firebase Hosting Documentation](https://firebase.google.com/docs/hosting)
- [HTTP Caching - MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching)
- [Cache-Control Header](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Cache-Control)
- [Vite Build Optimization](https://vitejs.dev/guide/build.html)

## 変更履歴

| 日付 | 変更内容 | 担当者 |
|------|---------|--------|
| 2025-12-15 | 初版作成 - キャッシュ設定最適化、GA遅延読み込み、Viteビルド最適化 | GitHub Copilot |

---

**注意:** この文書は定期的に更新し、最新の状態を保つようにしてください。
