from django.contrib import admin
from .models import TrafficReport

@admin.register(TrafficReport)
class TrafficReportAdmin(admin.ModelAdmin):
    list_display = (
        "location_name",
        "report_type",
        "severity",
        "reported_at",
        "expires_at",
    )
    list_filter = (
        "report_type",
        "severity",
        "reported_at",
    )
    search_fields = (
        "location_name",
        "description",
    )
    readonly_fields = (
        "reported_at",
    )
    date_hierarchy = "reported_at"
    ordering = ("-reported_at",)
    list_per_page = 25
