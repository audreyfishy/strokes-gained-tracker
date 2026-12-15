import sys
sys.path.insert(0, '/Users/user/Applications/SG Tracker/SG-Tracker-New/backend')

from fastapi.testclient import TestClient
from app.main import app


client = TestClient(app)


def test_openapi_default_period_is_last_10_rounds():
    r = client.get('/api/openapi.json')
    assert r.status_code == 200
    spec = r.json()

    # Routes are registered under the API prefix (/api/v1)
    path = spec['paths'].get('/api/v1/groups/{group_id}/rankings/{category}')
    assert path is not None
    get_op = path.get('get')
    assert get_op is not None

    # Find the 'period' query parameter and assert its default
    params = get_op.get('parameters', [])
    period_param = None
    for p in params:
        if p.get('name') == 'period':
            period_param = p
            break

    assert period_param is not None, 'period parameter not found in openapi'
    # default is specified in the schema as the default value
    assert period_param.get('schema', {}).get('default') == 'last_10_rounds'
