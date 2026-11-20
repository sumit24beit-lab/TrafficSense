from pathlib import Path # A Python way to work with file and folder paths.
from uuid import (
    UUID, # A practically unique identifier
    uuid4,
)
from django.conf import settings
from django.core.exceptions import PermissionDenied

def get_user_workspace(request):
    """
    Return private directories belonging to the current
    authenticated user and browser session.
    """
    if not request.user.is_authenticated:
        raise PermissionDenied(
            "Authentication is required to access private storage."
        )
    # Retrieve the workspace identifier from the session.
    workspace_id = request.session.get("traffic_workspace_id")
    # Generate a new identifier if one doesn't exist or is invalid.
    try:
        workspace_id = UUID(str(workspace_id)).hex
    except (TypeError, ValueError, AttributeError):
        workspace_id = uuid4().hex
        request.session["traffic_workspace_id"] = workspace_id
    # Build a user-specific and session-specific directory.
    workspace_root = (
        Path(settings.PRIVATE_MEDIA_ROOT)
        / "users"
        / f"user_{request.user.pk}"
        / f"workspace_{workspace_id}"
    )
    datasets_dir = workspace_root / "datasets"
    charts_dir = workspace_root / "charts"
    # Create the directories when they are first needed.
    datasets_dir.mkdir(parents=True, exist_ok=True)
    charts_dir.mkdir(parents=True, exist_ok=True)
    return {
        "workspace_id": workspace_id,
        "root": workspace_root,
        "datasets": datasets_dir,
        "charts": charts_dir,
    }
