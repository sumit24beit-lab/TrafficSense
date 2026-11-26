# What does the serializer do?
# Think of the database record as an internal Python object. The serializer converts that object into JSON that Next.js can understand.
# For example, instead of forcing Next.js to interpret "heavy_traffic", we also supply "Heavy Traffic" as its display label.
from rest_framework import serializers
from TrafficSenseApp.models import  SavedPlace, TrafficReport

class TrafficReportSerializer(serializers.ModelSerializer):
    report_type_label = serializers.CharField(
        source="get_report_type_display",
        read_only=True,
    )
    severity_label = serializers.CharField(
        source="get_severity_display",
        read_only=True,
    )
    is_active = serializers.BooleanField(
        read_only=True,
    )
    class Meta:
        model = TrafficReport
        fields = [
            "id",
            "location_name",
            "latitude",
            "longitude",
            "report_type",
            "report_type_label",
            "severity",
            "severity_label",
            "description",
            "reported_at",
            "expires_at",
            "is_active",
        ]
        read_only_fields = fields

class TrafficReportCreateSerializer(serializers.ModelSerializer):
    # Newly submitted reports must include a real map location.
    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-90,
        max_value=90,
        required=True,
    )
    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-180,
        max_value=180,
        required=True,
    )
    report_type_label = serializers.CharField(
        source="get_report_type_display",
        read_only=True,
    )
    severity_label = serializers.CharField(
        source="get_severity_display",
        read_only=True,
    )
    is_active = serializers.BooleanField(read_only=True)
    class Meta:
        model = TrafficReport
        fields = [
            "id",
            "location_name",
            "latitude",
            "longitude",
            "report_type",
            "report_type_label",
            "severity",
            "severity_label",
            "description",
            "reported_at",
            "expires_at",
            "is_active",
        ]
        read_only_fields = [
            "id",
            "report_type_label",
            "severity_label",
            "reported_at",
            "expires_at",
            "is_active",
        ]

class SavedPlaceSerializer(serializers.ModelSerializer):
    """
    Validate and serialize a citizen's saved locations.
    """
    name = serializers.CharField(
        max_length=80,
        trim_whitespace=True,
    )
    location_name = serializers.CharField(
        max_length=255,
        trim_whitespace=True,
    )
    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-90,
        max_value=90,
    )
    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-180,
        max_value=180,
    )
    provider_place_id = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
    )
    class Meta:
        model = SavedPlace
        fields = [
            "id",
            "name",
            "category",
            "location_name",
            "latitude",
            "longitude",
            "provider_place_id",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "created_at",
            "updated_at",
        ]