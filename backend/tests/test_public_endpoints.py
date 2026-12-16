"""Guards against exposing player data without a login."""
from fastapi.routing import APIRoute

from app.core.auth import get_current_user, get_current_user_id, verify_firebase_token
from app.main import app

AUTH_DEPENDENCIES = {get_current_user, get_current_user_id, verify_firebase_token}

# Adding an operation here means anyone on the internet can call it.
ANONYMOUS_OPERATIONS = {
    ("GET", "/"),
    ("GET", "/health"),
    ("GET", "/core/user/me"),
    ("GET", "/api/v1/auth/health"),
    ("GET", "/api/v1/courses"),
    ("GET", "/api/v1/courses/{course_id}"),
    ("GET", "/api/v1/courses/{course_id}/loops"),
    ("GET", "/api/v1/courses/{course_id}/loops/{loop_id}/holes"),
    ("GET", "/api/v1/courses/{course_id}/loops/{loop_id}/tees"),
    ("GET", "/api/v1/public/rounds/share/{share_token}"),
    ("GET", "/api/v1/public/rounds/share/{share_token}/holes"),
    ("GET", "/api/v1/public/rounds/share/{share_token}/shots"),
    ("GET", "/api/v1/rounds/sg-reference-data"),
    ("GET", "/api/v1/rounds/stats/pga-leaders"),
    ("GET", "/api/v1/rounds/analytics/pga-leaders"),
}


def _requires_login(dependant) -> bool:
    return any(d.call in AUTH_DEPENDENCIES or _requires_login(d) for d in dependant.dependencies)


def test_only_listed_endpoints_are_anonymous():
    anonymous = {
        (method, route.path)
        for route in app.routes
        if isinstance(route, APIRoute) and not _requires_login(route.dependant)
        for method in route.methods
    }
    assert anonymous == ANONYMOUS_OPERATIONS
