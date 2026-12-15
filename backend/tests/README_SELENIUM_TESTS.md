# Seleniumテスト - ラウンド作成

## 概要

このディレクトリには、Seleniumを使用したブラウザ自動化テストが含まれています。
テストアカウントでログインし、新規ラウンドを作成するエンドツーエンドテストを実行できます。

## 必要な環境

- Python 3.9+
- Selenium (`pip install selenium`)
- ChromeDriver (自動的にダウンロードされます)
- ローカルで実行中のフロントエンド（http://localhost:5173）
- ローカルで実行中のバックエンド（http://localhost:8000）

## テストの実行

### 基本的な実行

```bash
# venvをアクティベート
cd /Users/user/Applications/SG\ Tracker/SG-Tracker-New/backend
source venv/bin/activate

# テスト実行（デフォルト設定）
python tests/test_create_round_selenium.py
```

### オプション付き実行

```bash
# ヘッドレスモードで実行（ブラウザを表示しない）
python tests/test_create_round_selenium.py --headless

# 特定のコースを検索
python tests/test_create_round_selenium.py --course "東ノ宮"

# プレー日を指定（今日から+/-N日）
python tests/test_create_round_selenium.py --date-offset -7  # 7日前
python tests/test_create_round_selenium.py --date-offset 3   # 3日後

# 複数オプション組み合わせ
python tests/test_create_round_selenium.py --course "鳴沢" --date-offset -1 --headless
```

### 環境変数での設定

```bash
# カスタムURL、認証情報を指定
BASE_URL=http://localhost:5173 \
TEST_EMAIL=test@sgtracker.com \
TEST_PASSWORD=test123456 \
python tests/test_create_round_selenium.py
```

## テストフロー

1. **ログイン**
   - テストアカウント（test@sgtracker.com）でログイン
   - メール/パスワード認証を使用

2. **新規ラウンドページへ移動**
   - 「新規ラウンド」ボタンをクリック
   - または直接 `/rounds/new` にアクセス

3. **コース検索と選択**
   - 指定されたクエリでコースを検索
   - 検索結果の最初のコースを選択

4. **ラウンド詳細入力**
   - プレー日を設定
   - 前半ループを選択（自動的に後半も選択される場合あり）
   - ティーを選択

5. **ラウンド作成**
   - 「ショット入力を開始」ボタンをクリック
   - Tracker画面に遷移することを確認

6. **検証**
   - ブラウザコンソールのエラーをチェック
   - スクリーンショットを自動保存

## スクリーンショット

テスト実行中、各ステップでスクリーンショットが自動的に保存されます：

```
/tmp/selenium_screenshots/
├── 20251023_131142_01_login_page.png
├── 20251023_131142_02_credentials_entered.png
├── 20251023_131142_03_after_login.png
├── 20251023_131142_04_new_round_page.png
├── 20251023_131142_05_course_search_results.png
├── 20251023_131142_06_course_selected.png
├── 20251023_131142_07_date_set.png
├── 20251023_131142_08_loops_selected.png
├── 20251023_131142_09_tee_selected.png
├── 20251023_131142_10_before_submit.png
└── 20251023_131142_11_after_submit.png
```

## テスト結果の確認

### 成功時

```
============================================================
✅ Test Passed: Round created successfully!
============================================================
```

### 失敗時

```
============================================================
❌ Test Failed: <エラー理由>
============================================================
```

エラースクリーンショット（`99_error.png`）が保存され、問題の診断に役立ちます。

## トラブルシューティング

### エラー: `ERR_CONNECTION_REFUSED`

フロントエンドが起動していません：

```bash
# フロントエンドを起動
cd SG-Tracker-New/frontend
npm run dev
```

### エラー: `No courses found in search results`

- コース検索クエリが間違っている可能性があります
- `courses.json` にデータが存在するか確認してください
- より具体的な検索クエリを使用してください（例: "東ノ宮" の代わりに "東ノ宮カントリークラブ"）

### エラー: `CORS policy`

バックエンドのCORS設定を確認してください：

```python
# backend/app/config.py
cors_origins: List[str] = Field(
    default=[
        "http://localhost:5173",
        "http://localhost:5174",
        ...
    ]
)
```

### ChromeDriver のバージョン不一致

```bash
# ChromeDriverを更新
pip install --upgrade selenium
```

## CI/CDでの使用

GitHub Actionsなどで使用する場合：

```yaml
- name: Run Selenium Tests
  run: |
    cd SG-Tracker-New/backend
    source venv/bin/activate
    python tests/test_create_round_selenium.py --headless
```

## テストアカウント

**重要**: このテストは専用のテストアカウントを使用します。
本番環境で実行しないでください。

- **Email**: test@sgtracker.com
- **Password**: test123456
- **環境**: 開発環境（sg-tracker-dev）のみ

## 注意事項

1. テスト実行前に、必ずフロントエンドとバックエンドを起動してください
2. テストは実際のデータベースに書き込みを行います
3. テスト後、不要なラウンドデータを手動で削除することをお勧めします
4. ブラウザは自動的に10秒後に閉じます（デバッグ時間）

## その他のテスト

将来的に追加予定：

- [ ] ショット入力の自動化テスト
- [ ] ラウンド削除テスト
- [ ] 統計画面の表示テスト
- [ ] ハンディキャップ計算の検証テスト

---

**作成日**: 2025-10-23  
**最終更新**: 2025-10-23


