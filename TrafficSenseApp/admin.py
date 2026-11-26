from django.contrib import admin
from .models import (
    TrafficReport,
    Business,
    BusinessMembership,
    OperationalArea,
    DeliveryTrip,
)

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

# BusinessAdmin: Administrators can search businesses, filter by category and active status, and inspect their creators.
@admin.register(Business)
class BusinessAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "business_type",
        "created_by",
        "is_active",
        "created_at",
    )
    list_filter = (
        "business_type",
        "is_active",
        "created_at",
    )
    search_fields = (
        "name",
        "description",
        "created_by__username",
        "created_by__email",
    )
    readonly_fields = (
        "created_at",
        "updated_at",
    )
    list_select_related = ("created_by",)
    ordering = ("name",)
    list_per_page = 25

# BusinessMembershipAdmin: Administrators can inspect which users belong to which businesses, their roles and membership status.
@admin.register(BusinessMembership)
class BusinessMembershipAdmin(admin.ModelAdmin):
    list_display = (
        "business",
        "user",
        "role",
        "is_active",
        "joined_at",
    )
    list_filter = (
        "role",
        "is_active",
        "joined_at",
    )
    search_fields = (
        "business__name",
        "user__username",
        "user__email",
    )
    readonly_fields = (
        "joined_at",
        "updated_at",
    )
    list_select_related = (
        "business",
        "user",
    )
    ordering = ("business__name", "role")
    list_per_page = 25


@admin.register(OperationalArea)
class OperationalAreaAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "business",
        "location_name",
        "radius_km",
        "is_active",
        "created_by",
        "created_at",
    )
    list_filter = (
        "business",
        "is_active",
        "created_at",
    )
    search_fields = (
        "name",
        "location_name",
        "business__name",
        "created_by__username",
        "created_by__email",
    )
    readonly_fields = (
        "created_at",
        "updated_at",
    )
    list_select_related = (
        "business",
        "created_by",
    )
    ordering = ("business__name", "name")
    list_per_page = 25


@admin.register(DeliveryTrip)
class DeliveryTripAdmin(admin.ModelAdmin):
    # list_display shows the business, delivery partner, journey locations, timestamps and recorded distance.
    list_display = (
        "business",
        "delivery_partner",
        "origin_location",
        "destination_location",
        "started_at",
        "completed_at",
        "distance_km",
    )
    # list_filter helps administrators inspect trips by business, date and operational area.
    list_filter = (
        "business",
        "started_at",
        "origin_area",
        "destination_area",
    )
    # search_fields supports searching by business, delivery partner and journey locations.
    search_fields = (
        "business__name",
        "delivery_partner__username",
        "delivery_partner__email",
        "recorded_by__username",
        "origin_location",
        "destination_location",
        "notes",
    )
    readonly_fields = (
        "created_at",
        "updated_at",
    )
    # list_select_related reduces unnecessary database queries when displaying related records.
    list_select_related = (
        "business",
        "delivery_partner",
        "recorded_by",
        "origin_area",
        "destination_area",
    )
    # data_hierarchy allows administrators to navigate delivery records by date.
    date_hierarchy = "started_at"
    ordering = ("-started_at",)
    list_per_page = 25
