from rest_framework import serializers
from django.contrib.auth import get_user_model
from TrafficSenseApp.models import (
    Business,
    BusinessMembership,
    OperationalArea,
)
from decimal import Decimal

class BusinessSerializer(serializers.ModelSerializer):
    """
    Serialize business workspace information.
    """
    name = serializers.CharField(
        max_length=150,
        trim_whitespace=True,
    )
    business_type_label = serializers.CharField(
        source="get_business_type_display",
        read_only=True,
    )
    membership_role = serializers.SerializerMethodField()
    membership_id = serializers.SerializerMethodField()
    class Meta:
        model = Business
        fields = [
            "id",
            "name",
            "business_type",
            "business_type_label",
            "description",
            "is_active",
            "membership_role",
            "membership_id",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "is_active",
            "membership_role",
            "membership_id",
            "created_at",
            "updated_at",
        ]
    def get_membership_role(self, obj):
        """
        Return the current user's role in this business.
        """
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None
        # Use prefetched memberships when available.
        memberships = getattr(
            obj,
            "current_user_memberships",
            None,
        )
        if memberships is not None:
            return memberships[0].role if memberships else None
        # Fallback for newly created business instances.
        membership = obj.memberships.filter(
            user=request.user,
            is_active=True,
        ).only("role").first()
        return membership.role if membership else None
    def get_membership_id(self, obj):
        """
        Return the current user's active membership ID in this business.
        """
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None
        # Use prefected memberships when available.
        memberships = getattr(
            obj,
            "current_user_memberships",
            None,
        )
        if memberships is not None:
            return memberships[0].id if memberships else None
        # Fallback for business detail or newly created instances.
        membership = obj.memberships.filter(
            user=request.user,
            is_active=True,
        ).only("id").first()
        return membership.id if membership else None

# Converts the membership record into readable information without exposing unnecessary internal user information.
class BusinessMembershipSerializer(serializers.ModelSerializer):
    """
    Read-only representation of a business team member.
    """
    username = serializers.CharField(
        source="user.username",
        read_only=True,
    )
    email = serializers.EmailField(
        source="user.email",
        read_only=True,
    )
    role_label = serializers.CharField(
        source="get_role_display",
        read_only=True,
    )
    reports_to_id = serializers.IntegerField(read_only=True)
    reports_to_username = serializers.CharField(
        source="reports_to.user.username",
        read_only=True,
        allow_null=True,
    )
    class Meta:
        model = BusinessMembership
        fields = [
            "id",
            "username",
            "email",
            "role",
            "role_label",
            "reports_to_id",
            "reports_to_username",
            "is_active",
            "joined_at",
            "updated_at",
        ]
        read_only_fields = fields

# Validates that the supplied username belongs to an existing, active Django account.
# It also validates the requested business role against the four permitted roles.
class BusinessMembershipCreateSerializer(serializers.Serializer):
    """
    Validate an existing TrafficSense user before adding
    them to a business.
    """
    username = serializers.CharField(
        max_length=150,
        trim_whitespace=True,
    )
    role = serializers.ChoiceField(
        choices=BusinessMembership.Role.choices,
    )
    reports_to_id = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
    )
    def validate(self, attrs):
        User = get_user_model()
        try:
            user = User.objects.get(
                username=attrs["username"],
                is_active=True,
            )
        except User.DoesNotExist:
            raise serializers.ValidationError({
                "username": (
                    "No active TrafficSense account was found "
                    "with this username."
                )
            })
        attrs["user"] = user
        return attrs

class BusinessMembershipUpdateSerializer(serializers.Serializer):
    """
    Validate permitted membership updates.
    """
    role = serializers.ChoiceField(
        choices=BusinessMembership.Role.choices,
        required=False,
    )
    is_active = serializers.BooleanField(
        required=False,
    )
    reports_to_id = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
    )
    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError("Provide at least one field to update: role, is_active or reports_to_id.")
        return attrs

class OperationalAreaSerializer(serializers.ModelSerializer):
    """
    Read-only representation of a business operational area.
    """
    business_name = serializers.CharField(
        source="business.name",
        read_only=True,
    )
    created_by_username = serializers.CharField(
        source="created_by.username",
        read_only=True,
        allow_null=True,
    )
    class Meta:
        model = OperationalArea
        fields = [
            "id",
            "business_name",
            "name",
            "location_name",
            "latitude",
            "longitude",
            "radius_km",
            "is_active",
            "created_by_username",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

class OperationalAreaCreateSerializer(serializers.ModelSerializer):
    """
    Validate new operational area information.
    """
    name = serializers.CharField(
        max_length=100,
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
    radius_km = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal("0.10"),
        max_value=Decimal("100.00"),
        required=False,
        default=Decimal("2.00"),
    )
    class Meta:
        model = OperationalArea
        fields = [
            "name",
            "location_name",
            "latitude",
            "longitude",
            "radius_km",
        ]

class OperationalAreaUpdateSerializer(serializers.ModelSerializer):
    """
    Validate updates to an existing operational area.
    """
    name = serializers.CharField(
        max_length=100,
        trim_whitespace=True,
        required=False,
    )
    location_name = serializers.CharField(
        max_length=255,
        trim_whitespace=True,
        required=False,
    )
    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-90,
        max_value=90,
        required=False,
    )
    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-180,
        max_value=180,
        required=False,
    )
    radius_km = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal("0.10"),
        max_value=Decimal("100.00"),
        required=False,
    )
    is_active = serializers.BooleanField(
        required=False,
    )
    class Meta:
        model = OperationalArea
        fields = [
            "name",
            "location_name",
            "latitude",
            "longitude",
            "radius_km",
            "is_active",
        ]
    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError("Provide at least one field to update.")
        return attrs
# Understand the design
# 1. Creating an area -
# The frontend supplies the name, address, coordinates and optional readius.
# The backend automatically assigns the business and creator. The client cannot create an area under another business by manipulating the request body.
# 2. Updating an area -
# The frontend can update its geographical details or change is_active.
# Ex: { "is_active": false }
# This activates the area without deleting historical delivery-trip relationships.
# 3. Geographical validation
# The serializers enforce valid coordinate ranges and radius values before data reaches the database. PostgreSQL also has its own coordinate and radius constraints.