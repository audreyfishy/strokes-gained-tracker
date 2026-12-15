"""
Email utility module for sending emails via SendGrid or SMTP.
"""
import os
import base64
import logging
from typing import List, Optional
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.base import MIMEBase
from email import encoders
import smtplib

logger = logging.getLogger(__name__)

# Environment variables for email configuration
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "")
FIRESTORE_ENV = os.getenv("FIRESTORE_ENV", "")


class EmailAttachment:
    """Represents an email attachment."""
    def __init__(self, filename: str, content: bytes, content_type: str):
        self.filename = filename
        self.content = content
        self.content_type = content_type


def send_email(
    to_email: str,
    subject: str,
    body_html: str,
    body_text: Optional[str] = None,
    attachments: Optional[List[EmailAttachment]] = None,
    from_email: Optional[str] = None,
) -> bool:
    """
    Send an email using SMTP.
    
    Args:
        to_email: Recipient email address
        subject: Email subject
        body_html: HTML body content
        body_text: Plain text body content (optional)
        attachments: List of attachments (optional)
        from_email: Sender email (defaults to SMTP_USER)
    
    Returns:
        True if email was sent successfully, False otherwise
    """
    if not SMTP_USER or not SMTP_PASSWORD:
        is_prod = FIRESTORE_ENV.lower() == "prod"
        log_level = logger.error if is_prod else logger.warning
        env_label = "PROD" if is_prod else "DEV"

        log_level(
            "SMTP credentials not configured. Email not sent. "
            f"env={env_label}, to={to_email}, subject={subject}"
        )

        # In development, log the email content but do not fail API flow
        if not is_prod:
            logger.info(f"[DEV] Would send email to: {to_email}")
            logger.info(f"[DEV] Subject: {subject}")
            logger.info(f"[DEV] Body: {body_text or body_html[:500]}")
            return True

        # In production, treat missing SMTP credentials as failure
        return False
    
    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = from_email or SMTP_USER
        msg["To"] = to_email
        
        # Attach text and HTML versions
        if body_text:
            msg.attach(MIMEText(body_text, "plain", "utf-8"))
        msg.attach(MIMEText(body_html, "html", "utf-8"))
        
        # Handle attachments
        if attachments:
            # Convert to mixed type for attachments
            msg_with_attachments = MIMEMultipart("mixed")
            msg_with_attachments["Subject"] = subject
            msg_with_attachments["From"] = from_email or SMTP_USER
            msg_with_attachments["To"] = to_email
            msg_with_attachments.attach(msg)
            
            for attachment in attachments:
                part = MIMEBase("application", "octet-stream")
                part.set_payload(attachment.content)
                encoders.encode_base64(part)
                part.add_header(
                    "Content-Disposition",
                    f"attachment; filename={attachment.filename}",
                )
                msg_with_attachments.attach(part)
            
            msg = msg_with_attachments
        
        # Send via SMTP
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.starttls()
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.send_message(msg)
        
        logger.info(f"Email sent successfully to {to_email}")
        return True
        
    except Exception as e:
        logger.error(f"Failed to send email: {e}")
        return False


def send_feedback_email(
    feedback_type: str,
    title: str,
    description: str,
    user_email: str,
    user_name: str,
    attachments: Optional[List[EmailAttachment]] = None,
) -> bool:
    """
    Send a feedback email to the admin.
    
    Args:
        feedback_type: Type of feedback (bug, improvement, other)
        title: Feedback title
        description: Feedback description
        user_email: User's email address
        user_name: User's display name
        attachments: Screenshot attachments
    
    Returns:
        True if email was sent successfully
    """
    type_labels = {
        "bug": "バグ報告",
        "improvement": "改善要望",
        "other": "その他",
    }
    type_label = type_labels.get(feedback_type, feedback_type)
    
    subject = f"[SG Tracker] {type_label}: {title}"
    
    icon = "📌"  # Standard pin icon for all types in email
    if feedback_type == "bug":
        icon = "❗"
    elif feedback_type == "improvement":
        icon = "✨"

    body_html = f"""
    <html>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #0ea5e9; border-bottom: 2px solid #0ea5e9; padding-bottom: 10px;">
                {icon} {type_label}
            </h2>
            
            <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
                <tr>
                    <td style="padding: 8px; background: #f8fafc; border: 1px solid #e2e8f0; font-weight: bold; width: 120px;">
                        タイトル
                    </td>
                    <td style="padding: 8px; border: 1px solid #e2e8f0;">
                        {title}
                    </td>
                </tr>
                <tr>
                    <td style="padding: 8px; background: #f8fafc; border: 1px solid #e2e8f0; font-weight: bold;">
                        報告者
                    </td>
                    <td style="padding: 8px; border: 1px solid #e2e8f0;">
                        {user_name} ({user_email})
                    </td>
                </tr>
            </table>
            
            <h3 style="color: #475569; margin-top: 24px;">詳細</h3>
            <div style="background: #f8fafc; padding: 16px; border-radius: 8px; white-space: pre-wrap;">
{description}
            </div>
            
            {"<p style='margin-top: 24px; color: #64748b;'>📎 添付ファイル: " + str(len(attachments)) + "件</p>" if attachments else ""}
            
            <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;">
            <p style="font-size: 12px; color: #94a3b8;">
                このメールは SG Tracker から自動送信されました。
            </p>
        </div>
    </body>
    </html>
    """
    
    body_text = f"""
[{type_label}]

タイトル: {title}
報告者: {user_name} ({user_email})

詳細:
{description}

{"添付ファイル: " + str(len(attachments)) + "件" if attachments else ""}

---
このメールは SG Tracker から自動送信されました。
    """
    
    # Run the blocking send_email function directly (will be run in threadpool by background tasks)
    # We create a new sync wrapper for send_email or just call it if it's sync.
    # Wait, I am modifying send_email to be sync in this same step.
    
    if not ADMIN_EMAIL:
        logger.warning("ADMIN_EMAIL is not set; feedback email skipped")
        return False

    return send_email(
        to_email=ADMIN_EMAIL,
        subject=subject,
        body_html=body_html,
        body_text=body_text,
        attachments=attachments,
    )
