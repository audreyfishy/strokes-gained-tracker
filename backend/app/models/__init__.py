"""
Pydantic モデル定義

Firestoreデータベース用のデータモデル
"""
from app.models.users import (
    User,
    UserClubPreference,
    UserMembership,
    MembershipActivationCode,
    MembershipPlan,
)
from app.models.rounds import (
    Round,
    RoundHole,
    Shot,
    StrokesGainedReference,
    UserSGStat,
    Visibility,
)
from app.models.courses import (
    Course,
    CourseLoop,
    CourseHole,
    CourseLoopTee,
    CourseLoopTeeYardage,
)
from app.models.journals import (
    JournalEntry,
    JournalVisibility,
)
from app.models.groups import (
    SGComparisonGroup,
    GroupMembership,
    GroupRole,
)

__all__ = [
    # Users
    "User",
    "UserClubPreference",
    "UserMembership",
    "MembershipActivationCode",
    "MembershipPlan",
    # Rounds
    "Round",
    "RoundHole",
    "Shot",
    "StrokesGainedReference",
    "UserSGStat",
    "Visibility",
    # Courses
    "Course",
    "CourseLoop",
    "CourseHole",
    "CourseLoopTee",
    "CourseLoopTeeYardage",
    # Journals
    "JournalEntry",
    "JournalVisibility",
    # Groups
    "SGComparisonGroup",
    "GroupMembership",
    "GroupRole",
]
