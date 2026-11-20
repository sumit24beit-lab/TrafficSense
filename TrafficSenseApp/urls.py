from django.urls import path

from .views import (
    login_view,
    signup_view,
    index_view,
    demo_view,
    upload_view,
    dashboard_view,
    insights_view,
    report_view,
    clear_data_view,
    state_datasets_view,
    state_availability_view,
    citizen_report_view,
    active_reports_view,
)

urlpatterns = [
    path('', index_view, name='index'),
    path('demo/', demo_view, name='demo'),
    path('login/', login_view, name='login'),
    path('signup/', signup_view, name='signup'),
    path('upload/', upload_view, name='upload'),
    path('dashboard/', dashboard_view, name='dashboard'),
    path('insights/', insights_view, name='insights'),
    path('report/', report_view, name='report'),
    path('clear/', clear_data_view, name='clear_data'),
    # State-wise dataset availability API
    path(
        'api/state-datasets/',
        state_datasets_view,
        name='state_datasets'
    ),
    path(
        'api/state-availability/',
        state_availability_view,
        name='state_availability'
    ),
    path(
        "report-traffic/",
        citizen_report_view,
        name="citizen_report",
    ),
    path(
        "active-reports/",
        active_reports_view,
        name="active_reports",
    )
]