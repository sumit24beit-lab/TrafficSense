from decimal import Decimal
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from TrafficSenseApp.models import (
    BusinessMembership,
    DeliveryTrip,
    OperationalArea,
)
from django.utils import timezone

class DeliveryTripSerializer(serializers.ModelSerializer):
    """
    Read-only representation of a completed delivery trip.
    """
    business_name = serializers.CharField(
        source="business.name",
        read_only=True,
    )
    delivery_partner_username = serializers.CharField(
        source="delivery_partner.username",
        read_only=True,
    )
    recorded_by_username = serializers.CharField(
        source="recorded_by.username",
        read_only=True,
    )
    origin_area = serializers.PrimaryKeyRelatedField(
        read_only=True,
        allow_null=True,
    )
    origin_area_name = serializers.CharField(
        source="origin_area.name",
        read_only=True,
        allow_null=True,
    )
    destination_area = serializers.PrimaryKeyRelatedField(
        read_only=True,
        allow_null=True,
    )
    destination_area_name = serializers.CharField(
        source="destination_area.name",
        read_only=True,
        allow_null=True,
    )
    class Meta:
        model = DeliveryTrip
        fields = [
            "id",
            "business_name",
            "delivery_partner_username",
            "recorded_by_username",
            "origin_area",
            "origin_area_name",
            "destination_area",
            "destination_area_name",
            "origin_location",
            "origin_latitude",
            "origin_longitude",
            "destination_location",
            "destination_latitude",
            "destination_longitude",
            "started_at",
            "completed_at",
            "distance_km",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

class DeliveryTripCreateSerializer(serializers.ModelSerializer):
    """
    Validate information submitted when recording a completed trip.
    """
    delivery_partner_username = serializers.CharField(
        max_length=150,
        trim_whitespace=True,
        write_only=True,
    )
    completed_at = serializers.DateTimeField(
        required=False,
        allow_null=True,
    )
    origin_area = serializers.PrimaryKeyRelatedField(
        queryset=OperationalArea.objects.none(),
        required=False,
        allow_null=True,
    )
    destination_area = serializers.PrimaryKeyRelatedField(
        queryset=OperationalArea.objects.none(),
        required=False,
        allow_null=True,
    )
    origin_location = serializers.CharField(
        max_length=255,
        trim_whitespace=True,
    )
    destination_location = serializers.CharField(
        max_length=255,
        trim_whitespace=True,
    )
    origin_latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=Decimal("-90"),
        max_value=Decimal("90"),
    )
    origin_longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=Decimal("-180"),
        max_value=Decimal("180"),
    )
    destination_latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=Decimal("-90"),
        max_value=Decimal("90"),
    )
    destination_longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=Decimal("-180"),
        max_value=Decimal("180"),
    )
    distance_km = serializers.DecimalField(
        max_digits=7,
        decimal_places=2,
        min_value=Decimal("0.01"),
        max_value=Decimal("99999.99"),
        required=False,
        allow_null=True,
    )
    notes = serializers.CharField(
        required=False,
        allow_blank=True,
    )
    class Meta:
        model = DeliveryTrip
        fields = [
            "delivery_partner_username",
            "origin_area",
            "destination_area",
            "origin_location",
            "origin_latitude",
            "origin_longitude",
            "destination_location",
            "destination_latitude",
            "destination_longitude",
            "started_at",
            "completed_at",
            "distance_km",
            "notes",
        ]
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        business = self.context.get("business")
        # Only allow active operational areas belonging to the current business.
        if business is not None:
            area_queryset = OperationalArea.objects.filter(
                business=business,
                is_active=True,
            )
        else:
            area_queryset = OperationalArea.objects.none()
        self.fields["origin_area"].queryset = area_queryset
        self.fields["destination_area"].queryset = area_queryset
    def validate_delivery_partner_username(self, value):
        """
        Resolve the username and verify active Delivery Partner membership in the current business.
        """
        User = get_user_model()
        business = self.context.get("business")
        if business is None:
            raise serializers.ValidationError("Business context is required.")
        try:
            delivery_partner = User.objects.get(
                username=value,
                is_active=True,
            )
        except User.DoesNotExist:
            raise serializers.ValidationError("No active user was found with this username.")
        membership_exists = BusinessMembership.objects.filter(
            business=business,
            user=delivery_partner,
            role=BusinessMembership.Role.DELIVERY_PARTNER,
            is_active=True,
        ).exists()
        if not membership_exists:
            raise serializers.ValidationError("This user is not an active Delivery Partner in this business.")
        return delivery_partner
    def validate(self, attrs):
        """
        Validate relationships and journey timing.
        A trip may be created as:
        - In progress: completed_at is None
        - Completed: completed_at contains a valid timestamp.
        """
        delivery_partner = attrs.pop("delivery_partner_username")
        attrs["delivery_partner"] = delivery_partner
        now = timezone.now()
        started_at = attrs["started_at"]
        if started_at > now:
            raise serializers.ValidationError({
                "started_at": "Trip starting time cannot be in the future."
            })
        completed_at = attrs.get("completed_at")
        if completed_at is not None:
            if completed_at <= started_at:
                raise serializers.ValidationError({
                    "completed_at": (
                        "Completion time must be later than the starting time."
                    )
                })
            if completed_at > now:
                raise serializers.ValidationError({
                    "completed_at": (
                        "Trip completion time cannot be in the future."
                    )
                })
        return attrs
    def create(self, validated_data):
        """
        Run Django model validation before saving.
        Model.save() does not automatically call full_clean().
        """
        trip = DeliveryTrip(**validated_data)
        try:
            trip.full_clean()
        except DjangoValidationError as exc:
            if hasattr(exc, "message_dict"):
                errors = exc.message_dict
            else:
                errors = exc.messages
            raise serializers.ValidationError(errors)
        trip.save()
        return trip

class DeliveryTripCompleteSerializer(serializers.Serializer):
    """
    Validate optional information submitted when completing a delivery.
    """
    distance_km = serializers.DecimalField(
        max_digits=7,
        decimal_places=2,
        min_value=Decimal("0.01"),
        max_value=Decimal("99999.99"),
        required=False,
        allow_null=True,
    )
    notes = serializers.CharField(
        required=False,
        allow_blank=True,
    )
# Why a separate serializer?
# The creation serializer collects journey information. The completion serializer collects only the information needed to finish an existing journey.
# The backend will assign completed_at using the current server timestamp.
# This separation also prevents clients from changing the original trip's partner, business, starting location, or starting timestamp during completion.