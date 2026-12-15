"""
Feedback router for handling user bug reports and improvement suggestions.
"""
import logging
from datetime import datetime
from typing import List
from fastapi import APIRouter, Depends, File, Form, UploadFile, HTTPException
from pydantic import BaseModel
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.core.auth import get_current_user
from app.core.email import send_feedback_email, EmailAttachment
from app.dependencies import get_firestore_client
from app.models.users import User
from app.repositories.feedback import FeedbackRepository, FeedbackEntry
from app.services.feedback_attachments import upload_failed_attachments, delete_stored_attachments

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/feedback", tags=["feedback"])

# Gmail attachment limits
# Gmail allows 25MB total for attachments, but we'll be conservative
MAX_TOTAL_ATTACHMENT_SIZE = 20 * 1024 * 1024  # 20MB total (leaving room for email overhead)
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB per file
MAX_FILES = 5
ALLOWED_CONTENT_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"]


class FeedbackResponse(BaseModel):
    """Response model for feedback submission."""
    success: bool
    message: str
    feedback_id: str = None


@router.post("", response_model=FeedbackResponse)
async def submit_feedback(
    feedback_type: str = Form(..., description="Feedback type: bug, improvement, other"),
    title: str = Form(..., description="Feedback title", max_length=200),
    description: str = Form(..., description="Feedback description", max_length=5000),
    screenshots: List[UploadFile] = File(default=[], description="Screenshot attachments"),
    current_user: User = Depends(get_current_user),
    db: FirestoreClient = Depends(get_firestore_client),
):
    """
    Submit feedback (bug report, improvement suggestion, etc.) to the admin.
    
    - Accepts up to 5 screenshot attachments (max 10MB each, 20MB total)
    - Sends email with attachments to admin account
    - Stores text data (without images) in Firestore for record-keeping
    """
    # Validate feedback type
    valid_types = ["bug", "improvement", "other"]
    if feedback_type not in valid_types:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid feedback type. Must be one of: {', '.join(valid_types)}"
        )
    
    # Validate number of files
    if len(screenshots) > MAX_FILES:
        raise HTTPException(
            status_code=400,
            detail=f"Too many files. Maximum {MAX_FILES} files allowed."
        )
    
    # Process attachments
    attachments: List[EmailAttachment] = []
    total_size = 0
    
    for i, file in enumerate(screenshots):
        # Skip empty file inputs
        if not file.filename:
            continue
            
        # Validate content type
        if file.content_type not in ALLOWED_CONTENT_TYPES:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid file type for {file.filename}. Allowed types: JPEG, PNG, GIF, WebP"
            )
        
        # Read file content
        content = await file.read()
        file_size = len(content)
        
        # Validate individual file size
        if file_size > MAX_FILE_SIZE:
            raise HTTPException(
                status_code=400,
                detail=f"File {file.filename} is too large. Maximum size is 10MB per file."
            )
        
        # Validate total size
        total_size += file_size
        if total_size > MAX_TOTAL_ATTACHMENT_SIZE:
            raise HTTPException(
                status_code=400,
                detail=f"Total attachment size exceeds 20MB limit."
            )
        
        attachments.append(EmailAttachment(
            filename=file.filename or f"screenshot_{i+1}.png",
            content=content,
            content_type=file.content_type or "image/png",
        ))
    
    # Store text data in Firestore (without images)
    feedback_repo = FeedbackRepository(db)
    feedback_entry = FeedbackEntry(
        feedback_type=feedback_type,
        title=title,
        description=description,
        user_id=current_user.id,
        user_email=current_user.email or "unknown@user.com",
        user_name=current_user.display_name or "Unknown User",
        has_attachments=len(attachments) > 0,
        attachment_count=len(attachments),
    )
    
    try:
        saved_feedback = await feedback_repo.create(feedback_entry)
        logger.info(f"Feedback saved to Firestore: {saved_feedback.id}")
    except Exception as e:
        logger.error(f"Failed to save feedback to Firestore: {e}")
        # Continue with email even if Firestore save fails
        saved_feedback = feedback_entry
        saved_feedback.id = "unknown"

    # Send email synchronously and fail fast if delivery setup is broken.
    # (Prevents silent success when SMTP credentials are missing in production)
    email_sent = send_feedback_email(
        feedback_type=feedback_type,
        title=title,
        description=description,
        user_email=current_user.email or "unknown@user.com",
        user_name=current_user.display_name or "Unknown User",
        attachments=attachments if attachments else None,
    )

    if not email_sent:
        stored_attachments = []
        if attachments and saved_feedback.id != "unknown":
            try:
                stored_attachments = upload_failed_attachments(saved_feedback.id, attachments)
            except Exception as e:
                logger.error(f"Failed to persist attachments after email failure: {e}")

        if saved_feedback.id != "unknown":
            try:
                await feedback_repo.update_fields(saved_feedback.id, {
                    "email_sent": False,
                    "email_error": "SMTP delivery failed",
                    "email_failed_at": datetime.utcnow(),
                    "failed_attachments": stored_attachments,
                })
            except Exception as e:
                logger.error(f"Failed to update feedback failure state: {e}")

        logger.error(
            f"Feedback email send failed. feedback_id={saved_feedback.id}, "
            f"user={current_user.email}, title={title}"
        )
        raise HTTPException(
            status_code=503,
            detail="フィードバックは保存されましたが、通知メール送信に失敗しました。しばらくして再度お試しください。"
        )

    # Success path: remove any persisted binaries for this feedback (if present)
    if saved_feedback.id != "unknown":
        latest_feedback = await feedback_repo.get(saved_feedback.id)
        if latest_feedback and latest_feedback.failed_attachments:
            delete_stored_attachments(latest_feedback.failed_attachments)

    if saved_feedback.id != "unknown":
        try:
            await feedback_repo.update_fields(saved_feedback.id, {
                "email_sent": True,
                "email_sent_at": datetime.utcnow(),
                "email_error": None,
                "email_failed_at": None,
                "failed_attachments": [],
            })
        except Exception as e:
            logger.warning(f"Failed to update feedback success state: {e}")
    
    logger.info(f"Feedback submitted by {current_user.email}: {title}")
    return FeedbackResponse(
        success=True,
        message="フィードバックを送信しました。ご報告ありがとうございます。",
        feedback_id=saved_feedback.id,
    )
