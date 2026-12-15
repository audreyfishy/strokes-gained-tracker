from fastapi import Header, HTTPException
import firebase_admin
from firebase_admin import auth as firebase_auth, credentials
import os

_initialized = False


def ensure_firebase():
    global _initialized
    if _initialized:
        return
    try:
        cred_path = os.environ.get("FIREBASE_CREDENTIALS_PATH")
        if cred_path and os.path.exists(cred_path):
            cred = credentials.Certificate(cred_path)
            firebase_admin.initialize_app(cred)
        else:
            # try default
            firebase_admin.initialize_app()
    except Exception:
        # in dev we can ignore initialization errors (when using emulator)
        pass
    _initialized = True


async def verify_token(authorization: str = Header(None)):
    ensure_firebase()
    if not authorization:
        raise HTTPException(status_code=401, detail="Missing Authorization header")
    if authorization.startswith("Bearer "):
        token = authorization.split(" ", 1)[1]
    else:
        token = authorization
    try:
        decoded = firebase_auth.verify_id_token(token)
        return decoded
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")
