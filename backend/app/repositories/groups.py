"""
グループ比較関連のリポジトリ
"""
from typing import Optional, List
from datetime import datetime, timedelta

from google.cloud.firestore_v1 import Client as FirestoreClient

from app.models.groups import (
    SGComparisonGroup,
    GroupMembership,
    GroupRole,
    GroupSharedContent,
    GroupActivity,
    ContentType,
    ActivityType,
    GroupRanking,
    RankingCategory,
    RankingPeriod,
)
from app.repositories.base import BaseRepository


class SGComparisonGroupRepository(BaseRepository[SGComparisonGroup]):
    """SG比較グループリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "sg_comparison_groups", SGComparisonGroup)

    async def list_by_owner(
        self,
        owner_id: str,
        limit: Optional[int] = None,
    ) -> List[SGComparisonGroup]:
        """
        オーナーのグループ一覧を取得

        Args:
            owner_id: オーナーのユーザーID
            limit: 取得件数制限

        Returns:
            グループのリスト
        """
        return await self.list(
            filters=[("owner_id", "==", owner_id)],
            order_by="-created_at",
            limit=limit,
        )

    async def get_by_invite_token(
        self,
        invite_token: str,
    ) -> Optional[SGComparisonGroup]:
        """
        招待トークンでグループを取得

        Args:
            invite_token: 招待トークン

        Returns:
            グループ、存在しない場合None
        """
        # まずactive_invite_tokensから検索
        groups = await self.list(
            filters=[("active_invite_tokens", "array_contains", invite_token)],
            limit=1,
        )
        if groups:
            return groups[0]
            
        # 互換性のため、古くてactive_invite_tokensが未設定の場合も想定
        groups = await self.list(
            filters=[("invite_token", "==", invite_token)],
            limit=1,
        )
        return groups[0] if groups else None

    async def regenerate_invite_token(
        self,
        group_id: str,
    ) -> Optional[SGComparisonGroup]:
        """
        招待トークンを新規生成して追加

        Args:
            group_id: グループID

        Returns:
            更新されたグループ
        """
        new_token = SGComparisonGroup.generate_invite_token()
        from google.cloud.firestore_v1 import ArrayUnion
        
        # update() 内で ArrayUnion などを渡して辞書更新すると
        # base.py で _model_to_dict に引っかかってしまう可能性があるので直接参照を更新するか
        # update()メソッドがFirestoreの特殊値をどう扱うか確認する
        group = await self.get(group_id)
        if not group:
            return None
            
        current_active = getattr(group, "active_invite_tokens", [])
        if new_token not in current_active:
            current_active.append(new_token)
            
        return await self.update(group_id, {
            "invite_token": new_token,
            "active_invite_tokens": current_active
        })

    async def invalidate_all_invite_tokens(self, group_id: str) -> Optional[SGComparisonGroup]:
        """すべての招待トークンを無効化し、新しいトークンを1つだけ生成する"""
        new_token = SGComparisonGroup.generate_invite_token()
        return await self.update(group_id, {
            "invite_token": new_token,
            "active_invite_tokens": [new_token]
        })

    async def invalidate_invite_token(self, group_id: str, token_to_remove: str) -> Optional[SGComparisonGroup]:
        """特定の招待トークンを無効化する"""
        group = await self.get(group_id)
        if not group:
            return None
            
        current_active = getattr(group, "active_invite_tokens", [])
        if token_to_remove in current_active:
            current_active.remove(token_to_remove)
            
        # メイントークンが無効化された場合、別のトークンをメインにする（なければ新しく作る）
        new_main_token = group.invite_token
        if group.invite_token == token_to_remove:
            if current_active:
                new_main_token = current_active[0]
            else:
                new_main_token = SGComparisonGroup.generate_invite_token()
                current_active = [new_main_token]
                
        return await self.update(group_id, {
            "invite_token": new_main_token,
            "active_invite_tokens": current_active
        })


class GroupMembershipRepository(BaseRepository[GroupMembership]):
    """グループメンバーシップリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "group_memberships", GroupMembership)

    async def list_by_group(
        self,
        group_id: str,
        role: Optional[GroupRole] = None,
    ) -> List[GroupMembership]:
        """
        グループのメンバー一覧を取得

        Args:
            group_id: グループID
            role: 役割でフィルタ

        Returns:
            メンバーシップのリスト
        """
        filters = [("group_id", "==", group_id)]

        if role:
            filters.append(("role", "==", role.value))

        # Firestoreインデックスを避けるため、order_byなしで取得してPython側でソート
        items = await self.list(
            filters=filters,
            order_by=None,
        )
        
        # joined_atでソート（昇順）
        items.sort(key=lambda m: m.joined_at if m.joined_at else "", reverse=False)
        return items

    async def list_by_user(
        self,
        user_id: str,
    ) -> List[GroupMembership]:
        """
        ユーザーの所属グループ一覧を取得

        Args:
            user_id: ユーザーID

        Returns:
            メンバーシップのリスト
        """
        # Firestoreインデックスを避けるため、order_byなしで取得してPython側でソート
        items = await self.list(
            filters=[("user_id", "==", user_id)],
            order_by=None,
        )
        
        # joined_atでソート（降順）
        items.sort(key=lambda m: m.joined_at if m.joined_at else "", reverse=True)
        return items

    async def get_membership(
        self,
        group_id: str,
        user_id: str,
    ) -> Optional[GroupMembership]:
        """
        特定のメンバーシップを取得

        Args:
            group_id: グループID
            user_id: ユーザーID

        Returns:
            メンバーシップ、存在しない場合None
        """
        memberships = await self.list(
            filters=[
                ("group_id", "==", group_id),
                ("user_id", "==", user_id),
            ],
            limit=1,
        )
        return memberships[0] if memberships else None

    async def is_member(
        self,
        group_id: str,
        user_id: str,
    ) -> bool:
        """
        ユーザーがグループのメンバーかどうか確認

        Args:
            group_id: グループID
            user_id: ユーザーID

        Returns:
            メンバーの場合True
        """
        membership = await self.get_membership(group_id, user_id)
        return membership is not None

    async def is_admin(
        self,
        group_id: str,
        user_id: str,
    ) -> bool:
        """
        ユーザーがグループの管理者かどうか確認

        Args:
            group_id: グループID
            user_id: ユーザーID

        Returns:
            管理者の場合True
        """
        membership = await self.get_membership(group_id, user_id)
        return membership is not None and membership.role == GroupRole.ADMIN

    async def add_member(
        self,
        group_id: str,
        user_id: str,
        role: GroupRole = GroupRole.MEMBER,
    ) -> GroupMembership:
        """
        グループにメンバーを追加

        Args:
            group_id: グループID
            user_id: ユーザーID
            role: 役割

        Returns:
            作成されたメンバーシップ
        """
        # 既に存在する場合はそれを返す
        existing = await self.get_membership(group_id, user_id)
        if existing:
            return existing

        membership = GroupMembership(
            group_id=group_id,
            user_id=user_id,
            role=role,
        )
        membership_id = f"{group_id}_{user_id}"
        created = await self.create(membership, document_id=membership_id)
        
        # グループのmember_ids配列を更新（非正規化）
        from google.cloud.firestore_v1 import ArrayUnion
        from app.utils.firestore_names import collection_name
        group_ref = self.db.collection(collection_name("sg_comparison_groups")).document(group_id)
        group_ref.update({"member_ids": ArrayUnion([user_id])})
        
        return created

    async def remove_member(
        self,
        group_id: str,
        user_id: str,
    ) -> bool:
        """
        グループからメンバーを削除

        Args:
            group_id: グループID
            user_id: ユーザーID

        Returns:
            成功した場合True
        """
        membership = await self.get_membership(group_id, user_id)
        if not membership:
            return False

        success = await self.delete(membership.id)
        
        # グループのmember_ids配列を更新（非正規化）
        if success:
            from google.cloud.firestore_v1 import ArrayRemove
            from app.utils.firestore_names import collection_name
            group_ref = self.db.collection(collection_name("sg_comparison_groups")).document(group_id)
            group_ref.update({"member_ids": ArrayRemove([user_id])})
        
        return success

    async def update_role(
        self,
        group_id: str,
        user_id: str,
        role: Optional[GroupRole] = None,
        exclude_from_rankings: Optional[bool] = None,
    ) -> Optional[GroupMembership]:
        """
        メンバーの役割またはランキング除外設定を更新

        Args:
            group_id: グループID
            user_id: ユーザーID
            role: 新しい役割（省略可）
            exclude_from_rankings: ランキングから除外するかどうか（省略可）

        Returns:
            更新されたメンバーシップ
        """
        membership = await self.get_membership(group_id, user_id)
        if not membership:
            return None

        update_data = {}
        if role is not None:
            update_data["role"] = role.value
        if exclude_from_rankings is not None:
            update_data["exclude_from_rankings"] = exclude_from_rankings
        
        if not update_data:
            return membership
        
        return await self.update(membership.id, update_data)

    async def count_members(self, group_id: str) -> int:
        """
        グループのメンバー数を取得

        Args:
            group_id: グループID

        Returns:
            メンバー数
        """
        return await self.count(filters=[("group_id", "==", group_id)])

    async def delete_by_group(self, group_id: str) -> int:
        """
        グループの全メンバーシップを削除

        Args:
            group_id: グループID

        Returns:
            削除されたメンバーシップ数
        """
        memberships = await self.list_by_group(group_id)
        count = 0
        for membership in memberships:
            if await self.delete(membership.id):
                count += 1
        return count


class GroupSharedContentRepository(BaseRepository[GroupSharedContent]):
    """グループ共有コンテンツリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "group_shared_content", GroupSharedContent)

    async def list_by_group(
        self,
        group_id: str,
        content_type: Optional[ContentType] = None,
        user_id: Optional[str] = None,
        limit: Optional[int] = 20,
        offset: int = 0,
    ) -> List[GroupSharedContent]:
        """
        グループの共有コンテンツ一覧を取得

        Args:
            group_id: グループID
            content_type: コンテンツタイプでフィルタ
            user_id: ユーザーIDでフィルタ
            limit: 取得件数制限
            offset: オフセット

        Returns:
            共有コンテンツのリスト
        """
        filters = [("group_id", "==", group_id)]

        if content_type:
            filters.append(("content_type", "==", content_type.value))
        
        if user_id:
            filters.append(("user_id", "==", user_id))

        return await self.list(
            filters=filters,
            order_by="-shared_at",
            limit=limit,
            offset=offset,
        )

    async def get_by_content(
        self,
        group_id: str,
        content_id: str,
    ) -> Optional[GroupSharedContent]:
        """
        特定のコンテンツの共有情報を取得

        Args:
            group_id: グループID
            content_id: コンテンツID

        Returns:
            共有コンテンツ、存在しない場合None
        """
        contents = await self.list(
            filters=[
                ("group_id", "==", group_id),
                ("content_id", "==", content_id),
            ],
            limit=1,
        )
        return contents[0] if contents else None

    async def increment_like_count(self, content_id: str) -> bool:
        """
        いいね数をインクリメント

        Args:
            content_id: 共有コンテンツID

        Returns:
            成功した場合True
        """
        content = await self.get(content_id)
        if not content:
            return False
        
        return await self.update(content_id, {"like_count": content.like_count + 1}) is not None

    async def decrement_like_count(self, content_id: str) -> bool:
        """
        いいね数をデクリメント

        Args:
            content_id: 共有コンテンツID

        Returns:
            成功した場合True
        """
        content = await self.get(content_id)
        if not content:
            return False
        
        new_count = max(0, content.like_count - 1)
        return await self.update(content_id, {"like_count": new_count}) is not None

    async def increment_comment_count(self, content_id: str) -> bool:
        """
        コメント数をインクリメント

        Args:
            content_id: 共有コンテンツID

        Returns:
            成功した場合True
        """
        content = await self.get(content_id)
        if not content:
            return False
        
        return await self.update(content_id, {"comment_count": content.comment_count + 1}) is not None

    async def decrement_comment_count(self, content_id: str) -> bool:
        """
        コメント数をデクリメント

        Args:
            content_id: 共有コンテンツID

        Returns:
            成功した場合True
        """
        content = await self.get(content_id)
        if not content:
            return False
        
        new_count = max(0, content.comment_count - 1)
        return await self.update(content_id, {"comment_count": new_count}) is not None

    async def delete_by_content_id(self, content_id: str) -> int:
        """
        コンテンツIDで共有を削除

        Args:
            content_id: 元のコンテンツID

        Returns:
            削除された共有コンテンツ数
        """
        contents = await self.list(
            filters=[("content_id", "==", content_id)]
        )
        count = 0
        for content in contents:
            if await self.delete(content.id):
                count += 1
        return count


class GroupActivityRepository(BaseRepository[GroupActivity]):
    """グループアクティビティリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "group_activities", GroupActivity)

    async def list_by_group(
        self,
        group_id: str,
        activity_type: Optional[ActivityType] = None,
        since: Optional[datetime] = None,
        limit: Optional[int] = 50,
        offset: int = 0,
    ) -> List[GroupActivity]:
        """
        グループのアクティビティ一覧を取得

        Args:
            group_id: グループID
            activity_type: アクティビティタイプでフィルタ
            since: この日時以降のアクティビティのみ取得
            limit: 取得件数制限
            offset: オフセット

        Returns:
            アクティビティのリスト
        """
        filters = [("group_id", "==", group_id)]

        if activity_type:
            filters.append(("activity_type", "==", activity_type.value))
        
        if since:
            filters.append(("created_at", ">=", since))

        return await self.list(
            filters=filters,
            order_by="-created_at",
            limit=limit,
            offset=offset,
        )

    async def create_activity(
        self,
        group_id: str,
        user_id: str,
        activity_type: ActivityType,
        description: str,
        content_id: Optional[str] = None,
        metadata: Optional[dict] = None,
    ) -> GroupActivity:
        """
        新しいアクティビティを作成

        Args:
            group_id: グループID
            user_id: ユーザーID
            activity_type: アクティビティタイプ
            description: 説明文
            content_id: 関連コンテンツID
            metadata: 追加メタデータ

        Returns:
            作成されたアクティビティ
        """
        activity = GroupActivity(
            group_id=group_id,
            user_id=user_id,
            activity_type=activity_type,
            description=description,
            content_id=content_id,
            metadata=metadata or {},
        )
        return await self.create(activity)

    async def delete_by_content_id(self, content_id: str) -> int:
        """
        コンテンツIDでアクティビティを削除

        Args:
            content_id: コンテンツID

        Returns:
            削除されたアクティビティ数
        """
        activities = await self.list(
            filters=[("content_id", "==", content_id)]
        )
        count = 0
        for activity in activities:
            if await self.delete(activity.id):
                count += 1
        return count


class GroupRankingRepository(BaseRepository[GroupRanking]):
    """グループランキングリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "group_rankings", GroupRanking)

    async def get_ranking(
        self,
        group_id: str,
        category: RankingCategory,
        period: RankingPeriod,
    ) -> Optional[GroupRanking]:
        """
        特定のランキングを取得

        Args:
            group_id: グループID
            category: ランキングカテゴリ
            period: 集計期間

        Returns:
            ランキング、存在しない場合None
        """
        rankings = await self.list(
            filters=[
                ("group_id", "==", group_id),
                ("category", "==", category.value),
                ("period", "==", period.value),
            ],
            limit=1,
        )
        return rankings[0] if rankings else None

    async def list_by_group(
        self,
        group_id: str,
        period: Optional[RankingPeriod] = None,
    ) -> List[GroupRanking]:
        """
        グループの全ランキングを取得

        Args:
            group_id: グループID
            period: 期間でフィルタ

        Returns:
            ランキングのリスト
        """
        filters = [("group_id", "==", group_id)]
        
        if period:
            filters.append(("period", "==", period.value))

        return await self.list(
            filters=filters,
            order_by="-calculated_at",
        )

    async def save_ranking(
        self,
        ranking: GroupRanking,
    ) -> GroupRanking:
        """
        ランキングを保存（既存の場合は更新）

        Args:
            ranking: ランキングデータ

        Returns:
            保存されたランキング
        """
        # 既存のランキングを検索
        existing = await self.get_ranking(
            ranking.group_id,
            ranking.category,
            ranking.period,
        )

        if existing:
            # 更新
            ranking.id = existing.id
            updated = await self.update(
                existing.id,
                {
                    "rankings": [r.model_dump() for r in ranking.rankings],
                    "calculated_at": ranking.calculated_at,
                    "min_sample_count": ranking.min_sample_count,
                }
            )
            return updated if updated else existing
        else:
            # 新規作成
            return await self.create(ranking)

    async def delete_by_group(self, group_id: str) -> int:
        """
        グループの全ランキングを削除

        Args:
            group_id: グループID

        Returns:
            削除されたランキング数
        """
        rankings = await self.list_by_group(group_id)
        count = 0
        for ranking in rankings:
            if await self.delete(ranking.id):
                count += 1
        return count


# ========== Phase 4: コメント・いいね機能リポジトリ ==========

from app.models.groups import Comment, Like


class CommentRepository(BaseRepository[Comment]):
    """コメントリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "group_comments", Comment)

    async def list_by_content(
        self,
        group_id: str,
        content_id: str,
        limit: Optional[int] = 50,
        offset: int = 0,
    ) -> List[Comment]:
        """
        コンテンツのコメント一覧を取得

        Args:
            group_id: グループID
            content_id: コンテンツID
            limit: 取得件数制限
            offset: オフセット

        Returns:
            コメントのリスト
        """
        return await self.list(
            filters=[
                ("group_id", "==", group_id),
                ("content_id", "==", content_id),
            ],
            order_by="-created_at",
            limit=limit,
            offset=offset,
        )

    async def create_comment(
        self,
        group_id: str,
        content_id: str,
        user_id: str,
        username: str,
        text: str,
    ) -> Comment:
        """
        新しいコメントを作成

        Args:
            group_id: グループID
            content_id: コンテンツID
            user_id: ユーザーID
            username: ユーザー名
            text: コメント本文

        Returns:
            作成されたコメント
        """
        comment = Comment(
            group_id=group_id,
            content_id=content_id,
            user_id=user_id,
            username=username,
            text=text,
        )
        return await self.create(comment)

    async def delete_by_content(self, content_id: str) -> int:
        """
        コンテンツIDでコメントを削除

        Args:
            content_id: コンテンツID

        Returns:
            削除されたコメント数
        """
        comments = await self.list(
            filters=[("content_id", "==", content_id)]
        )
        count = 0
        for comment in comments:
            if await self.delete(comment.id):
                count += 1
        return count


class LikeRepository(BaseRepository[Like]):
    """いいねリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "group_likes", Like)

    async def list_by_content(
        self,
        group_id: str,
        content_id: str,
        limit: Optional[int] = 100,
    ) -> List[Like]:
        """
        コンテンツのいいね一覧を取得

        Args:
            group_id: グループID
            content_id: コンテンツID
            limit: 取得件数制限

        Returns:
            いいねのリスト
        """
        return await self.list(
            filters=[
                ("group_id", "==", group_id),
                ("content_id", "==", content_id),
            ],
            order_by="-created_at",
            limit=limit,
        )

    async def get_user_like(
        self,
        group_id: str,
        content_id: str,
        user_id: str,
    ) -> Optional[Like]:
        """
        ユーザーの特定コンテンツへのいいねを取得

        Args:
            group_id: グループID
            content_id: コンテンツID
            user_id: ユーザーID

        Returns:
            いいね、存在しない場合None
        """
        likes = await self.list(
            filters=[
                ("group_id", "==", group_id),
                ("content_id", "==", content_id),
                ("user_id", "==", user_id),
            ],
            limit=1,
        )
        return likes[0] if likes else None

    async def create_like(
        self,
        group_id: str,
        content_id: str,
        user_id: str,
        username: str,
    ) -> Like:
        """
        新しいいいねを作成

        Args:
            group_id: グループID
            content_id: コンテンツID
            user_id: ユーザーID
            username: ユーザー名

        Returns:
            作成されたいいね
        """
        like = Like(
            group_id=group_id,
            content_id=content_id,
            user_id=user_id,
            username=username,
        )
        return await self.create(like)

    async def delete_by_content(self, content_id: str) -> int:
        """
        コンテンツIDでいいねを削除

        Args:
            content_id: コンテンツID

        Returns:
            削除されたいいね数
        """
        likes = await self.list(
            filters=[("content_id", "==", content_id)]
        )
        count = 0
        for like in likes:
            if await self.delete(like.id):
                count += 1
        return count
