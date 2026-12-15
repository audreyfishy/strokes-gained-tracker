# Firebase メール送信のスパム対策

## 問題

Firebase Authentication から送信されるメール（確認メール、パスワードリセット等）が、
Gmailなどのメールサービスでスパム扱いされることがあります。

## 原因

デフォルトの送信元アドレス `noreply@sg-tracker-prod.firebaseapp.com` は：
- カスタムドメインではないため信頼性が低い
- SPF/DKIM 認証がユーザーのドメインと一致しない

## 解決方法

### 方法 1: カスタムドメインでのメール送信（推奨）

#### ステップ 1: Firebase Console でカスタムドメインを設定
1. [Firebase Console](https://console.firebase.google.com) にアクセス
2. **sg-tracker-prod** プロジェクトを選択
3. **Authentication** > **Templates** を選択
4. **SMTP設定をカスタマイズ** をクリック

#### ステップ 2: カスタム SMTP サーバーを設定
SendGrid, Mailgun, Amazon SES などを使用:

```
SMTP ホスト: smtp.sendgrid.net
SMTP ポート: 587
ユーザー名: apikey
パスワード: [SendGrid API Key]
送信元: noreply@sg-tracker.com
```

#### ステップ 3: DNS レコードを設定
ドメイン `sg-tracker.com` に以下を追加:

**SPF レコード:**
```
v=spf1 include:sendgrid.net ~all
```

**DKIM レコード:**
SendGrid が生成したCNAMEレコードを追加

### 方法 2: Firebase のテンプレートをカスタマイズ

1. Firebase Console > Authentication > Templates
2. 各テンプレートを編集:
   - 件名を分かりやすく（例: 「[SG Tracker] メールアドレスの確認」）
   - 本文にブランド情報を追加
   - プレーンテキスト版も設定

### 方法 3: ユーザーへの案内（現在実装済み）

アプリ内で以下を表示:
- 送信元メールアドレス: `noreply@sg-tracker-prod.firebaseapp.com`
- 迷惑メールフォルダの確認を促すメッセージ

## 現在の実装状態

✅ **完了:**
- SignUp.tsx: 送信元アドレスと迷惑メール確認の案内を表示
- ResetPassword.tsx: 送信元アドレスと迷惑メール確認の案内を表示

⏳ **未実装（推奨）:**
- カスタムSMTPサーバーの設定
- カスタムドメインからの送信

## 参考リンク

- [Firebase Authentication メールテンプレートのカスタマイズ](https://firebase.google.com/docs/auth/web/passing-state-in-email-actions)
- [Firebase Custom SMTP 設定](https://firebase.google.com/docs/auth/email-custom-smtp)
- [SendGrid + Firebase 連携ガイド](https://sendgrid.com/docs/for-developers/sending-email/firebase/)
