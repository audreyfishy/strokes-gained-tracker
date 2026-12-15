# SG Tracker データベーススキーマ設計

## 概要
SG TrackerはFirestoreをデータベースとして使用しています。

## コレクション構造

### 1. users コレクション
ユーザーアカウント情報を管理

```
users/{user_id}
```

**フィールド:**
- `uid` (string): ユーザーID（ドキュメントIDと同じ）
- `email` (string): メールアドレス
- `display_name` (string): 表示名（プレイヤー名）
- `created_at` (timestamp): アカウント作成日時
- `last_login_at` (timestamp, optional): 最終ログイン日時
- `requires_password_change` (boolean, optional): パスワード変更要求フラグ
- `initial_password_hash` (string, optional): 初期パスワード（インポート時のみ）

**主キー:** ドキュメントID（Firestore自動生成またはカスタムID）

**インデックス:**
- `display_name` (単一フィールド) - 名前での重複チェック用
- `created_at` (降順) - ユーザー一覧表示用

---

### 2. rounds コレクション
ゴルフラウンドの記録

```
rounds/{round_id}
```

**フィールド:**
- `user_id` (string): **外部キー** → users/{user_id}
- `round_name` (string): ラウンド名（例: "山田太郎のラウンド"）
- `played_at` (timestamp): プレイ日時
- `course_id` (string, optional): コースID（将来の拡張用）
- `total_strokes` (number): 総打数
- `created_at` (timestamp): 記録作成日時
- `visibility` (string): 公開設定（"private", "public"など）

**主キー:** ドキュメントID（Firestore自動生成）

**インデックス（必要）:**
- 複合インデックス: `user_id` (昇順) + `played_at` (降順) - ユーザーのラウンド履歴取得用

**クエリ例:**
```python
db.collection('rounds').where('user_id', '==', user_id).get()
```

**重要:** 同じユーザーが同じ日に複数ラウンドをプレイすることがあるため、`played_at`だけでは一意性を保証できない。ドキュメントIDで一意性を保証。

---

### 3. shots コレクション
各ショットの詳細記録

```
shots/{shot_id}
```

**フィールド:**
- `round_id` (string): **外部キー** → rounds/{round_id}
- `user_id` (string): **外部キー** → users/{user_id}（冗長だが検索の高速化）
- `hole_number` (number): ホール番号（1-18）
- `shot_number` (number): そのホールでの打数（1, 2, 3...）
- `club` (string): 使用クラブ（"ドライバー", "7I"など）
- `distance_remaining` (number): 残り距離（ヤード）
- `lie` (string): ライ状況（"フェアウェイ", "グリーン"など）
- `penalty` (string): ペナルティ（"OB", ""など）
- `holed` (boolean): ホールアウトしたか
- `created_at` (timestamp): 記録作成日時

**主キー:** ドキュメントID（Firestore自動生成）

**インデックス（必要）:**
- 複合インデックス: `round_id` (昇順) + `hole_number` (昇順) + `shot_number` (昇順) - ラウンドのショット履歴取得用

**クエリ例:**
```python
db.collection('shots').where('round_id', '==', round_id).order_by('hole_number').order_by('shot_number').get()
```

**重要:** 1ラウンドで同じホールの同じ打数は1回のみだが、複数ホール・複数ショットがあるため、ドキュメントIDで一意性を保証。

---

### 4. journals コレクション
プレイ日誌

```
journals/{journal_id}
```

**フィールド:**
- `user_id` (string): **外部キー** → users/{user_id}
- `title` (string): 日誌タイトル
- `content` (string): 日誌本文
- `tags` (array of strings): タグリスト
- `created_at` (timestamp): 作成日時
- `round_id` (string, optional): 関連ラウンドID

**主キー:** ドキュメントID（Firestore自動生成）

**インデックス（必要）:**
- 複合インデックス: `user_id` (昇順) + `created_at` (降順) - ユーザーの日誌一覧取得用

---

### 5. temp_data コレクション
一時データ（インポート時の初期パスワード保存用）

```
temp_data/{import_id}
```

**フィールド:**
- `created_users` (array): 作成されたユーザー情報の配列
- `created_at` (timestamp): 作成日時
- `expires_at` (timestamp): 有効期限（24時間後）

**主キー:** import_id（カスタムID、例: "import_20251020103045"）

---

## リレーションシップ

```
users (1) ----< (N) rounds
              |
              +---< (N) journals

rounds (1) ----< (N) shots
```

- 1ユーザーは複数のラウンドを持つ
- 1ユーザーは複数の日誌を持つ
- 1ラウンドは複数のショットを持つ

---

## データインポート時の処理フロー

### Excel → Firestore

1. **ユーザー作成/検索**
   - シート名からプレイヤー名を取得
   - `display_name`で既存ユーザーを検索
   - 存在しない場合のみ新規作成

2. **ラウンド作成**
   - `user_id`を設定（新規または既存）
   - `round_name`: "{プレイヤー名}のラウンド"
   - `played_at`: 現在時刻 - 1日（仮）
   - Firestoreがround_idを自動生成

3. **ショット作成**
   - 各ショットに`round_id`と`user_id`を設定
   - Firestoreがshot_idを自動生成

### 重要な設計判断

1. **user_idの一意性**: FirestoreドキュメントIDを使用
2. **round_idの一意性**: FirestoreドキュメントIDを使用（同日複数ラウンド対応）
3. **shot_idの一意性**: FirestoreドキュメントIDを使用
4. **外部キー参照**: Firestoreにはネイティブな外部キー制約がないため、アプリケーションレベルで整合性を保証
5. **冗長データ**: shotsに`user_id`を含めることで、クエリを高速化（非正規化）

---

## 現在の問題点と解決策

### 問題: ラウンド履歴が表示されない

**原因調査:**
1. インポート時に`user_id`が正しく設定されているか？
2. 管理画面で表示しようとしている`user_id`と、Firestoreの`rounds`コレクションの`user_id`が一致しているか？

**確認方法:**
```python
# インポート時のuser_id
user_id = generate_user_id_from_name(player_name)  # 例: "user_山田太郎_3b7d304c"

# ラウンド作成時
round_data = {
    'user_id': user_id,  # <- ここが一致しているか？
    ...
}

# 管理画面でのクエリ
rounds_ref = db.collection('rounds').where('user_id', '==', user_id)  # <- このuser_idが正しいか？
```

**次のステップ:**
実際のFirestoreデータを確認して、user_idの一致を検証する。
