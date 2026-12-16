"""
依存性注入
"""
import os
from functools import lru_cache
from typing import Optional

import firebase_admin
from firebase_admin import credentials, firestore
from google.auth.credentials import AnonymousCredentials
from google.cloud.firestore_v1 import Client as FirestoreClient

from app.config import get_settings

settings = get_settings()

_firebase_app: Optional[firebase_admin.App] = None


def initialize_firebase() -> firebase_admin.App:
    """Firebase Adminを初期化（既に初期化済みの場合は既存のappを返す）"""
    global _firebase_app

    if _firebase_app is not None:
        return _firebase_app

    # 既存のアプリがあるかチェック（main.pyで初期化済みの場合）
    try:
        _firebase_app = firebase_admin.get_app()
        return _firebase_app
    except ValueError:
        # アプリが存在しない場合のみ初期化
        if settings.firebase_credentials_path and os.path.exists(settings.firebase_credentials_path):
            cred = credentials.Certificate(settings.firebase_credentials_path)
            _firebase_app = firebase_admin.initialize_app(cred, {
                'projectId': settings.firebase_project_id,
            })
        else:
            # デフォルト認証情報を使用（GCPで実行時）
            _firebase_app = firebase_admin.initialize_app(options={
                'projectId': settings.firebase_project_id,
            })

        return _firebase_app


_firestore_client: Optional[FirestoreClient] = None


def get_firestore_client() -> FirestoreClient:
    """Firestoreクライアントを取得"""
    global _firestore_client

    if _firestore_client is not None:
        return _firestore_client

    initialize_firebase()

    # エミュレータ使用時は認証情報なしで接続する（Firebase プロジェクトがなくても動く）
    emulator_host = settings.firestore_emulator_host or os.environ.get("FIRESTORE_EMULATOR_HOST")
    if emulator_host:
        os.environ["FIRESTORE_EMULATOR_HOST"] = emulator_host
        _firestore_client = FirestoreClient(
            project=settings.gcp_project_id,
            credentials=AnonymousCredentials(),
        )
        return _firestore_client

    # GOOGLE_CLOUD_PROJECT が未設定の場合は設定から補完
    if not os.environ.get("GOOGLE_CLOUD_PROJECT"):
        os.environ["GOOGLE_CLOUD_PROJECT"] = settings.gcp_project_id

    _firestore_client = firestore.client()
    return _firestore_client
