from django.db import transaction
from django.db.models import (
    Avg,
    Count,
    DurationField,
    ExpressionWrapper,
    F,
    Q,
    Sum,
)
from django.utils import timezone
from django.db.models.functions import TruncDate
from django.shortcuts import get_object_or_404
from django.utils.dateparse import parse_date
from rest_framework import generics, status
from rest_framework.exceptions import (
    APIException,
    PermissionDenied,
    ValidationError,
)
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from TrafficSenseApp.models import (
    Business,
    BusinessMembership,
    DeliveryTrip,
)
from TrafficSenseApp.api.delivery_trip_serializers import (
    DeliveryTripSerializer,
    DeliveryTripCreateSerializer,
    DeliveryTripCompleteSerializer,
)

# ============================================================
# CONSTANTS
# ============================================================
# All four business roles can access delivery-trip information.
DELIVERY_TRIP_ACCESS_ROLES = {
    BusinessMembership.Role.OWNER,
    BusinessMembership.Role.MANAGER,
    BusinessMembership.Role.DISPATCHER,
    BusinessMembership.Role.DELIVERY_PARTNER,
}

class DeliveryTripAlreadyCompleted(APIException):
    """
    Raised when someone attempts to complete an already completed trip.
    """
    status_code = status.HTTP_409_CONFLICT
    default_detail = "This delivery trip has already been completed."
    default_code = "delivery_trip_already_completed"

# ============================================================
# DELIVERY TRIP QUERYSET HELPERS
# ============================================================
def get_accessible_delivery_trip_queryset(
    request,
    business,
    actor_membership,
):
    """
    Return only delivery trips accessible to the requesting user.
    Owner, Manager and Dispatcher:
        Can access all trips belonging to the business.
    Delivery Partner:
        Can access only their own trips.
    """
    trips = (
        DeliveryTrip.objects
        .filter(business=business)
        .select_related(
            "business",
            "delivery_partner",
            "recorded_by",
            "origin_area",
            "destination_area",
        )
    )
    if actor_membership.role == BusinessMembership.Role.DELIVERY_PARTNER:
        trips = trips.filter(
            delivery_partner=request.user,
        )
    return trips.order_by("-started_at", "-id")
def apply_delivery_trip_filters(queryset, query_params):
    """
    Apply delivery-partner and trip-start-date filters.
    Supported filters:
        delivery_partner_username
        date_from
        date_to
    """
    # Filter by delivery partner username.
    username = query_params.get("delivery_partner_username")
    if username is not None:
        username = username.strip()
        if not username:
            raise ValidationError({
                "delivery_partner_username": (
                    "Provide a valid delivery partner username."
                )
            })
        queryset = queryset.filter(
            delivery_partner__username=username,
        )
    # Retrieve date filters.
    raw_date_from = query_params.get("date_from")
    raw_date_to = query_params.get("date_to")
    date_from = None
    date_to = None
    # Validate starting date.
    if raw_date_from is not None:
        try:
            date_from = parse_date(raw_date_from)
        except ValueError:
            date_from = None
        if date_from is None:
            raise ValidationError({
                "date_from": "Use the YYYY-MM-DD date format."
            })
    # Validate ending date.
    if raw_date_to is not None:
        try:
            date_to = parse_date(raw_date_to)
        except ValueError:
            date_to = None
        if date_to is None:
            raise ValidationError({
                "date_to": "Use the YYYY-MM-DD date format."
            })
    # Validate date range.
    if date_from and date_to and date_from > date_to:
        raise ValidationError({
            "date_range": "date_from cannot be later than date_to."
        })
    # Apply date filters using trip start date.
    if date_from:
        queryset = queryset.filter(
            started_at__date__gte=date_from,
        )
    if date_to:
        queryset = queryset.filter(
            started_at__date__lte=date_to,
        )
    return queryset

# ============================================================
# ANALYTICS FORMATTING HELPERS
# ============================================================
def round_analytics_value(value):
    """
    Convert a numeric analytics value into a rounded float.
    Returns None when no recorded value is available.
    """
    if value is None:
        return None
    return round(float(value), 2)
def duration_to_seconds(value):
    """
    Convert an average duration into seconds.
    Returns None when no completed-trip duration is available.
    """
    if value is None:
        return None
    return round(value.total_seconds())

# ============================================================
# BUSINESS CONTEXT AND ACCESS CONTROL
# ============================================================
class DeliveryTripBusinessContextMixin:
    """
    Retrieve the business and the requesting user's active membership.
    """
    def get_business_context(self):
        membership = get_object_or_404(
            BusinessMembership.objects.select_related("business"),
            business_id=self.kwargs["business_id"],
            user=self.request.user,
            is_active=True,
        )
        if membership.role not in DELIVERY_TRIP_ACCESS_ROLES:
            raise PermissionDenied(
                "You do not have permission to access delivery trips."
            )
        return membership.business, membership

# ============================================================
# DELIVERY TRIP LIST AND CREATE API
# ============================================================
class DeliveryTripListCreateView(
    DeliveryTripBusinessContextMixin,
    generics.GenericAPIView,
):
    """
    List business delivery trips and record completed trips.
    """
    permission_classes = [IsAuthenticated]
    serializer_class = DeliveryTripSerializer
    def get_queryset(self, business, actor_membership):
        return get_accessible_delivery_trip_queryset(
            self.request,
            business,
            actor_membership,
        )
    def apply_filters(self, queryset):
        return apply_delivery_trip_filters(
            queryset,
            self.request.query_params,
        )
    def get(self, request, *args, **kwargs):
        """
        List accessible delivery trips.

        Supports:
            delivery_partner_username
            date_from
            date_to
        """
        business, actor_membership = self.get_business_context()
        queryset = self.get_queryset(
            business,
            actor_membership,
        )
        queryset = self.apply_filters(queryset)
        # Use configured DRF pagination when available.
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = DeliveryTripSerializer(
                page,
                many=True,
                context=self.get_serializer_context(),
            )
            return self.get_paginated_response(serializer.data)
        serializer = DeliveryTripSerializer(
            queryset,
            many=True,
            context=self.get_serializer_context(),
        )
        return Response(serializer.data)
    def post(self, request, *args, **kwargs):
        """
        Record a completed delivery trip.
        """
        with transaction.atomic():
            # Lock the parent business row before creating a trip.
            business = get_object_or_404(
                Business.objects.select_for_update(),
                pk=self.kwargs["business_id"],
            )
            # Retrieve and lock the requesting user's active membership.
            actor_membership = get_object_or_404(
                BusinessMembership.objects.select_for_update(),
                business=business,
                user=request.user,
                is_active=True,
            )
            if actor_membership.role not in DELIVERY_TRIP_ACCESS_ROLES:
                raise PermissionDenied(
                    "You do not have permission to record delivery trips."
                )
            serializer = DeliveryTripCreateSerializer(
                data=request.data,
                context={
                    "business": business,
                    "request": request,
                },
            )
            serializer.is_valid(raise_exception=True)
            completed_at = serializer.validated_data.get("completed_at")
            # Delivery Partners can create in-progress trips, but cannot directly create already-completed trips.
            if (
                actor_membership.role
                == BusinessMembership.Role.DELIVERY_PARTNER
                and completed_at is not None
            ):
                raise PermissionDenied("Delivery Partners cannot create already-completed trips.")
            delivery_partner = serializer.validated_data["delivery_partner"]
            # Delivery Partners can only record their own trips.
            if (
                actor_membership.role
                == BusinessMembership.Role.DELIVERY_PARTNER
                and delivery_partner.pk != request.user.pk
            ):
                raise PermissionDenied(
                    "Delivery Partners can only record their own trips."
                )
            # Business and recorder are assigned by the backend.
            # The serializer also executes model full_clean() before saving.
            trip = serializer.save(
                business=business,
                recorded_by=request.user,
            )
        response_serializer = DeliveryTripSerializer(
            trip,
            context=self.get_serializer_context(),
        )
        return Response(
            response_serializer.data,
            status=status.HTTP_201_CREATED,
        )

# ============================================================
# DELIVERY TRIP DETAIL API
# ============================================================
class DeliveryTripDetailView(
    DeliveryTripBusinessContextMixin,
    generics.GenericAPIView,
):
    """
    Retrieve one delivery trip.
    """
    permission_classes = [IsAuthenticated]
    serializer_class = DeliveryTripSerializer
    def get(self, request, *args, **kwargs):
        business, actor_membership = self.get_business_context()
        trips = (
            DeliveryTrip.objects
            .filter(business=business)
            .select_related(
                "business",
                "delivery_partner",
                "recorded_by",
                "origin_area",
                "destination_area",
            )
        )
        # A Delivery Partner cannot retrieve another partner's trip.
        if actor_membership.role == BusinessMembership.Role.DELIVERY_PARTNER:
            trips = trips.filter(
                delivery_partner=request.user,
            )
        trip = get_object_or_404(
            trips,
            pk=self.kwargs["trip_id"],
        )
        serializer = DeliveryTripSerializer(
            trip,
            context=self.get_serializer_context(),
        )
        return Response(serializer.data)

# ============================================================
# DELIVERY TRIP COMPLETION API
# ============================================================
class DeliveryTripCompleteView(
    DeliveryTripBusinessContextMixin,
    generics.GenericAPIView,
):
    """
    Complete an existing in-progress delivery trip.
    Owner, Manager and Dispatcher:
        Can complete any trip belonging to the business.
    Delivery Partner:
        Can complete only their own trips.
    Completion timestamp:
        Assigned automatically by the backend.
    """
    permission_classes = [IsAuthenticated]
    serializer_class = DeliveryTripCompleteSerializer
    def post(self, request, *args, **kwargs):
        with transaction.atomic():
            # ------------------------------------------------
            # STEP 1: Lock the business.
            # ------------------------------------------------
            business = get_object_or_404(
                Business.objects.select_for_update(),
                pk=self.kwargs["business_id"],
            )
            # ------------------------------------------------
            # STEP 2: Lock and verify actor membership.
            # ------------------------------------------------
            actor_membership = get_object_or_404(
                BusinessMembership.objects.select_for_update(),
                business=business,
                user=request.user,
                is_active=True,
            )
            if actor_membership.role not in DELIVERY_TRIP_ACCESS_ROLES:
                raise PermissionDenied(
                    "You do not have permission to complete delivery trips."
                )
            # ------------------------------------------------
            # STEP 3: Lock the requested delivery trip.
            # ------------------------------------------------
            trips = (
                DeliveryTrip.objects
                .select_for_update()
                .filter(business=business)
            )
            # Delivery Partners can only complete their own trips.
            if (
                actor_membership.role
                == BusinessMembership.Role.DELIVERY_PARTNER
            ):
                trips = trips.filter(
                    delivery_partner=request.user,
                )
            trip = get_object_or_404(
                trips,
                pk=self.kwargs["trip_id"],
            )
            # ------------------------------------------------
            # STEP 4: Reject duplicate completion.
            # ------------------------------------------------
            if trip.completed_at is not None:
                raise DeliveryTripAlreadyCompleted()
            # ------------------------------------------------
            # STEP 5: Validate optional completion details.
            # ------------------------------------------------
            serializer = DeliveryTripCompleteSerializer(
                data=request.data,
            )
            serializer.is_valid(raise_exception=True)
            validated_data = serializer.validated_data
            # ------------------------------------------------
            # STEP 6: Assign the server-side completion time.
            # ------------------------------------------------
            completion_time = timezone.now()
            if completion_time <= trip.started_at:
                raise ValidationError({
                    "completed_at": (
                        "Completion time cannot be earlier than "
                        "the trip starting time."
                    )
                })
            trip.completed_at = completion_time
            update_fields = [
                "completed_at",
                "updated_at",
            ]
            # Update distance only when supplied.
            if "distance_km" in validated_data:
                trip.distance_km = validated_data["distance_km"]
                update_fields.append("distance_km")
            # Update notes only when supplied.
            if "notes" in validated_data:
                trip.notes = validated_data["notes"]
                update_fields.append("notes")
            # ------------------------------------------------
            # STEP 7: Save the completed trip.
            # ------------------------------------------------
            trip.save(update_fields=update_fields)
        # ----------------------------------------------------
        # STEP 8: Return the updated trip.
        # ----------------------------------------------------
        response_serializer = DeliveryTripSerializer(
            trip,
            context=self.get_serializer_context(),
        )
        return Response(
            response_serializer.data,
            status=status.HTTP_200_OK,
        )

# ============================================================
# DELIVERY TRIP ANALYTICS API
# ============================================================
class DeliveryTripAnalyticsView(
    DeliveryTripBusinessContextMixin,
    generics.GenericAPIView,
):
    """
    Return delivery-trip analytics for a business.
    Owner, Manager and Dispatcher:
        Can view business-wide analytics.
    Delivery Partner:
        Can view analytics for their own trips only.
    Supports:
        delivery_partner_username
        date_from
        date_to
    """
    permission_classes = [IsAuthenticated]
    def get(self, request, *args, **kwargs):
        # ----------------------------------------------------
        # STEP 1: Validate business membership and role.
        # ----------------------------------------------------
        business, actor_membership = self.get_business_context()
        # ----------------------------------------------------
        # STEP 2: Apply business and role-based restrictions.
        # ----------------------------------------------------
        queryset = get_accessible_delivery_trip_queryset(
            request,
            business,
            actor_membership,
        )
        # ----------------------------------------------------
        # STEP 3: Apply optional query filters.
        # ----------------------------------------------------
        queryset = apply_delivery_trip_filters(
            queryset,
            request.query_params,
        )
        # ----------------------------------------------------
        # STEP 4: Prepare duration calculation.
        # ----------------------------------------------------
        duration_expression = ExpressionWrapper(
            F("completed_at") - F("started_at"),
            output_field=DurationField(),
        )
        # ----------------------------------------------------
        # STEP 5: Calculate overall summary metrics.
        # ----------------------------------------------------
        summary = queryset.aggregate(
            total_trips=Count("id"),
            completed_trips=Count(
                "id",
                filter=Q(completed_at__isnull=False),
            ),
            in_progress_trips=Count(
                "id",
                filter=Q(completed_at__isnull=True),
            ),
            total_recorded_distance_km=Sum("distance_km"),
            average_recorded_distance_km=Avg("distance_km"),
            average_duration=Avg(
                duration_expression,
                filter=Q(completed_at__isnull=False),
            ),
        )
        total_trips = summary["total_trips"] or 0
        completed_trips = summary["completed_trips"] or 0
        completion_rate = (
            round(
                (completed_trips / total_trips) * 100,
                2,
            )
            if total_trips
            else 0.0
        )
        # ----------------------------------------------------
        # STEP 6: Calculate daily trip trends.
        # ----------------------------------------------------
        daily_trends = (
            queryset
            .annotate(
                trip_date=TruncDate("started_at"),
            )
            .values("trip_date")
            .annotate(
                total_trips=Count("id"),
                completed_trips=Count(
                    "id",
                    filter=Q(completed_at__isnull=False),
                ),
                in_progress_trips=Count(
                    "id",
                    filter=Q(completed_at__isnull=True),
                ),
            )
            .order_by("trip_date")
        )
        # ----------------------------------------------------
        # STEP 7: Calculate delivery-partner performance.
        # ----------------------------------------------------
        partner_performance = (
            queryset
            .values(
                "delivery_partner_id",
                "delivery_partner__username",
            )
            .annotate(
                total_trips=Count("id"),
                completed_trips=Count(
                    "id",
                    filter=Q(completed_at__isnull=False),
                ),
                in_progress_trips=Count(
                    "id",
                    filter=Q(completed_at__isnull=True),
                ),
                total_recorded_distance_km=Sum("distance_km"),
                average_recorded_distance_km=Avg("distance_km"),
                average_duration=Avg(
                    duration_expression,
                    filter=Q(completed_at__isnull=False),
                ),
            )
            .order_by("delivery_partner__username")
        )
        # ----------------------------------------------------
        # STEP 8: Prepare API response.
        # ----------------------------------------------------
        return Response({
            "business_id": business.pk,
            "summary": {
                "total_trips": total_trips,
                "completed_trips": completed_trips,
                "in_progress_trips": (
                    summary["in_progress_trips"] or 0
                ),
                "completion_rate": completion_rate,
                "total_recorded_distance_km": round_analytics_value(
                    summary["total_recorded_distance_km"]
                ),
                "average_recorded_distance_km": round_analytics_value(
                    summary["average_recorded_distance_km"]
                ),
                "average_duration_seconds": duration_to_seconds(
                    summary["average_duration"]
                ),
            },

            "daily_trends": [
                {
                    "date": row["trip_date"].isoformat(),
                    "total_trips": row["total_trips"],
                    "completed_trips": row["completed_trips"],
                    "in_progress_trips": row["in_progress_trips"],
                }
                for row in daily_trends
            ],
            "partner_performance": [
                {
                    "delivery_partner_id": row["delivery_partner_id"],
                    "delivery_partner_username": (
                        row["delivery_partner__username"]
                    ),
                    "total_trips": row["total_trips"],
                    "completed_trips": row["completed_trips"],
                    "in_progress_trips": row["in_progress_trips"],
                    "completion_rate": (
                        round(
                            (
                                row["completed_trips"]
                                / row["total_trips"]
                            ) * 100,
                            2,
                        )
                        if row["total_trips"]
                        else 0.0
                    ),
                    "total_recorded_distance_km": round_analytics_value(
                        row["total_recorded_distance_km"]
                    ),
                    "average_recorded_distance_km": round_analytics_value(
                        row["average_recorded_distance_km"]
                    ),
                    "average_duration_seconds": duration_to_seconds(
                        row["average_duration"]
                    ),
                }
                for row in partner_performance
            ],
        })
