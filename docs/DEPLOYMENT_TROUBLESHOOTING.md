# デプロイメントトラブルシューティング

## Cloud Run デプロイエラーの解決知見

### 問題1: 環境変数とシークレットの型競合

#### エラーメッセージ
```
ERROR: (gcloud.run.deploy) Cannot update environment variable [VARIABLE_NAME] to string literal 
because it has already been set with a different type.
```

#### 原因
Cloud Runサービスで変数が既に異なる型（環境変数 vs シークレット参照）で設定されている場合に発生。

#### 解決方法
1. **問題の変数を特定:**
```bash
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format="value(spec.template.spec.containers[0].env)"
```

2. **既存のシークレット/環境変数を削除:**
```bash
# シークレットを削除
gcloud run services update SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --remove-secrets=VARIABLE_NAME

# 環境変数を削除
gcloud run services update SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --remove-env-vars=VARIABLE_NAME
```

3. **ワークフローを更新:**
```yaml
--remove-secrets=VAR1,VAR2 \
--update-env-vars KEY=value \
--update-secrets=/path=secret:version
```

#### ベストプラクティス
- `--clear-env-vars`と`--clear-secrets`は既存の設定をすべて削除するため、慎重に使用
- 代わりに`--remove-secrets`と`--remove-env-vars`で個別に削除
- デプロイ前に現在の設定を確認

---

### 問題2: Workload Identity vs サービスアカウントキー

#### 認証方式の選択

**Workload Identity（推奨）:**
```yaml
permissions:
  contents: read
  id-token: write  # 必須

- uses: google-github-actions/auth@v2
  with:
    workload_identity_provider: ${{ secrets.GCP_WORKLOAD_IDENTITY_PROVIDER }}
    service_account: ${{ secrets.GCP_SERVICE_ACCOUNT }}
```

**サービスアカウントキー（現在使用中）:**
```yaml
permissions:
  contents: read  # id-token: write 不要

- uses: google-github-actions/auth@v2
  with:
    credentials_json: ${{ secrets.GCP_SA_KEY }}
```

#### 重要な注意点
- サービスアカウントキー使用時は`id-token: write`パーミッションは**不要**
- 誤って追加すると認証エラーが発生する可能性あり

---

### 問題3: GitHub Actionsのシークレット管理

#### 必要なシークレット
```
GCP_SA_KEY                    # GCPサービスアカウントのJSONキー
FIREBASE_API_KEY              # Firebaseの公開APIキー
FIREBASE_APP_ID               # FirebaseアプリID
FIREBASE_MESSAGING_SENDER_ID  # Firebase Messaging送信者ID
```

#### シークレットの追加方法
```bash
# GitHub CLIがインストールされている場合
gh secret set SECRET_NAME -b"value" -R owner/repo

# ブラウザから:
# https://github.com/OWNER/REPO/settings/secrets/actions
```

---

## 開発ワークフローのベストプラクティス

### ブランチ戦略

```
Dev (開発)
  ↓
  PR/レビュー
  ↓
main (本番) → 自動デプロイ
```

### デプロイ前のチェックリスト

1. **ローカルテスト**
```bash
# バックエンド
cd backend
python3 -m uvicorn app.main:app --reload

# フロントエンド
cd frontend
npm run dev
```

2. **Devブランチでの動作確認**
```bash
git checkout Dev
git pull origin Dev
# 開発・テスト
git add .
git commit -m "feat: 新機能"
git push origin Dev
```

3. **mainへのマージ（自動デプロイトリガー）**
```bash
git checkout main
git pull origin main
git merge Dev
git push origin main  # 自動デプロイ開始
```

### CI/CD失敗時の対応手順

1. **GitHub Actionsログを確認**
   - https://github.com/OWNER/REPO/actions

2. **エラーメッセージを特定**
   - Deploy Backend または Deploy Frontend のどちらで失敗したか確認

3. **ローカルで修正**
   - Devブランチで修正
   - テスト後、mainにマージ

4. **Cloud Runの状態確認**
```bash
gcloud run services describe sg-tracker-backend \
  --region=asia-northeast1 \
  --project=your-project-id \
  --format="value(status.latestReadyRevisionName,status.url)"
```

5. **ヘルスチェック**
```bash
curl https://sg-tracker-backend-HASH.asia-northeast1.run.app/health
```

---

## トラブルシューティングコマンド集

### Cloud Run

```bash
# サービスの詳細確認
gcloud run services describe sg-tracker-backend \
  --region=asia-northeast1 \
  --project=your-project-id

# ログ確認
gcloud logs read \
  --project=your-project-id \
  --limit=50 \
  --filter="resource.type=cloud_run_revision AND resource.labels.service_name=sg-tracker-backend"

# リビジョン一覧
gcloud run revisions list \
  --service=sg-tracker-backend \
  --region=asia-northeast1 \
  --project=your-project-id

# 環境変数とシークレットの確認
gcloud run services describe sg-tracker-backend \
  --region=asia-northeast1 \
  --project=your-project-id \
  --format="value(spec.template.spec.containers[0].env)"
```

### Firebase

```bash
# デプロイ
cd frontend
firebase deploy --only hosting --project your-project-id

# ログ確認
firebase hosting:sites:list --project your-project-id
```

### Git

```bash
# 特定コミットの確認
git show COMMIT_HASH --stat

# ワークフロー変更の差分確認
git diff COMMIT1 COMMIT2 -- .github/workflows/

# 過去の成功したコミットに戻す
git revert COMMIT_HASH
```

---

## 今回のデプロイ問題の要約

### 発生した問題
1. `FIREBASE_API_KEY`がSecret Managerのシークレットとして既に設定されていた
2. ワークフローで環境変数として設定しようとして型競合エラー
3. `SECRET_KEY`も同様の問題

### 解決策
1. `--remove-secrets=FIREBASE_API_KEY,SECRET_KEY`で既存シークレットを削除
2. 必要なシークレットは`firebase-credentials`のみに変更
3. `--clear-env-vars`と`--clear-secrets`を削除（過度なクリアを防ぐ）

### 学んだこと
- Cloud Runの環境変数とシークレットは明確に区別する
- 既存の設定を確認してからデプロイワークフローを作成
- `--clear-*`フラグは慎重に使用
- デプロイ失敗時は`gcloud run services describe`で現在の設定を確認

---

## 予防措置

### .gitignoreの強化
- 機密情報ファイルの除外を追加
- 一時ファイルとビルド成果物の除外
- デプロイメント情報ファイルの除外

### CI/CDパイプライン
- Devブランチでの十分なテスト
- mainへのマージは慎重に実施
- デプロイ前のヘルスチェック追加を検討

### ドキュメント
- デプロイ手順の明文化
- トラブルシューティングガイドの整備
- ナレッジベースの継続的な更新
