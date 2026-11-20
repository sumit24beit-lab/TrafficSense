from datetime import timedelta

from django.core.validators import MinValueValidator, MaxValueValidator
from django.db import models
from django.db.models import Q
from django.utils import timezone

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

# from TrafficSenseApp.models import TrafficReport
# from django.utils import timezone

# report = TrafficReport.objects.order_by("-reported_at").first()

# if report:
#     print("Location:", report.location_name)
#     print("Latitude:", report.latitude)
#     print("Longitude:", report.longitude)
#     print("Type:", report.get_report_type_display())
#     print("Severity:", report.get_severity_display())
#     print("Description:", report.description)
#     print("Reported:", timezone.localtime(report.reported_at))
#     print("Expires:", timezone.localtime(report.expires_at))
#     print("Active:", report.is_active)
# else:
#     print("No traffic reports found.")