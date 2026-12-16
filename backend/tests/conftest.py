"""Dummy settings so the unit tests run without a .env file or a Firebase project."""
import os

for key, value in {
    "FIREBASE_PROJECT_ID": "test-project",
    "FIREBASE_API_KEY": "test-api-key",
    "FIREBASE_AUTH_DOMAIN": "test-project.firebaseapp.com",
    "GCP_PROJECT_ID": "test-project",
    "SECRET_KEY": "test-secret",
    "FIRESTORE_ENV": "test",
}.items():
    os.environ.setdefault(key, value)

import pytest  # noqa: E402

from app.dependencies import get_firestore_client  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def no_real_firestore():
    """Never build a real Firestore client, even when the machine has Google credentials."""
    app.dependency_overrides[get_firestore_client] = lambda: None
    yield
    app.dependency_overrides.pop(get_firestore_client, None)
