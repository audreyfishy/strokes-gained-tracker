"""
APIルーター
"""
from app.routers import auth, users, rounds, courses, journals, groups, admin, training, account_security, reservations

__all__ = [
    "auth",
    "users",
    "rounds",
    "courses",
    "journals",
    "groups",
    "admin",
    "training",
    "account_security",
    "reservations",
]
