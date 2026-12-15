"""
ユーザー関連のリポジトリ
"""
from typing import Optional, List, Dict
from datetime import datetime

from google.cloud.firestore_v1 import Client as FirestoreClient

from app.models.users import (
    User,
    UserClubPreference,
    UserMembership,
    MembershipActivationCode,
    MembershipPlan,
)
from app.repositories.base import BaseRepository


class UserRepository(BaseRepository[User]):
    """ユーザーリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "users", User)

    async def get_by_email(self, email: str) -> Optional[User]:
        """
        メールアドレスでユーザーを取得

        Args:
            email: メールアドレス

        Returns:
            ユーザー、存在しない場合None
        """
        users = await self.list(filters=[("email", "==", email)], limit=1)
        return users[0] if users else None

    async def get_batch(self, user_ids: List[str]) -> Dict[str, Optional[User]]:
        """
        複数ユーザーを一括取得

        Args:
            user_ids: ユーザーIDのリスト

        Returns:
            ユーザーIDをキーとしたユーザーの辞書
        """
        if not user_ids:
            return {}

        users = await self.get_all(user_ids)
        return {user.id: user for user in users if user.id}

    async def update_last_login(self, user_id: str) -> Optional[User]:
        """
        最終ログイン日時を更新

        Args:
            user_id: ユーザーID

        Returns:
            更新されたユーザー
        """
        return await self.update(user_id, {"last_login_at": datetime.utcnow()})

    async def update_last_activity(self, user_id: str, throttle_minutes: int = 5) -> Optional[User]:
        """
        最終アクティビティ日時を更新（頻繁な書き込みを避けるためスロットリングを行う）

        Args:
            user_id: ユーザーID
            throttle_minutes: 前回の更新からこの時間内であれば更新をスキップ

        Returns:
            更新されたユーザー、またはスキップされた場合はNone
        """
        user = await self.get(user_id)
        if not user:
            return None

        from datetime import timezone
        now = datetime.now(timezone.utc)
        
        if user.last_activity_at:
            # Ensure last_activity_at is aware for comparison
            last_activity = user.last_activity_at if user.last_activity_at.tzinfo else user.last_activity_at.replace(tzinfo=timezone.utc)
            delta = now - last_activity
            if delta.total_seconds() < throttle_minutes * 60:
                return None

        return await self.update(user_id, {"last_activity_at": now})


class UserClubPreferenceRepository(BaseRepository[UserClubPreference]):
    """ユーザークラブプリセットリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "user_club_preferences", UserClubPreference)

    async def get_by_user_id(self, user_id: str) -> Optional[UserClubPreference]:
        """
        ユーザーIDでクラブプリセットを取得

        Args:
            user_id: ユーザーID

        Returns:
            クラブプリセット、存在しない場合None
        """
        preferences = await self.list(filters=[("user_id", "==", user_id)], limit=1)
        return preferences[0] if preferences else None

    async def set_clubs(self, user_id: str, clubs: List[str]) -> UserClubPreference:
        """
        ユーザーのクラブプリセットを設定

        Args:
            user_id: ユーザーID
            clubs: クラブのリスト

        Returns:
            更新されたクラブプリセット
        """
        existing = await self.get_by_user_id(user_id)

        if existing:
            # 更新
            updated = await self.update(existing.id, {"clubs": clubs})
            return updated
        else:
            # 新規作成
            preference = UserClubPreference(user_id=user_id, clubs=clubs)
            return await self.create(preference)


class UserMembershipRepository(BaseRepository[UserMembership]):
    """ユーザーメンバーシップリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "user_memberships", UserMembership)

    async def get_by_user_id(self, user_id: str) -> Optional[UserMembership]:
        """
        ユーザーIDでメンバーシップを取得

        Args:
            user_id: ユーザーID

        Returns:
            メンバーシップ、存在しない場合None
        """
        memberships = await self.list(filters=[("user_id", "==", user_id)], limit=1)
        return memberships[0] if memberships else None

    async def get_or_create(self, user_id: str) -> UserMembership:
        """
        ユーザーのメンバーシップを取得、存在しない場合作成

        Args:
            user_id: ユーザーID

        Returns:
            メンバーシップ
        """
        existing = await self.get_by_user_id(user_id)

        if existing:
            return existing

        # 新規作成
        membership = UserMembership(user_id=user_id, plan=MembershipPlan.FREE)
        return await self.create(membership)

    async def activate(
        self,
        user_id: str,
        plan: Optional[MembershipPlan] = None,
        expires_at: Optional[datetime] = None,
        auto_renew: Optional[bool] = None,
    ) -> UserMembership:
        """
        メンバーシップをアクティベート

        Args:
            user_id: ユーザーID
            plan: プラン
            expires_at: 有効期限
            auto_renew: 自動更新

        Returns:
            更新されたメンバーシップ
        """
        membership = await self.get_or_create(user_id)

        updates = {
            "activated_at": datetime.utcnow(),
        }

        if plan is not None:
            updates["plan"] = plan.value

        if expires_at is not None:
            updates["expires_at"] = expires_at

        if auto_renew is not None:
            updates["auto_renew"] = auto_renew

        return await self.update(membership.id, updates)

    async def list_premium_users(self, limit: Optional[int] = None) -> List[UserMembership]:
        """
        プレミアム会員一覧を取得

        Args:
            limit: 取得件数制限

        Returns:
            プレミアム会員のリスト
        """
        return await self.list(
            filters=[("plan", "==", MembershipPlan.PREMIUM.value)],
            order_by="-activated_at",
            limit=limit,
        )


class MembershipActivationCodeRepository(BaseRepository[MembershipActivationCode]):
    """メンバーシップアクティベーションコードリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "membership_activation_codes", MembershipActivationCode)

    async def get_by_code(self, code: str) -> Optional[MembershipActivationCode]:
        """
        コードでアクティベーションコードを取得

        Args:
            code: アクティベーションコード

        Returns:
            アクティベーションコード、存在しない場合None
        """
        codes = await self.list(filters=[("code", "==", code)], limit=1)
        return codes[0] if codes else None

    async def increment_use_count(self, code_id: str) -> Optional[MembershipActivationCode]:
        """
        使用回数をインクリメント

        Args:
            code_id: コードID

        Returns:
            更新されたコード
        """
        code = await self.get(code_id)
        if not code:
            return None

        return await self.update(
            code_id,
            {
                "use_count": code.use_count + 1,
                "last_redeemed_at": datetime.utcnow(),
            },
        )

    async def list_active_codes(
        self,
        created_by: Optional[str] = None,
        limit: Optional[int] = None,
    ) -> List[MembershipActivationCode]:
        """
        有効なアクティベーションコード一覧を取得

        Args:
            created_by: 作成者のユーザーID (指定した場合フィルタ)
            limit: 取得件数制限

        Returns:
            アクティベーションコードのリスト
        """
        filters = []

        if created_by:
            filters.append(("created_by", "==", created_by))

        all_codes = await self.list(
            filters=filters if filters else None,
            order_by="-created_at",
            limit=limit,
        )

        # 有効なコードのみフィルタ (Firestoreクエリの制約により、is_active()はPython側で判定)
        now = datetime.utcnow()
        active_codes = [
            code
            for code in all_codes
            if code.use_count < code.max_uses
            and (code.expires_at is None or code.expires_at > now)
        ]

        return active_codes
