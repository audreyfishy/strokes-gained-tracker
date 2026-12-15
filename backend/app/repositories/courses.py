"""
コース関連のリポジトリ
"""
from typing import Optional, List

from google.cloud.firestore_v1 import Client as FirestoreClient

from app.models.courses import (
    Course,
    CourseLoop,
    CourseHole,
    CourseLoopTee,
    CourseLoopTeeYardage,
    CourseDetail,
    CourseLoopWithHoles,
)
from app.repositories.base import BaseRepository


class CourseRepository(BaseRepository[Course]):
    """コースリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "courses", Course)

    async def search_by_name(
        self,
        query: str,
        limit: Optional[int] = 20,
    ) -> List[Course]:
        """
        名前でコースを検索

        Args:
            query: 検索クエリ
            limit: 取得件数制限

        Returns:
            コースのリスト
        """
        # Firestoreの制約により、部分一致検索は制限されている
        # 完全一致または前方一致のみサポート
        # より高度な検索にはAlgoliaやElasticsearchを使用

        # 前方一致検索 (name >= query && name < query + '\uf8ff')
        courses = await self.list(
            filters=[
                ("name", ">=", query),
                ("name", "<", query + "\uf8ff"),
            ],
            order_by="name",
            limit=limit,
        )

        return courses

    async def list_by_prefecture(
        self,
        prefecture: str,
        limit: Optional[int] = None,
    ) -> List[Course]:
        """
        都道府県でコース一覧を取得

        Args:
            prefecture: 都道府県
            limit: 取得件数制限

        Returns:
            コースのリスト
        """
        return await self.list(
            filters=[("prefecture", "==", prefecture)],
            order_by="name",
            limit=limit,
        )

    async def get_by_gora_id(self, gora_course_id: str) -> Optional[Course]:
        """
        楽天GORAコースIDでコースを取得

        Args:
            gora_course_id: 楽天GORAコースID

        Returns:
            コース、存在しない場合None
        """
        courses = await self.list(
            filters=[("gora_course_id", "==", gora_course_id)],
            limit=1,
        )
        return courses[0] if courses else None

    async def get_with_details(self, course_id: str) -> Optional[CourseDetail]:
        """
        詳細情報を含むコースを取得

        Args:
            course_id: コースID

        Returns:
            詳細情報を含むコース
        """
        course = await self.get(course_id)
        if not course:
            return None

        # リレーションデータを取得
        loop_repo = CourseLoopRepository(self.db)
        hole_repo = CourseHoleRepository(self.db)
        tee_repo = CourseLoopTeeRepository(self.db)

        loops = await loop_repo.list_by_course(course_id)
        loops_with_holes = []

        for loop in loops:
            holes = await hole_repo.list_by_loop(loop.id)
            tees = await tee_repo.list_by_loop(loop.id)

            loop_with_holes = CourseLoopWithHoles(
                **loop.model_dump(),
                holes=holes,
                tees=tees,
            )
            loops_with_holes.append(loop_with_holes)

        return CourseDetail(
            **course.model_dump(),
            loops=loops_with_holes,
        )


class CourseLoopRepository(BaseRepository[CourseLoop]):
    """サブコースリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "course_loops", CourseLoop)

    async def list_by_course(self, course_id: str) -> List[CourseLoop]:
        """
        コースのサブコース一覧を取得

        Args:
            course_id: コースID

        Returns:
            サブコースのリスト
        """
        return await self.list(
            filters=[("course_id", "==", course_id)],
            order_by="order",
        )

    async def delete_by_course(self, course_id: str) -> int:
        """
        コースの全サブコースを削除

        Args:
            course_id: コースID

        Returns:
            削除されたサブコース数
        """
        loops = await self.list_by_course(course_id)
        count = 0
        for loop in loops:
            if await self.delete(loop.id):
                count += 1
        return count


class CourseHoleRepository(BaseRepository[CourseHole]):
    """ホール情報リポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "course_holes", CourseHole)

    async def list_by_course(self, course_id: str) -> List[CourseHole]:
        """
        コースのホール一覧を取得

        Args:
            course_id: コースID

        Returns:
            ホールのリスト
        """
        return await self.list(
            filters=[("course_id", "==", course_id)],
            order_by="number",
        )

    async def list_by_loop(self, loop_id: str) -> List[CourseHole]:
        """
        サブコースのホール一覧を取得

        Args:
            loop_id: サブコースID

        Returns:
            ホールのリスト
        """
        return await self.list(
            filters=[("loop_id", "==", loop_id)],
            order_by="number",
        )

    async def get_hole(
        self,
        loop_id: str,
        hole_number: int,
    ) -> Optional[CourseHole]:
        """
        特定のホールを取得

        Args:
            loop_id: サブコースID
            hole_number: ホール番号

        Returns:
            ホール、存在しない場合None
        """
        holes = await self.list(
            filters=[
                ("loop_id", "==", loop_id),
                ("number", "==", hole_number),
            ],
            limit=1,
        )
        return holes[0] if holes else None

    async def delete_by_loop(self, loop_id: str) -> int:
        """
        サブコースの全ホールを削除

        Args:
            loop_id: サブコースID

        Returns:
            削除されたホール数
        """
        holes = await self.list_by_loop(loop_id)
        count = 0
        for hole in holes:
            if await self.delete(hole.id):
                count += 1
        return count


class CourseLoopTeeRepository(BaseRepository[CourseLoopTee]):
    """ティー設定リポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "course_loop_tees", CourseLoopTee)

    async def list_by_loop(self, loop_id: str) -> List[CourseLoopTee]:
        """
        サブコースのティー設定一覧を取得

        Args:
            loop_id: サブコースID

        Returns:
            ティー設定のリスト
        """
        return await self.list(
            filters=[("loop_id", "==", loop_id)],
            order_by="order",
        )

    async def get_by_name(
        self,
        loop_id: str,
        tee_name: str,
    ) -> Optional[CourseLoopTee]:
        """
        名前でティー設定を取得

        Args:
            loop_id: サブコースID
            tee_name: ティー名

        Returns:
            ティー設定、存在しない場合None
        """
        tees = await self.list(
            filters=[
                ("loop_id", "==", loop_id),
                ("name", "==", tee_name),
            ],
            limit=1,
        )
        return tees[0] if tees else None

    async def delete_by_loop(self, loop_id: str) -> int:
        """
        サブコースの全ティー設定を削除

        Args:
            loop_id: サブコースID

        Returns:
            削除されたティー設定数
        """
        tees = await self.list_by_loop(loop_id)
        count = 0
        for tee in tees:
            if await self.delete(tee.id):
                count += 1
        return count


class CourseLoopTeeYardageRepository(BaseRepository[CourseLoopTeeYardage]):
    """ティー別ヤーデージリポジトリ"""

    def __init__(self, db: FirestoreClient):
        super().__init__(db, "course_loop_tee_yardages", CourseLoopTeeYardage)

    async def list_by_tee(self, tee_id: str) -> List[CourseLoopTeeYardage]:
        """
        ティーのヤーデージ一覧を取得

        Args:
            tee_id: ティー設定ID

        Returns:
            ヤーデージのリスト
        """
        return await self.list(
            filters=[("tee_id", "==", tee_id)],
        )

    async def get_yardage(
        self,
        tee_id: str,
        hole_id: str,
    ) -> Optional[CourseLoopTeeYardage]:
        """
        特定のホールのヤーデージを取得

        Args:
            tee_id: ティー設定ID
            hole_id: ホールID

        Returns:
            ヤーデージ、存在しない場合None
        """
        yardages = await self.list(
            filters=[
                ("tee_id", "==", tee_id),
                ("hole_id", "==", hole_id),
            ],
            limit=1,
        )
        return yardages[0] if yardages else None

    async def delete_by_tee(self, tee_id: str) -> int:
        """
        ティーの全ヤーデージを削除

        Args:
            tee_id: ティー設定ID

        Returns:
            削除されたヤーデージ数
        """
        yardages = await self.list_by_tee(tee_id)
        count = 0
        for yardage in yardages:
            if await self.delete(yardage.id):
                count += 1
        return count
