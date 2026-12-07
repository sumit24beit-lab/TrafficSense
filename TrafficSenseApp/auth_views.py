import json
from math import ceil
from django.conf import settings
from django.db import IntegrityError, transaction
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_POST
from .auth_forms import TrafficSenseSignupForm
from django.http import JsonResponse # Sends JSON data to Next.js
from django.middleware.csrf import get_token # Generates the CSRF token
from django.views.decorators.csrf import ensure_csrf_cookie # Ensures Django sends the CSRF cookie.
from django.views.decorators.http import require_GET # Allows only GET requests to this endpoint.
from django.contrib.auth import (
    authenticate,
    get_user_model,
    login as auth_login,
    logout as auth_logout,
)
from django_ratelimit.core import get_usage
from django_ratelimit.decorators import ratelimit
from django.views.decorators.cache import never_cache
from .models import UserPortalPreference

@require_GET
@ensure_csrf_cookie
def csrf_token_view(request):
    """
    Generate a CSRF token and ensure its cookie is set in the browser.
    """
    return JsonResponse({"csrfToken": get_token(request)})

@require_POST
@csrf_protect
@ratelimit(
    group="signup_api_view",
    key="ip",
    rate="20/h",
    method="POST",
    block=False,
)
def signup_api_view(request):
    # Reject requests exceeding the signup rate limit.
    if getattr(request, "limited", False):
        usage = get_usage(
            request=request,
            group="signup_api_view",
            key="ip",
            rate="20/h",
            method="POST",
            increment=False,
        )
        retry_after = (
            max(1, ceil(usage["time_left"]))
            if usage
            else 3600
        )
        response = JsonResponse(
            {
                "success": False,
                "message": "Too many signup requests. Please try again later.",
            },
            status=429,
        )
        response["Retry-After"] = str(retry_after)
        return response
    # Accept JSON requests only.
    if request.content_type != "application/json":
        return JsonResponse(
            {
                "success": False,
                "message": "Content-Type must be application/json.",
            },
            status=415,
        )
    # Parse the incoming JSON.
    try:
        payload = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse(
            {
                "success": False,
                "message": "Invalid JSON request.",
            },
            status=400,
        )
    if not isinstance(payload, dict):
        return JsonResponse(
            {
                "success": False,
                "message": "Request body must be a JSON object.",
            },
            status=400,
        )
    # Validate the selected account purpose.
    account_purpose = payload.get(
        "accountPurpose",
        UserPortalPreference.Portal.CITIZEN,
    )
    if account_purpose not in UserPortalPreference.Portal.values:
        return JsonResponse(
            {
                "success": False,
                "message": "Invalid account purpose selected.",
            },
            status=400,
        )
    # Validate the submitted account details
    form = TrafficSenseSignupForm(
        data={
            "username": payload.get("username", ""),
            "email": payload.get("email", ""),
            "password1": payload.get("password", ""),
            "password2": payload.get("confirmPassword", ""),
        }
    )
    if not form.is_valid():
        errors = {
            field: [str(error) for error in field_errors]
            for field, field_errors in form.errors.items()
        }
        return JsonResponse(
            {
                "success": False,
                "message": "Please correct the submitted information.",
                "errors": errors,
            },
            status=400, # Indicates invalid submitted information.
        )
    # Create the account and save its preferred portal atomically.
    try:
        with transaction.atomic():
            user = form.save()
            UserPortalPreference.objects.create(
                user=user,
                preferred_portal=account_purpose,
            )
    except IntegrityError:
        return JsonResponse(
            {
                "success": False,
                "message": "This username or account information is already registered.",
            },
            status=409, # Indicates a registration conflict.
        )
    # Return safe account information only.
    return JsonResponse(
        {
            "success": True,
            "message": "Account created successfully. You can now sign in.",
            "user": {
                "username": user.username,
                "email": user.email,
                "preferredPortal": account_purpose,
            },
        },
        status=201, # Indicates successful resource creation.
    )

@require_POST
@csrf_protect
def login_api_view(request):
    # Accept JSON requests only.
    if request.content_type != "application/json":
        return JsonResponse(
            {
                "success": False,
                "message": "Content-Type must be application/json.",
            },
            status=415,
        )
    # Parse incoming JSON.
    try:
        payload = json.loads(request.body)

    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse(
            {
                "success": False,
                "message": "Invalid JSON request.",
            },
            status=400,
        )
    if not isinstance(payload, dict):
        return JsonResponse(
            {
                "success": False,
                "message": "Request body must be a JSON object.",
            },
            status=400,
        )
    remember_me = payload.get("rememberMe", False)
    if not isinstance(remember_me, bool):
        return JsonResponse(
            {
                "success": False,
                "message": "Invalid remember-me value.",
            },
            status=400,
        )
    identity = payload.get("identity")
    password = payload.get("password")
    if (
        not isinstance(identity, str)
        or not identity.strip()
        or not isinstance(password, str)
        or not password
    ):
        return JsonResponse(
            {
                "success": False,
                "message": "Username/email and password are required.",
            },
            status=400,
        )
    identity = identity.strip()
    User = get_user_model()
    # First, try an exact username match.
    candidate = User.objects.filter(
        username=identity
    ).first()
    # If no exact match, try a unique case-insensitive username.
    if candidate is None:
        username_matches = User.objects.filter(
            username__iexact=identity
        )
        if username_matches.count() == 1:
            candidate = username_matches.first()
        elif username_matches.exists():
            candidate = None
        else:
            # Finally, try a unique email match.
            email_matches = User.objects.filter(
                email__iexact=identity
            )
            if email_matches.count() == 1:
                candidate = email_matches.first()
    # Authenticate using the canonical username when an account is found.
    # For unknown accounts, still call authenticate() so Django emits
    # user_login_failed and Axes can record the attempt.
    authentication_username = (
        candidate.get_username()
        if candidate is not None
        else identity
    )
    user = authenticate(
        request,
        username=authentication_username,
        password=password,
    ) # Checks whether the submitted credentials are valid.
    if user is None:
        return JsonResponse(
            {
                "success": False,
                "message": "Invalid username/email or password.",
            },
            status=401,
        )
    # Attach the authenticated user to a Django session.
    auth_login(request, user) # Establishes an authenticated Django session.
    if remember_me:
        request.session.set_expiry(settings.SESSION_COOKIE_AGE)
    else:
        request.session.set_expiry(0)
    # Retrieve the user's preferred starting portal.
    preference, _ = UserPortalPreference.objects.get_or_create(
        user=user,
        defaults={
            "preferred_portal": UserPortalPreference.Portal.CITIZEN,
        },
    )
    return JsonResponse(
        {
            "success": True,
            "message": "Login successful.",
            "user": {
                "username": user.get_username(),
                "email": user.email,
                "preferredPortal":preference.preferred_portal,
            },
        },
        status=200,
    )

@require_GET
@never_cache
def session_api_view(request):
    """
    Return the currently authenticated user's basic information.
    """
    if not request.user.is_authenticated:
        return JsonResponse(
            {
                "success": False,
                "authenticated": False,
                "message": "Authentication required.",
            },
            status=401,
        )
    return JsonResponse(
        {
            "success": True,
            "authenticated": True,
            "user": {
                "username": request.user.get_username(),
                "email": request.user.email,
            },
        },
        status=200,
    )

@require_POST
@csrf_protect # Ensures logout cannot be triggered through an unverified cross-site request.
@never_cache # Prevents browsers and intermediary caches from storing the session response.
def logout_api_view(request):
    """
    Terminate the current Django session.
    """
    auth_logout(request) # Terminates the current Django session.
    return JsonResponse(
        {
            "success": True,
            "message": "You have been logged out successfully.",
        },
        status=200,
    )
