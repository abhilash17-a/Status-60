"""Future team-ready authentication and access-control seam.

Currently configured for local single-user mode on Windows.
To enable multi-user team authentication later (SSO / OAuth / JWT / Windows Auth),
replace `get_current_user` to validate tokens and enforce roles against `UserContext`.
"""
from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class UserContext:
    user_id: str
    display_name: str
    role: str = "admin"
    team: Optional[str] = "local"


def get_current_user() -> UserContext:
    """Return the active user context (local owner in personal-use mode)."""
    return UserContext(user_id="local-user", display_name="Local Finance User", role="admin")
