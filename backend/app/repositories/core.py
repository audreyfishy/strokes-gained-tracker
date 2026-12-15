from google.cloud import firestore
from app.utils.firestore_names import collection_ref
from typing import Optional, Dict, Any

# Minimal Firestore repository helpers


def get_db():
    # If FIRESTORE_EMULATOR_HOST is set, the client will connect to emulator
    return firestore.Client()


def get_user_by_uid(uid: str) -> Optional[Dict[str, Any]]:
    db = get_db()
    doc = collection_ref(db, "users").document(uid).get()
    if not doc.exists:
        return None
    return doc.to_dict()


def create_or_update_user(uid: str, data: Dict[str, Any]):
    db = get_db()
    collection_ref(db, "users").document(uid).set(data, merge=True)
    return True


def get_club_preferences(uid: str):
    db = get_db()
    doc = collection_ref(db, "club_prefs").document(uid).get()
    if not doc.exists:
        return None
    return doc.to_dict()


def set_club_preferences(uid: str, prefs: Dict[str, Any]):
    db = get_db()
    collection_ref(db, "club_prefs").document(uid).set(prefs)
    return True


def redeem_activation_code(code: str, uid: str) -> bool:
    db = get_db()
    # minimal naive implementation (no transaction)
    docs = list(collection_ref(db, "activation_codes").where("code", "==", code).limit(1).stream())
    if not docs:
        return False
    ac = docs[0]
    data = ac.to_dict()
    if not data.get("is_active", True):
        return False
    used_count = data.get("used_count", 0)
    max_uses = data.get("max_uses", 1)
    if used_count >= max_uses:
        return False
    # increment used_count
    ac.reference.update({"used_count": used_count + 1})
    # create membership doc
    collection_ref(db, "memberships").document(uid).set(
        {"plan": data.get("plan", "free"), "activated_at": firestore.SERVER_TIMESTAMP}
    )
    return True
