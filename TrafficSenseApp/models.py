from datetime import timedelta

from django.conf import settings
from django.core.validators import MinValueValidator, MaxValueValidator
from django.db import models
from django.db.models import Q
from django.utils import timezone
from django.core.exceptions import ValidationError

# Create your models here.
class TrafficReport(models.Model):
    # Types of traffic situations citizens can report.
    class ReportType(models.TextChoices):
        ACCIDENT = "accident", "Accident"
        CONSTRUCTION = "construction", "Road Construction"
        HEAVY_TRAFFIC = "heavy_traffic", "Heavy Traffic"
        ROAD_CLOSURE = "road_closure", "Road Closure"
        WATERLOGGING = "waterlogging", "Waterlogging"
        OTHER = "other", "Other"
    # Reported traffic severity.
    class Severity(models.TextChoices):
        LOW = "low", "Low"
        MEDIUM = "medium", "Medium"
        HIGH = "high", "High"
        SEVERE = "severe", "Severe"
    # Location information
    location_name = models.CharField(max_length=200)
    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        validators=[
            MinValueValidator(-90),
            MaxValueValidator(90),
        ],
    )
    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        validators=[
            MinValueValidator(-180),
            MaxValueValidator(180),
        ],
    )
    # Traffic report information.
    report_type = models.CharField(
        max_length=30,
        choices=ReportType.choices,
    )
    severity = models.CharField(
        max_length=10,
        choices=Severity.choices,
        default=Severity.MEDIUM,
    )
    description = models.TextField(blank=True)
    # Account that submitted this traffic report.
    reported_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="traffic_reports",
    )
    # Report lifecycle.
    reported_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(
        null=True,
        blank=True,
    )
    def save(self, *args, **kwargs):
        # Default report validity: 2 hours.
        if self.expires_at is None:
            self.expires_at = (
                timezone.now() + timedelta(hours=2)
            )
        super().save(*args, **kwargs)
    @property
    def is_active(self):
        return (
            self.expires_at is not None
            and self.expires_at > timezone.now()
        )
    def __str__(self):
        return (
            f"{self.get_report_type_display()} "
            f"at {self.location_name}"
        )
    class Meta:
        ordering = ["-reported_at"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(latitude__isnull=True, longitude__isnull=True)
                    | Q(latitude__isnull=False, longitude__isnull=False)
                ),
                name="traffic_report_coordinates_both_or_none",
                violation_error_message=(
                    "Please provide both latitude and longitude, "
                    "or leave both empty."
                ),
            )
        ]
        indexes = [
            models.Index(
                fields=["expires_at"],
                name="traffic_report_exp_idx",
            )
        ]

class SavedPlace(models.Model):
    """
    A frequently visited location saved privately by a citizen.
    """
    class Category(models.TextChoices):
        HOME = "home", "Home"
        WORKPLACE = "workplace", "Workplace"
        COLLEGE = "college", "College"
        MARKET = "market", "Market"
        OTHER = "other", "Other"
    # The citizen who owns this saved place.
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="saved_places",
    )
    # A name chosen by the citizen, e.g. "My Home".
    name = models.CharField(max_length=80)
    # The purpose or category of this location.
    category = models.CharField(
        max_length=20,
        choices=Category.choices,
        default=Category.OTHER,
    )
    # Address returned by Geoapify.
    location_name = models.CharField(max_length=255)
    # Geographic coordinates
    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        validators=[
            MinValueValidator(-90),
            MaxValueValidator(90),
        ],
    )
    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        validators=[
            MinValueValidator(-180),
            MaxValueValidator(180),
        ],
    )
    # Geoapify identifier, when available.
    provider_place_id = models.CharField(
        max_length=255,
        blank=True,
        default="",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(
                fields=["user", "-created_at"],
                name="saved_place_user_created_idx",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(
                    latitude__gte=-90,
                    latitude__lte=90,
                ),
                name="saved_place_lat_range",
            ),
            models.CheckConstraint(
                condition=Q(
                    longitude__gte=-180,
                    longitude__lte=180,
                ),
                name="saved_place_lon_range",
            ),
        ]
    def __str__(self):
        return self.name


class Business(models.Model):
    """
    Represents an independent business workspace.
    """
    class BusinessType(models.TextChoices):
        FOOD_DELIVERY = "food_delivery", "Food Delivery"
        RETAIL = "retail", "Retail"
        E_COMMERCE = "e_commerce", "E-commerce"
        LOGISTICS = "logistics", "Logistics"
        OTHER = "other", "Other"
    name = models.CharField(max_length=150)
    business_type = models.CharField(
        max_length=30,
        choices=BusinessType.choices,
        default=BusinessType.OTHER,
    )
    description = models.TextField(blank=True)
    # Account that originally created this business.
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_businesses",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    class Meta:
        ordering = ["name", "id"]
        indexes = [
            models.Index(
                fields=["is_active", "name"],
                name="business_active_name_idx",
            ),
        ]
    def __str__(self):
        return self.name

class BusinessMembership(models.Model):
    """
    Connects a Django user to a business with a specific role.
    """
    class Role(models.TextChoices):
        OWNER = "owner", "Owner"
        MANAGER = "manager", "Manager"
        DISPATCHER = "dispatcher", "Dispatcher"
        DELIVERY_PARTNER = "delivery_partner", "Delivery Partner"
    business = models.ForeignKey(
        Business,
        on_delete=models.CASCADE,
        related_name="memberships",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="business_memberships",
    )
    reports_to = models.ForeignKey(
        "self",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="direct_reports",
    )
    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.DELIVERY_PARTNER,
    )
    is_active = models.BooleanField(default=True)
    joined_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    class Meta:
        ordering = ["business_id", "role", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "user"],
                name="unique_business_user_membership",
            ),
        ]
        indexes = [
            models.Index(
                fields=["business", "is_active"],
                name="membership_business_active_idx",
            ),
            models.Index(
                fields=["user", "is_active"],
                name="membership_user_active_idx",
            ),
        ]
    def __str__(self):
        return (
            f"{self.user} - {self.business.name} "
            f"({self.get_role_display()})"
        )

class OperationalArea(models.Model):
    """
    Represents a geographical area where a business operates.
    """
    business = models.ForeignKey(
        Business,
        on_delete=models.CASCADE,
        related_name="operational_areas",
    )
    name = models.CharField(max_length=100)
    location_name = models.CharField(max_length=255)
    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        validators=[
            MinValueValidator(-90),
            MaxValueValidator(90),
        ],
    )
    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        validators=[
            MinValueValidator(-180),
            MaxValueValidator(180),
        ],
    )
    radius_km = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=2.00,
        validators=[
            MinValueValidator(0.10),
            MaxValueValidator(100.00),
        ],
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_operational_areas",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    class Meta:
        ordering = ["business_id", "name", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "name"],
                name="unique_business_operational_area",
            ),
            models.CheckConstraint(
                condition=Q(
                    radius_km__gte=0.10,
                    radius_km__lte=100.00,
                ),
                name="operational_area_radius_range",
            ),
            models.CheckConstraint(
                condition=Q(
                    latitude__gte=-90,
                    latitude__lte=90,
                ),
                name="operational_area_lat_range",
            ),
            models.CheckConstraint(
                condition=Q(
                    longitude__gte=-180,
                    longitude__lte=180,
                ),
                name="operational_area_lon_range",
            ),
        ]
        indexes = [
            models.Index(
                fields=["business", "is_active"],
                name="op_area_biz_active_idx",
            ),
        ]
    def __str__(self):
        return f"{self.business.name} - {self.name}"

class DeliveryTrip(models.Model):
    """
    Stores manually recorded delivery journeys, including in-progress and completed journeys.
    """
    business =models.ForeignKey(
        Business,
        on_delete=models.PROTECT,
        related_name="delivery_trips",
    )
    delivery_partner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="delivery_trips",
    )
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="recorded_delivery_trips",
    )
    origin_area = models.ForeignKey(
        OperationalArea,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="origin_trips",
    )
    destination_area = models.ForeignKey(
        OperationalArea,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="destination_trips",
    )
    # Starting Location.
    origin_location = models.CharField(max_length=255)
    origin_latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        validators=[
            MinValueValidator(-90),
            MaxValueValidator(90),
        ],
    )
    origin_longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        validators=[
            MinValueValidator(-180),
            MaxValueValidator(180),
        ],
    )
    # Delivery destination
    destination_location = models.CharField(max_length=255)
    destination_latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        validators=[
            MinValueValidator(-90),
            MaxValueValidator(90),
        ],
    )
    destination_longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        validators=[
            MinValueValidator(-180),
            MaxValueValidator(180),
        ],
    )
    # Journey timing.
    started_at = models.DateTimeField()
    completed_at = models.DateTimeField(
        null=True,
        blank=True,
    )
    # Optional recorded road distance.
    distance_km = models.DecimalField(
        max_digits=7,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[
            MinValueValidator(0.01),
            MaxValueValidator(99999.99),
        ],
    )
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def clean(self):
        super().clean()
        errors={}
        if self.business_id:
            # The delivery partner must have an active
            # Delivery Partner membership in this business.
            if self.delivery_partner_id:
                partner_exists = BusinessMembership.objects.filter(
                    business_id=self.business_id,
                    user_id=self.delivery_partner_id,
                    role=BusinessMembership.Role.DELIVERY_PARTNER,
                    is_active=True,
                ).exists()
                if not partner_exists:
                    errors["delivery_partner"] = (
                        "The delivery partner must have an active "
                        "Delivery Partner membership in this business."
                    )
            # The person recording the trip must also be an active member of this business.
            if self.recorded_by_id:
                recorder_exists = BusinessMembership.objects.filter(
                    business_id=self.business_id,
                    user_id=self.recorded_by_id,
                    is_active=True,
                ).exists()
                if not recorder_exists:
                    errors["recorded_by"] = (
                        "The person recording this trip must have "
                        "an active membership in this business."
                    )
            # Operational areas must belong to the same business.
            for field in ("origin_area", "destination_area"):
                area_id = getattr(self, f"{field}_id")
                if area_id and not OperationalArea.objects.filter(
                    pk=area_id,
                    business_id=self.business_id,
                ).exists():
                    errors[field] = (
                        "The operational area must belong "
                        "to the selected business."
                    )
        if errors:
            raise ValidationError(errors)
    class Meta:
        ordering = ["-started_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(completed_at__isnull=True)
                    | Q(completed_at__gte=models.F("started_at"))
                ),
                name="trip_time_order",
            ),
            models.CheckConstraint(
                condition=(
                    Q(distance_km__isnull=True)
                    | Q(distance_km__gt=0)
                ),
                name="trip_distance_positive",
            ),
            models.CheckConstraint(
                condition=Q(
                    origin_latitude__gte=-90,
                    origin_latitude__lte=90,
                ),
                name="trip_origin_lat_range",
            ),
            models.CheckConstraint(
                condition=Q(
                    origin_longitude__gte=-180,
                    origin_longitude__lte=180,
                ),
                name="trip_origin_lon_range",
            ),
            models.CheckConstraint(
                condition=Q(
                    destination_latitude__gte=-90,
                    destination_latitude__lte=90,
                ),
                name="trip_dest_lat_range",
            ),
            models.CheckConstraint(
                condition=Q(
                    destination_longitude__gte=-180,
                    destination_longitude__lte=180,
                ),
                name="trip_dest_lon_range",
            ),
        ]
        indexes = [
            models.Index(
                fields=["business", "started_at"],
                name="trip_business_started_idx",
            ),
            models.Index(
                fields=["delivery_partner", "started_at"],
                name="trip_partner_started_idx",
            ),
        ]
    def __str__(self):
        return (
            f"{self.origin_location} to "
            f"{self.destination_location}"
        )

class UserPortalPreference(models.Model):
    """
    Stores the user's preferred starting portal.
    This is separate from business membership roles.
    """
    class Portal(models.TextChoices):
        CITIZEN = "citizen", "Citizen"
        BUSINESS = "business", "Business"
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="portal_preference",
    )
    preferred_portal = models.CharField(
        max_length=10,
        choices=Portal.choices,
        default=Portal.CITIZEN,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    def __str__(self):
        return (
            f"{self.user.get_username()} - "
            f"{self.get_preferred_portal_display()}"
        )
