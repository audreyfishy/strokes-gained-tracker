"""
Feedback attachment persistence helpers.

When feedback email delivery fails, screenshot binaries are stored in Cloud Storage
for later manual recovery. Once delivery succeeds, stored binaries are deleted.
"""
from __future__ import annotations

import os
import re
import logging
from datetime import datetime, timezone
from typing import List, Dict, Any

from google.cloud import storage

from app.core.email import EmailAttachment

logger = logging.getLogger(__name__)


def _get_bucket_name() -> str:
    explicit = os.getenv("FEEDBACK_STORAGE_BUCKET", "").strip()
    if explicit:
        return explicit

    firebase_bucket = os.getenv("FIREBASE_STORAGE_BUCKET", "").strip()
    if firebase_bucket:
        return firebase_bucket

    project_id = os.getenv("FIREBASE_PROJECT_ID", "").strip() or os.getenv("GCP_PROJECT_ID", "").strip()
    if not project_id:
        raise ValueError("Storage bucket could not be resolved (missing FEEDBACK_STORAGE_BUCKET and project ID)")

    # Default Firebase Storage bucket naming
    return f"{project_id}.appspot.com"


def _safe_filename(filename: str) -> str:
    return re.sub(r"[^a-zA-Z0-9._-]", "_", filename)


def _build_object_path(feedback_id: str, filename: str) -> str:
    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    return f"feedback-failures/{feedback_id}/{stamp}_{_safe_filename(filename)}"


def upload_failed_attachments(feedback_id: str, attachments: List[EmailAttachment]) -> List[Dict[str, Any]]:
    """Persist attachments to Cloud Storage and return stored metadata."""
    if not attachments:
        return []

    bucket_name = _get_bucket_name()
    client = storage.Client()
    bucket = client.bucket(bucket_name)

    stored: List[Dict[str, Any]] = []
    for attachment in attachments:
        object_path = _build_object_path(feedback_id, attachment.filename)
        blob = bucket.blob(object_path)
        blob.upload_from_string(
            attachment.content,
            content_type=attachment.content_type or "application/octet-stream",
        )
        stored.append({
            "bucket": bucket_name,
            "path": object_path,
            "filename": attachment.filename,
            "content_type": attachment.content_type,
            "size": len(attachment.content),
            "uploaded_at": datetime.utcnow().isoformat() + "Z",
        })

    logger.info(
        f"Stored {len(stored)} failed feedback attachments for feedback_id={feedback_id}"
    )
    return stored


def delete_stored_attachments(stored_attachments: List[Dict[str, Any]]) -> int:
    """Delete previously stored failed attachments. Returns deleted count."""
    if not stored_attachments:
        return 0

    client = storage.Client()
    deleted = 0

    for item in stored_attachments:
        bucket_name = item.get("bucket")
        path = item.get("path")
        if not bucket_name or not path:
            continue

        try:
            bucket = client.bucket(bucket_name)
            blob = bucket.blob(path)
            blob.delete()
            deleted += 1
        except Exception as exc:
            logger.warning(
                f"Failed to delete stored feedback attachment bucket={bucket_name}, path={path}: {exc}"
            )

    if deleted:
        logger.info(f"Deleted {deleted} stored feedback attachments")
    return deleted
