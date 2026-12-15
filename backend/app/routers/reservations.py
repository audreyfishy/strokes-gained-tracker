"""Reservation assistant API."""

from typing import List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.auth import get_admin_user
from app.models.users import User
from app.services.reservations import (
    ReservationError,
    ReservationProfile,
    reservation_manager,
)


router = APIRouter(prefix="/reservations", tags=["reservations"])


class ReservationProfilePayload(BaseModel):
    last_name: str = Field(min_length=1)
    first_name: str = Field(min_length=1)
    last_kana_name: str = Field(min_length=1)
    first_kana_name: str = Field(min_length=1)
    birthday: str = Field(min_length=1, description="YYYY-MM-DD")
    phone_number: str = Field(min_length=1)
    email: str = Field(min_length=1)


class ReservationStartPayload(BaseModel):
    site_key: str = Field(min_length=1)
    selected_date_value: str = Field(min_length=1)
    selected_time_id: str = Field(min_length=1)
    profile: ReservationProfilePayload


class ReservationOtpPayload(BaseModel):
    otp_code: str = Field(min_length=1)


class ReservationSessionResponse(BaseModel):
    session_id: str
    site_key: str
    site_label: str
    selected_date_value: str
    selected_time_id: str
    selected_time_label: str
    profile: ReservationProfilePayload
    status: str
    step: str
    current_url: str
    browser_title: str
    detail: str
    created_at: str
    updated_at: str


@router.get("/sites")
async def list_sites(current_user: User = Depends(get_admin_user)):
    return reservation_manager.list_sites()


@router.get("/sites/{site_key}/slots")
async def list_slots(site_key: str, current_user: User = Depends(get_admin_user)):
    try:
        slots = reservation_manager.fetch_slots(site_key)
        return {
            "site_key": site_key,
            "slots": [
                {
                    "value": slot.value,
                    "label": slot.label,
                    "times": [
                        {
                            "capacity_id": time_option.capacity_id,
                            "label": time_option.label,
                            "note": time_option.note,
                        }
                        for time_option in slot.times
                    ],
                }
                for slot in slots
            ],
        }
    except ReservationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/sessions", response_model=ReservationSessionResponse)
async def start_session(payload: ReservationStartPayload, current_user: User = Depends(get_admin_user)):
    try:
        session = reservation_manager.start_session(
            site_key=payload.site_key,
            selected_date_value=payload.selected_date_value,
            selected_time_id=payload.selected_time_id,
            profile=ReservationProfile(**payload.profile.model_dump()),
        )
        return session.to_dict()
    except ReservationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/sessions/{session_id}", response_model=ReservationSessionResponse)
async def get_session(session_id: str, current_user: User = Depends(get_admin_user)):
    try:
        return reservation_manager.get_session(session_id).to_dict()
    except ReservationError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/sessions/{session_id}/advance", response_model=ReservationSessionResponse)
async def advance_session(session_id: str, current_user: User = Depends(get_admin_user)):
    try:
        return reservation_manager.advance_session(session_id).to_dict()
    except ReservationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/sessions/{session_id}/otp", response_model=ReservationSessionResponse)
async def submit_otp(session_id: str, payload: ReservationOtpPayload, current_user: User = Depends(get_admin_user)):
    try:
        return reservation_manager.submit_otp(session_id, payload.otp_code).to_dict()
    except ReservationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/sessions/{session_id}")
async def cancel_session(session_id: str, current_user: User = Depends(get_admin_user)):
    reservation_manager.close_session(session_id)
    return {"success": True}