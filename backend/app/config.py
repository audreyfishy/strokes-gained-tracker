"""
アプリケーション設定
"""
from typing import Optional, List
from pydantic_settings import BaseSettings
from pydantic import Field
import json


class Settings(BaseSettings):
    """アプリケーション設定"""

    # Application
    app_name: str = Field(default="SG Tracker v2", alias="APP_NAME")
    app_version: str = Field(default="2.1.0", alias="APP_VERSION")
    debug: bool = Field(default=False, alias="DEBUG")
    api_prefix: str = Field(default="/api/v1", alias="API_PREFIX")

    # CORS
    cors_origins: List[str] = Field(
        default=[
            "http://localhost:5173",
            "http://localhost:5174",
            "http://localhost:3000",
            "http://localhost:8000",
            "http://127.0.0.1:5173",
            "http://127.0.0.1:4173",
            "https://sg-tracker-prod.web.app",
            "https://sg-tracker-prod.firebaseapp.com"
        ],
        alias="CORS_ORIGINS"
    )

    # Firebase
    firebase_project_id: str = Field(..., alias="FIREBASE_PROJECT_ID")
    firebase_credentials_path: Optional[str] = Field(None, alias="FIREBASE_CREDENTIALS_PATH")
    firebase_api_key: str = Field(..., alias="FIREBASE_API_KEY")
    firebase_auth_domain: str = Field(..., alias="FIREBASE_AUTH_DOMAIN")

    # GCP
    gcp_project_id: str = Field(..., alias="GCP_PROJECT_ID")
    google_cloud_project: Optional[str] = Field(None, alias="GOOGLE_CLOUD_PROJECT")

    # Security
    secret_key: str = Field(..., alias="SECRET_KEY")
    algorithm: str = Field(default="HS256", alias="ALGORITHM")
    access_token_expire_minutes: int = Field(default=60, alias="ACCESS_TOKEN_EXPIRE_MINUTES")

    # Email
    smtp_host: str = Field(default="smtp.gmail.com", alias="SMTP_HOST")
    smtp_port: int = Field(default=587, alias="SMTP_PORT")
    smtp_user: Optional[str] = Field(None, alias="SMTP_USER")
    smtp_password: Optional[str] = Field(None, alias="SMTP_PASSWORD")
    admin_email: str = Field(default="", alias="ADMIN_EMAIL")

    # Firestore Emulator (optional)
    firestore_emulator_host: Optional[str] = Field(None, alias="FIRESTORE_EMULATOR_HOST")

    # Firestore Environment (dev/prod)
    firestore_env: str = Field(default="dev", alias="FIRESTORE_ENV")

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        case_sensitive = False

        @classmethod
        def parse_env_var(cls, field_name: str, raw_val: str):
            # CORS_ORIGINSのようなJSON文字列をパース
            if field_name == "cors_origins":
                try:
                    return json.loads(raw_val)
                except json.JSONDecodeError:
                    return [raw_val]
            return raw_val


def get_settings() -> Settings:
    """設定のシングルトンインスタンスを取得"""
    return Settings()


def get_collection_name(base_name: str) -> str:
    """
    環境に応じたFirestoreコレクション名を取得
    
    Args:
        base_name: ベースとなるコレクション名（例: "users", "rounds"）
    
    Returns:
        環境プレフィックス付きのコレクション名（例: "dev_users", "prod_rounds"）
    """
    settings = get_settings()
    env = settings.firestore_env
    
    # prodの場合はプレフィックスなし（後方互換性のため）
    if env == "prod":
        return base_name
    
    # dev等の場合はプレフィックスを付ける
    return f"{env}_{base_name}"
