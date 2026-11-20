from django.urls import path
from .auth_views import csrf_token_view, signup_api_view, login_api_view, session_api_view, logout_api_view

urlpatterns = [
    path("csrf/", csrf_token_view, name="csrf_token"), # GET-/api/auth/csrf/-Obtain CSRF token
    path("signup/", signup_api_view, name="signup_api"), # POST-/api/auth/signup/-Register account
    path("login/", login_api_view, name="login_api"), # POST-/api/auth/login/-Authenticate user
    path("me/", session_api_view, name="session_api"), # GET-/api/auth/me/-Verify current session
    path("logout/", logout_api_view, name="logout_api"), # POST-/api/auth/logout/-Terminate current session
]