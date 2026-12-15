import sys
sys.path.insert(0, '/Users/user/Applications/SG Tracker/SG-Tracker-New/backend')

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_get_root():
    r = client.get('/')
    assert r.status_code == 200
    assert r.json().get('message')

def test_get_me():
    r = client.get('/core/user/me')
    assert r.status_code == 200
    data = r.json()
    assert data['uid'] == 'test-uid'
    assert data['email'] == 'test@example.com'
