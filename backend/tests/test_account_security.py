import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.auth import get_current_user
from app.dependencies import get_firestore_client
from app.models.users import User
from app.repositories.users import UserRepository
from app.routers import account_security


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def auth_user():
    return User(
        id="uid-123",
        email="old@example.com",
        display_name="Test User",
        photo_url=None,
        is_admin=False,
        is_temporary_account=False,
        requires_password_change=False,
    )


@pytest.fixture(autouse=True)
def override_dependencies(auth_user):
    async def _current_user_override():
        return auth_user

    async def _firestore_override():
        return None

    app.dependency_overrides[get_current_user] = _current_user_override
    app.dependency_overrides[get_firestore_client] = _firestore_override
    yield
    app.dependency_overrides = {}


@pytest.fixture(autouse=True)
def patch_verify(monkeypatch):
    async def _fake_verify(email, password):
        return None

    monkeypatch.setattr(account_security, "_verify_current_password", _fake_verify)


@pytest.fixture(autouse=True)
def patch_user_repo(monkeypatch, auth_user):
    async def _fake_update(self, document_id, updates):
        return auth_user.model_copy(update=updates)

    monkeypatch.setattr(UserRepository, "update", _fake_update, raising=False)


@pytest.fixture
def firebase_calls(monkeypatch):
    calls = []

    def _fake_update_user(uid, **kwargs):
        calls.append((uid, kwargs))

    def _fake_generate_link(email):
        return f"https://example.com/verify/{email}"

    monkeypatch.setattr(account_security.firebase_auth, "update_user", _fake_update_user)
    monkeypatch.setattr(
        account_security.firebase_auth,
        "generate_email_verification_link",
        _fake_generate_link,
    )

    return calls


def test_change_email_success(client, firebase_calls):
    response = client.post(
        "/api/v1/account-security/change-email",
        json={
            "current_password": "current-pass",
            "new_email": "new@example.com",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["success"] is True
    assert "new@example.com" in body["verification_link"]
    assert firebase_calls[0][1]["email"] == "new@example.com"


def test_change_email_rejects_same_address(client):
    response = client.post(
        "/api/v1/account-security/change-email",
        json={
            "current_password": "current-pass",
            "new_email": "old@example.com",
        },
    )

    assert response.status_code == 400
    assert "現在と異なる" in response.json()["detail"]


def test_change_password_success(client, firebase_calls):
    response = client.post(
        "/api/v1/account-security/change-password",
        json={
            "current_password": "current-pass",
            "new_password": "new-password-123",
        },
    )

    assert response.status_code == 200
    assert firebase_calls[-1][1]["password"] == "new-password-123"
