"""
Feedback repository for storing feedback data in Firestore.
"""
import logging
from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field
from google.cloud.firestore_v1 import Client as FirestoreClient
from app.utils.firestore_names import collection_name

logger = logging.getLogger(__name__)


class FeedbackEntry(BaseModel):
    """Model for feedback entry stored in Firestore."""
    id: Optional[str] = None
    feedback_type: str = Field(..., description="Type: bug, improvement, other")
    title: str = Field(..., description="Feedback title")
    description: str = Field(..., description="Feedback description")
    user_id: str = Field(..., description="User ID who submitted")
    user_email: str = Field(..., description="User email")
    user_name: str = Field(..., description="User display name")
    has_attachments: bool = Field(default=False, description="Whether email has attachments")
    attachment_count: int = Field(default=0, description="Number of attachments")
    failed_attachments: List[Dict[str, Any]] = Field(
        default_factory=list,
        description="Stored screenshot metadata when email delivery fails"
    )
    email_sent: bool = Field(default=False, description="Whether feedback email was delivered")
    email_sent_at: Optional[datetime] = Field(default=None, description="Email delivery timestamp")
    email_error: Optional[str] = Field(default=None, description="Latest email error message")
    email_failed_at: Optional[datetime] = Field(default=None, description="Latest email failure timestamp")
    status: str = Field(default="new", description="Status: new, in_progress, resolved, closed")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: Optional[datetime] = None


class FeedbackRepository:
    """Repository for managing feedback entries in Firestore."""
    
    COLLECTION_NAME = "feedback"
    
    def __init__(self, db: FirestoreClient):
        self.db = db
        self._collection = db.collection(collection_name(self.COLLECTION_NAME))
    
    async def create(self, feedback: FeedbackEntry) -> FeedbackEntry:
        """
        Create a new feedback entry.
        
        Args:
            feedback: FeedbackEntry to create
            
        Returns:
            Created FeedbackEntry with ID
        """
        data = feedback.model_dump(exclude={"id"})
        data["created_at"] = datetime.utcnow()
        
        # Add document
        doc_ref = self._collection.document()
        doc_ref.set(data)
        
        feedback.id = doc_ref.id
        logger.info(f"Created feedback entry: {doc_ref.id}")
        
        return feedback
    
    async def get(self, feedback_id: str) -> Optional[FeedbackEntry]:
        """Get a feedback entry by ID."""
        doc = self._collection.document(feedback_id).get()
        if not doc.exists:
            return None
        
        data = doc.to_dict()
        data["id"] = doc.id
        return FeedbackEntry(**data)
    
    async def list_all(self, limit: int = 100) -> List[FeedbackEntry]:
        """List all feedback entries, ordered by creation date descending."""
        docs = self._collection.order_by("created_at", direction="DESCENDING").limit(limit).stream()
        
        entries = []
        for doc in docs:
            data = doc.to_dict()
            data["id"] = doc.id
            entries.append(FeedbackEntry(**data))
        
        return entries
    
    async def update_status(self, feedback_id: str, status: str) -> Optional[FeedbackEntry]:
        """Update the status of a feedback entry."""
        doc_ref = self._collection.document(feedback_id)
        doc = doc_ref.get()
        
        if not doc.exists:
            return None
        
        doc_ref.update({
            "status": status,
            "updated_at": datetime.utcnow()
        })
        
        return await self.get(feedback_id)

    async def update_fields(self, feedback_id: str, fields: Dict[str, Any]) -> Optional[FeedbackEntry]:
        """Update arbitrary fields for a feedback entry."""
        doc_ref = self._collection.document(feedback_id)
        doc = doc_ref.get()

        if not doc.exists:
            return None

        update_data = {**fields, "updated_at": datetime.utcnow()}
        doc_ref.update(update_data)
        return await self.get(feedback_id)
