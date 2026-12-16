# Google Search Console セットアップガイド

## 概要
このドキュメントは、SG TrackerをGoogle検索に表示させるための手順を説明します。

---

## Google検索に表示されない理由

現在、以下の理由でGoogle検索に表示されていません:

1. **Google Search Consoleに登録されていない**
   - Googleはサイトの存在を知らない
   - インデックス登録されていない

2. **カスタムドメインではない** (優先度: 中)
   - `.web.app` ドメインは検索順位が上がりにくい
   - `sg-tracker.com` のようなカスタムドメインが推奨

3. **被リンクがない**
   - 外部サイトからのリンクがない
   - ドメインオーソリティが低い

---

## セットアップ手順

### ステップ 1: Google Search Console にサイトを登録

#### 1.1 Search Console にアクセス

1. [Google Search Console](https://search.google.com/search-console) にアクセス
2. Googleアカウントでログイン

#### 1.2 プロパティを追加

1. 「プロパティを追加」をクリック
2. 「URLプレフィックス」を選択
3. URLを入力: `https://your-project-id.web.app`
4. 「続行」をクリック

#### 1.3 所有権の確認

**推奨方法: HTMLファイルアップロード**

1. Search Consoleが提供するHTMLファイルをダウンロード
   - 例: `googleXXXXXXXXXXXXXXXX.html`
2. ファイルを `frontend/public/` フォルダに配置
3. デプロイ後、以下のURLでアクセス可能になります:
   ```
   https://your-project-id.web.app/googleXXXXXXXXXXXXXXXX.html
   ```
4. Search Consoleで「確認」をクリック

**代替方法: HTMLタグ**

`frontend/index.html` の `<head>` セクションに追加:

```html
<meta name="google-site-verification" content="XXXXXXXXXXXXXXXXXXXXXXXX" />
```

### ステップ 2: sitemap.xml を送信

#### 2.1 sitemap.xml の確認

既に作成済み: `/frontend/public/sitemap.xml`

URLでアクセス可能:
```
https://your-project-id.web.app/sitemap.xml
```

#### 2.2 Search Console で送信

1. Search Console の左メニューから「サイトマップ」を選択
2. 「新しいサイトマップの追加」に `sitemap.xml` と入力
3. 「送信」をクリック

#### 2.3 確認

- ステータスが「成功しました」になることを確認
- 検出されたURLの数を確認(現在は3つ: ホーム、プライバシーポリシー、利用規約)

### ステップ 3: URL検査ツールでインデックス登録をリクエスト

#### 主要ページのインデックス登録

1. Search Console の「URL検査」を開く
2. 以下のURLを1つずつ検査:
   ```
   https://your-project-id.web.app/
   https://your-project-id.web.app/privacy-policy.html
   https://your-project-id.web.app/terms-of-service.html
   ```
3. 各URLで「インデックス登録をリクエスト」をクリック

### ステップ 4: robots.txt の確認

既に設定済み: `/frontend/public/robots.txt`

確認事項:
- ✅ ランディングページを許可
- ✅ プライバシーポリシーと利用規約を許可
- ✅ 認証ページとアプリ内部ページをブロック
- ✅ sitemap.xmlへのリンクを追加

#### robots.txt に sitemap を追加

`/frontend/public/robots.txt` の最後に追加:

```
# Sitemap
Sitemap: https://your-project-id.web.app/sitemap.xml
```

---

## SEO改善施策

### 1. メタタグの最適化 ✅ 完了

- ✅ タイトル、説明文、キーワードを設定
- ✅ Open Graph タグ(Facebook, Twitter)を設定
- ✅ Structured Data (JSON-LD)を設定

### 2. コンテンツの充実

現在不足しているページ:

#### ランディングページ(推奨)

`/frontend/public/landing.html` を作成:

- サービスの紹介
- 主要機能の説明
- スクリーンショット
- ユーザーの声(今後追加)
- CTA(Call-to-Action): 「無料で始める」ボタン

#### ブログ/記事ページ(今後の追加候補)

- 「Strokes Gainedとは?」
- 「ゴルフのスコアアップ方法」
- 「データ分析でゴルフ上達」

これらのコンテンツページは検索流入を増やします。

### 3. パフォーマンス最適化

#### Core Web Vitals の改善

Google PageSpeed Insights でテスト:
```
https://pagespeed.web.dev/
```

確認項目:
- LCP (Largest Contentful Paint): 2.5秒以下
- FID (First Input Delay): 100ms以下
- CLS (Cumulative Layout Shift): 0.1以下

#### 画像の最適化

- OG画像を作成: `/frontend/public/og-image.png` (1200x630px)
- ファビコンを最適化
- スクリーンショットを圧縮

### 4. 被リンクの獲得

#### ソーシャルメディア

- Twitter/X でアカウント作成
- Instagram でゴルフコミュニティに参加
- Reddit r/golf でシェア

#### ディレクトリ登録

- Product Hunt に登録
- Indie Hackers に登録
- ゴルフ関連フォーラムで紹介

---

## カスタムドメインの設定(推奨)

### メリット

1. **SEOに有利**
   - `.com` ドメインは信頼性が高い
   - 覚えやすいURLでブランディング向上

2. **Google検索ランキング**
   - カスタムドメインの方が上位表示されやすい
   - ドメインエイジ(年齢)が評価される

3. **ソーシャルシェア**
   - 短いURLでシェアしやすい
   - プロフェッショナルな印象

### ドメイン候補

- `sg-tracker.com` (推奨)
- `sgtracker.com`
- `strokesgained-tracker.com`

### ドメイン購入先

- **Google Domains** (終了予定 → Squarespace に移行)
- **Namecheap**: 約1,200円/年
- **お名前.com**: 約1,500円/年
- **Cloudflare**: 約1,000円/年(最安)

### Firebase Hosting でカスタムドメイン設定

1. Firebase Console → Hosting を開く
2. 「カスタムドメインを追加」をクリック
3. ドメイン名を入力: `sg-tracker.com`
4. DNSレコードを設定:
   ```
   A    @    151.101.1.195
   A    @    151.101.65.195
   TXT  @    [Firebase提供の確認コード]
   ```
5. SSL証明書が自動プロビジョニング(最大24時間)
6. 確認後、`www.sg-tracker.com` も追加

---

## インデックス登録の確認

### 1. Google検索でチェック

以下のクエリで検索:

```
site:your-project-id.web.app
```

結果が表示されればインデックス済み。

### 2. Search Console でチェック

「カバレッジ」レポートで:
- 有効なページ数を確認
- エラーや警告がないか確認

### 3. インデックス登録にかかる時間

- **通常**: 1〜7日
- **早い場合**: 数時間
- **遅い場合**: 2週間〜1ヶ月

### インデックスを早める方法

1. sitemap.xml を送信
2. URL検査ツールで手動リクエスト
3. 外部サイトからリンクを貼る
4. 定期的にコンテンツを更新

---

## 検索順位を上げる施策

### 1. キーワード戦略

#### ターゲットキーワード

- **メイン**: "Strokes Gained", "SG ゴルフ", "ストロークスゲインド"
- **ロングテール**: 
  - "ゴルフ スコア 分析 アプリ"
  - "ゴルフ データ 記録"
  - "SG計算 無料"
  - "ゴルフ 上達 データ"

#### キーワード配置

- ✅ タイトルタグ
- ✅ メタディスクリプション
- ✅ H1タグ
- ⬜ コンテンツ内(ランディングページ作成時)

### 2. コンテンツマーケティング

#### ブログ記事案

1. 「Strokes Gainedとは? 初心者向け完全ガイド」
2. 「データ分析で見つけるゴルフの弱点」
3. 「プロも使うSG分析でスコアアップ」
4. 「ゴルフ練習を効率化する方法」

### 3. ソーシャルシグナル

- Twitter/X でハッシュタグ: #ゴルフ #SG #ストロークスゲインド
- YouTube でデモ動画を公開
- Golf Digest, みんなのゴルフダイジェストに投稿

---

## トラブルシューティング

### 問題1: インデックスされない

**原因**:
- robots.txt でブロックされている
- noindex タグが設定されている
- ページが見つからない(404)

**解決策**:
1. robots.txt を確認
2. `<meta name="robots" content="index, follow" />` を確認
3. URL検査ツールでクロールエラーを確認

### 問題2: 検索順位が低い

**原因**:
- 競合が強い
- コンテンツが少ない
- 被リンクがない

**解決策**:
1. ロングテールキーワードを狙う
2. コンテンツを充実させる
3. ソーシャルメディアで拡散

### 問題3: sitemap.xml がエラー

**原因**:
- URLが間違っている
- アクセスできない
- 形式が正しくない

**解決策**:
1. sitemap.xml に直接アクセスしてテスト
2. [XML Sitemap Validator](https://www.xml-sitemaps.com/validate-xml-sitemap.html) で検証
3. 修正してデプロイ

---

## チェックリスト

### 初期設定

- [ ] Google Search Console にサイト登録
- [ ] 所有権の確認
- [ ] sitemap.xml を送信
- [ ] robots.txt に Sitemap を追加
- [ ] 主要ページのインデックス登録をリクエスト

### SEO最適化

- [x] メタタグの設定
- [x] Structured Data の設定
- [ ] OG画像の作成(1200x630px)
- [ ] ランディングページの作成
- [ ] パフォーマンス最適化(PageSpeed)

### コンテンツ

- [ ] ランディングページ
- [ ] ブログ記事(最低3記事)
- [ ] スクリーンショット
- [ ] 使い方ガイド

### プロモーション

- [ ] ソーシャルメディアアカウント作成
- [ ] Product Hunt に登録
- [ ] ゴルフフォーラムで紹介
- [ ] プレスリリース配信(オプション)

---

## 次のステップ

1. **即座に実行**:
   - Google Search Console に登録
   - sitemap.xml を送信
   - URL検査ツールでインデックスリクエスト

2. **1週間以内**:
   - OG画像を作成
   - robots.txt に Sitemap 追加
   - ランディングページを作成

3. **1ヶ月以内**:
   - カスタムドメイン購入(オプション)
   - ブログ記事を3本公開
   - ソーシャルメディアで拡散

4. **継続的に**:
   - 週1回のコンテンツ更新
   - 月1回のSEOレポート確認
   - ユーザーフィードバックを反映

---

## 参考リンク

- [Google Search Console](https://search.google.com/search-console)
- [Google PageSpeed Insights](https://pagespeed.web.dev/)
- [XML Sitemap Validator](https://www.xml-sitemaps.com/validate-xml-sitemap.html)
- [Schema.org](https://schema.org/)
- [Open Graph Protocol](https://ogp.me/)

---

## 質問事項

1. **カスタムドメイン**: `sg-tracker.com` を購入しますか?
   - はい/いいえ
   - 予算: 約1,000〜1,500円/年

2. **OG画像**: デザイン案はありますか?
   - ロゴ + アプリスクリーンショット + キャッチコピー
   - 作成をサポートできます

3. **ランディングページ**: 作成しますか?
   - シンプルな1ページ
   - または既存のホーム画面を改善

4. **ブログ**: 記事作成のサポートが必要ですか?
   - 技術的な内容
   - または一般ユーザー向け

設定を進めましょう!
