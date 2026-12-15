"""
リポジトリ層

Firestoreとのデータアクセスを担当
"""
from app.repositories.base import BaseRepository
from app.repositories.users import (
    UserRepository,
    UserClubPreferenceRepository,
    UserMembershipRepository,
    MembershipActivationCodeRepository,
)
from app.repositories.rounds import (
    RoundRepository,
    RoundHoleRepository,
    ShotRepository,
    StrokesGainedReferenceRepository,
    UserSGStatRepository,
)
from app.repositories.courses import (
    CourseRepository,
    CourseLoopRepository,
    CourseHoleRepository,
    CourseLoopTeeRepository,
    CourseLoopTeeYardageRepository,
)
from app.repositories.journals import JournalEntryRepository
from app.repositories.groups import (
    SGComparisonGroupRepository,
    GroupMembershipRepository,
)

__all__ = [
    # Base
    "BaseRepository",
    # Users
    "UserRepository",
    "UserClubPreferenceRepository",
    "UserMembershipRepository",
    "MembershipActivationCodeRepository",
    # Rounds
    "RoundRepository",
    "RoundHoleRepository",
    "ShotRepository",
    "StrokesGainedReferenceRepository",
    "UserSGStatRepository",
    # Courses
    "CourseRepository",
    "CourseLoopRepository",
    "CourseHoleRepository",
    "CourseLoopTeeRepository",
    "CourseLoopTeeYardageRepository",
    # Journals
    "JournalEntryRepository",
    # Groups
    "SGComparisonGroupRepository",
    "GroupMembershipRepository",
]
