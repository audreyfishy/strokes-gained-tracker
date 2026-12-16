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
