"""Guards against exposing player data without a login."""
from fastapi.routing import APIRoute

from app.core.auth import get_current_user, get_current_user_id, verify_firebase_token
from app.main import app

AUTH_DEPENDENCIES = {get_current_user, get_current_user_id, verify_firebase_token}

# Adding a path here means anyone on the internet can call it.
ANONYMOUS_PATHS = {
    "/",
    "/health",
    "/core/user/me",
    "/api/v1/auth/health",
    "/api/v1/courses",
    "/api/v1/courses/{course_id}",
    "/api/v1/courses/{course_id}/loops",
    "/api/v1/courses/{course_id}/loops/{loop_id}/holes",
    "/api/v1/courses/{course_id}/loops/{loop_id}/tees",
    "/api/v1/public/rounds/share/{share_token}",
    "/api/v1/public/rounds/share/{share_token}/holes",
    "/api/v1/public/rounds/share/{share_token}/shots",
    "/api/v1/rounds/sg-reference-data",
    "/api/v1/rounds/stats/pga-leaders",
    "/api/v1/rounds/analytics/pga-leaders",
}


def _requires_login(dependant) -> bool:
    return any(d.call in AUTH_DEPENDENCIES or _requires_login(d) for d in dependant.dependencies)


def test_only_listed_endpoints_are_anonymous():
    anonymous = {
        route.path
        for route in app.routes
        if isinstance(route, APIRoute) and not _requires_login(route.dependant)
    }
    assert anonymous == ANONYMOUS_PATHS
