from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional, List

router = APIRouter(prefix="/core", tags=["core"])

# Minimal schemas
class UserResponse(BaseModel):
    uid: str
    email: str
    display_name: Optional[str] = None

class ClubPrefs(BaseModel):
    user_id: str
    clubs: List[str] = []

class RedeemRequest(BaseModel):
    code: str

# Dependency placeholders
async def get_current_user():
    # In real implementation, verify Firebase token
    return {"uid": "test-uid", "email": "test@example.com"}

# Routes
@router.get("/user/me", response_model=UserResponse)
async def get_me(user=Depends(get_current_user)):
    return UserResponse(uid=user["uid"], email=user["email"], display_name=user.get("display_name"))

@router.put("/user/me", response_model=UserResponse)
async def update_me(payload: UserResponse, user=Depends(get_current_user)):
    # TODO: persist to Firestore
    return payload

@router.get("/clubs/preferences", response_model=ClubPrefs)
async def get_club_prefs(user=Depends(get_current_user)):
    # TODO: load from Firestore
    return ClubPrefs(user_id=user["uid"], clubs=["1W","3W","5W"])

@router.post("/clubs/preferences", response_model=ClubPrefs)
async def update_club_prefs(prefs: ClubPrefs, user=Depends(get_current_user)):
    # TODO: save to Firestore
    return prefs

@router.post("/membership/redeem")
async def redeem_code(req: RedeemRequest, user=Depends(get_current_user)):
    # TODO: transactional redeem
    if req.code == "INVALID":
        raise HTTPException(status_code=400, detail="Invalid code")
    return {"ok": True, "code": req.code}
