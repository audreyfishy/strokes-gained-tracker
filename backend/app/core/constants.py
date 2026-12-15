"""共有の定数定義"""

import os

# App-wide administrator. Set ADMIN_EMAIL in the environment; empty means no app admin.
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "").strip()


def is_app_admin_email(email) -> bool:
    """True only when ADMIN_EMAIL is configured and matches the given email."""
    return bool(ADMIN_EMAIL) and (email or "") == ADMIN_EMAIL
