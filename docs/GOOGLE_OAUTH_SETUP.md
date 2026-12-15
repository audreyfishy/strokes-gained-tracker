# Google OAuth 申請ガイド

## 概要
このドキュメントは、SG TrackerのGoogle OAuth同意画面を本番環境に移行するための手順を説明します。

---

## 前提条件

1. **Google Cloud プロジェクト**: `sg-tracker-prod`
2. **Firebase プロジェクト**: `sg-tracker-prod`
3. **本番環境URL**: `https://sg-tracker-prod.web.app`
4. **OAuth クライアントID**: Firebase Authentication で自動生成済み

---

## 申請に必要な情報

### 1. アプリケーション情報

| 項目 | 内容 |
|------|------|
| **アプリ名** | SG Tracker |
| **アプリのロゴ** | `/public/favicon.svg` (準備済み) |
| **アプリケーションのホームページ** | `https://sg-tracker-prod.web.app/` |
| **プライバシーポリシーURL** | `https://sg-tracker-prod.web.app/privacy-policy.html` |
| **利用規約URL** | `https://sg-tracker-prod.web.app/terms-of-service.html` |

### 2. サポート連絡先

| 項目 | 内容 |
|------|------|
| **サポートメール** | strokes.gained.tracker@gmail.com |
| **開発者の連絡先メール** | strokes.gained.tracker@gmail.com |

### 3. OAuth スコープ (要求する権限)

SG Trackerは以下のスコープのみを使用します:

| スコープ | 理由 |
|----------|------|
| `email` | ユーザー識別とアカウント管理に必要 |
| `profile` | ユーザー名とプロフィール写真の表示に使用 |
| `openid` | OpenID Connect認証に必要 |

**注**: 機密性の高いスコープは使用していません。

### 4. 承認済みドメイン

以下のドメインを承認済みドメインとして登録:

- `sg-tracker-prod.web.app`
- `sg-tracker-prod.firebaseapp.com`

### 5. リダイレクトURI

Firebase Authenticationが自動生成したリダイレクトURIを使用:

- `https://sg-tracker-prod.web.app/__/auth/handler`
- `https://sg-tracker-prod.firebaseapp.com/__/auth/handler`

---

## 申請手順

### ステップ 1: Google Cloud Console にアクセス

1. [Google Cloud Console](https://console.cloud.google.com/) にアクセス
2. プロジェクト `sg-tracker-prod` を選択

### ステップ 2: OAuth 同意画面の設定

1. 左側メニューから「APIとサービス」→「OAuth 同意画面」を選択
2. 現在「テスト」モードになっている場合、「本番環境に公開」ボタンをクリック

### ステップ 3: アプリ情報の入力

#### 基本情報

```
アプリ名: SG Tracker
ユーザーサポートのメールアドレス: strokes.gained.tracker@gmail.com
アプリのロゴ: (120x120px の PNG/JPG をアップロード)
```

#### アプリケーションのホームページ

```
https://sg-tracker-prod.web.app/
```

#### アプリのプライバシーポリシーのリンク

```
https://sg-tracker-prod.web.app/privacy-policy.html
```

#### アプリの利用規約のリンク

```
https://sg-tracker-prod.web.app/terms-of-service.html
```

#### 承認済みドメイン

```
sg-tracker-prod.web.app
sg-tracker-prod.firebaseapp.com
```

#### デベロッパーの連絡先情報

```
strokes.gained.tracker@gmail.com
```

### ステップ 4: スコープの確認

「スコープ」セクションで以下が含まれていることを確認:

- `https://www.googleapis.com/auth/userinfo.email`
- `https://www.googleapis.com/auth/userinfo.profile`
- `openid`

これらは Firebase Authentication が自動的に使用する標準的なスコープです。

### ステップ 5: 審査の申請

1. 「本番環境に公開」ボタンをクリック
2. 確認ダイアログで内容を確認
3. 「公開」をクリック

### ステップ 6: 確認事項(申請後)

- **審査期間**: 通常のスコープのみの場合、即座に承認される可能性が高い
- **機密性の高いスコープ**: 使用していないため、Googleの厳格な審査は不要
- **テストユーザーの削除**: 本番公開後、テストユーザーは不要になります

---

## トラブルシューティング

### 問題1: 「承認済みドメインを追加できない」

**解決策**:
1. Firebase Hosting でカスタムドメインを設定済みか確認
2. ドメインの所有権を確認(TXTレコード)
3. ドメイン検証が完了するまで待つ(最大48時間)

### 問題2: 「プライバシーポリシーのリンクが無効」

**解決策**:
1. URLが公開アクセス可能か確認
2. HTTPSプロトコルを使用しているか確認
3. ブラウザで実際にアクセスできるかテスト

### 問題3: 「アプリのロゴをアップロードできない」

**要件**:
- 形式: PNG または JPG
- サイズ: 正確に 120x120 ピクセル
- ファイルサイズ: 1MB以下
- 背景: 透過または白背景推奨

**現在のロゴパス**: `/frontend/public/favicon.svg`

ロゴを120x120pxのPNGに変換する必要があります。

---

## 申請後の確認

### 1. ユーザーの同意画面テスト

本番公開後、新規ユーザーでログインテスト:

1. ブラウザのシークレットモードを開く
2. `https://sg-tracker-prod.web.app/login` にアクセス
3. 「Googleでログイン」をクリック
4. 同意画面が正しく表示されることを確認

確認項目:
- ✅ アプリ名が「SG Tracker」と表示される
- ✅ アプリのロゴが表示される
- ✅ 「このアプリは確認されていません」警告が表示されない
- ✅ プライバシーポリシーと利用規約のリンクが機能する

### 2. 既存ユーザーへの影響

既存のテストユーザーは:
- 再認証は不要
- 既存のセッションは有効のまま
- データは影響を受けない

---

## カスタムドメインの設定(オプション)

より良いSEOとブランディングのため、カスタムドメイン(`sg-tracker.com`)の設定を推奨します。

### 手順

1. **ドメインの購入**: Google Domains, Namecheap, お名前.com など
2. **Firebase Hosting でカスタムドメイン追加**:
   ```bash
   firebase hosting:channel:deploy production --domain sg-tracker.com
   ```
3. **DNS設定**:
   - Aレコード: Firebase Hosting のIPアドレスを指定
   - TXTレコード: ドメイン所有権の確認
4. **SSL証明書**: Firebase が自動的にプロビジョニング(最大24時間)

### カスタムドメイン使用後の更新

以下のファイルを更新:

- `frontend/index.html`: canonical URL, OG URL
- `frontend/public/sitemap.xml`: 全てのURL
- `frontend/public/robots.txt`: Sitemap URL
- Google Cloud Console: 承認済みドメインに `sg-tracker.com` を追加
- OAuth リダイレクトURI: `https://sg-tracker.com/__/auth/handler` を追加

---

## チェックリスト

申請前に以下を確認:

- [ ] プライバシーポリシーが公開されている
- [ ] 利用規約が公開されている
- [ ] sitemap.xml が公開されている
- [ ] robots.txt が適切に設定されている
- [ ] アプリのロゴ(120x120px PNG)を準備
- [ ] サポートメールアドレスが有効
- [ ] 本番環境URLでアクセスできる
- [ ] Firebase Authentication が正常に動作している

---

## 追加リソース

### 公式ドキュメント

- [Google OAuth 同意画面の設定](https://support.google.com/cloud/answer/6158849)
- [Firebase Authentication - Google ログイン](https://firebase.google.com/docs/auth/web/google-signin)
- [OAuth 2.0 スコープ](https://developers.google.com/identity/protocols/oauth2/scopes)

### SG Tracker 関連ドキュメント

- [デプロイガイド](./DEPLOYMENT.md)
- [Google Sign-In セットアップ](../frontend/GOOGLE_SIGNIN_SETUP.md)

---

## 質問が必要な情報

以下の情報を確認してください:

1. **アプリのロゴ**: 120x120px のPNG/JPG形式で準備できますか?
   - 現在のSVGロゴを変換する必要があります

2. **カスタムドメイン**: `sg-tracker.com` を購入しますか?
   - 購入する場合: ドメインレジストラを教えてください
   - 購入しない場合: `.web.app` ドメインで継続します

3. **サポート体制**: `strokes.gained.tracker@gmail.com` で問い合わせ対応できますか?
   - はい/いいえ
   - 別のメールアドレスを使用する場合は教えてください

4. **アプリの説明文**: OAuth同意画面に表示する簡潔な説明(140文字以内)
   - 提案: 「ゴルフのStrokes Gained分析でスコアアップをサポート。ラウンドデータを記録して、科学的にゴルフ上達を目指しましょう。」

---

## 次のステップ

1. このドキュメントの内容を確認
2. 必要な情報を準備
3. Google Cloud Console で OAuth 同意画面を設定
4. 本番環境に公開
5. 動作確認

設定後、このドキュメントの「確認事項」セクションに従ってテストしてください。
