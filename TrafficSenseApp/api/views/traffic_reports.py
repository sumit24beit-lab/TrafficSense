import math

from django.db.models import Q
from django.utils import timezone

from rest_framework import generics
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status

from TrafficSenseApp.models import TrafficReport
from TrafficSenseApp.api.serializers import TrafficReportSerializer, TrafficReportCreateSerializer
from TrafficSenseApp.api.pagination import TrafficReportPagination

MAP_MAX_RESULTS = 500
VALID_REPORT_TYPES = {
    value for value, label in TrafficReport.ReportType.choices
}
VALID_SEVERITIES = {
    value for value, label in TrafficReport.Severity.choices
}

def get_filtered_active_reports(params):
    """
    Return active reports after applying the shared search and filters.
    Both the list API and map API use this function.
    """
    queryset = TrafficReport.objects.filter(
        expires_at__gt=timezone.now()
    )
    location = params.get("location", "").strip()[:200]
    report_type = params.get("type", "").strip()
    severity = params.get("severity", "").strip()
    if location:
        queryset = queryset.filter(location_name__icontains=location)
    if report_type in VALID_REPORT_TYPES:
        queryset = queryset.filter(report_type=report_type)
    if severity in VALID_SEVERITIES:
        queryset = queryset.filter(severity=severity)
    return queryset

class TrafficReportListView(generics.ListAPIView):
    serializer_class = TrafficReportSerializer
    pagination_class = TrafficReportPagination
    # Community reports are publicly readable.
    permission_classes = [AllowAny]
    # This endpoint does not need to authenticate its readers.
    authentication_classes = []
    def get_queryset(self):
        # Only return reports that have not expired.
        base_queryset = TrafficReport.objects.filter(
            expires_at__gt=timezone.now()
        )
        # Preserve the original application's total active count.
        self.total_active_count = base_queryset.count()
        return (
            get_filtered_active_reports(self.request.query_params)
            .only(
                "id",
                "location_name",
                "latitude",
                "longitude",
                "report_type",
                "severity",
                "description",
                "reported_at",
                "expires_at",
            )
            .order_by("-reported_at", "-id")
        )

class TrafficReportMapView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    def get(self, request):
        params = request.query_params
        # The map must provide all four visible boundaries.
        boundary_names = ("north", "south", "east", "west")
        try:
            bounds = {}
            for name in boundary_names:
                raw_value = params.get(name)
                if raw_value is None or not raw_value.strip():
                    raise ValueError(f"Missing map boundary: {name}")
                value = float(raw_value)
                if not math.isfinite(value):
                    raise ValueError(f"Invalid map boundary: {name}")
                bounds[name] = value
        except ValueError as error:
            return Response(
                {"detail": str(error)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        north = bounds["north"]
        south = bounds["south"]
        east = bounds["east"]
        west = bounds["west"]
        if not (-90 <= south < north <= 90):
            return Response(
                {"detail": "Latitude boundaries are invalid."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not (-180 <= west <= 180 and -180 <= east <= 180):
            return Response(
                {"detail": "Longitude boundaries are invalid."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if west == east:
            return Response(
                {"detail": "Longitude boundaries are invalid."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # Validate and cap the requested number of map markers.
        try:
            requested_limit = int(params.get("limit", MAP_MAX_RESULTS))
        except (TypeError, ValueError):
            return Response(
                {"detail": "The limit must be a positive integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if requested_limit < 1:
            return Response(
                {"detail": "The limit must be at least 1."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        result_limit = min(requested_limit, MAP_MAX_RESULTS)
        query_set = get_filtered_active_reports(params).filter(
            latitude__isnull=False,
            longitude__isnull=False,
            latitude__gte=south,
            latitude__lte=north,
        )
        # Support map areas that cross the international date line too.
        if west < east:
            query_set = query_set.filter(
                longitude__gte=west,
                longitude__lte=east,
            )
        else:
            query_set = query_set.filter(
                Q(longitude__gte=west)
                | Q(longitude__lte=east)
            )
        total_count = query_set.count()
        reports = (
            query_set
            .only(
                "id",
                "location_name",
                "latitude",
                "longitude",
                "report_type",
                "severity",
                "description",
                "reported_at",
                "expires_at",
            )
            .order_by("-reported_at", "-id")[:result_limit]
        )
        serialized_reports = TrafficReportSerializer(
            reports,
            many=True,
        ).data
        return Response({
            "count": total_count,
            "returned": len(serialized_reports),
            "limit": result_limit,
            "truncated": total_count > result_limit,
            "bounds": bounds,
            "results": serialized_reports,
        })

class TrafficReportCreateView(generics.CreateAPIView):
    """
    Allow authenticated users to submit traffic reports.
    """
    serializer_class = TrafficReportCreateSerializer
    permission_classes = [IsAuthenticated]
    def perform_create(self, serializer):
        serializer.save(reported_by=self.request.user)

class MyTrafficReportListView(generics.ListAPIView):
    """
    Retrieve the authenticated citizen's own report history.
    Includes expired reports but separately counts active reports.
    """
    serializer_class = TrafficReportSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = TrafficReportPagination
    def get_queryset(self):
        # Restrict the report history to the Logged-in citizen.
        user_reports = TrafficReport.objects.filter(reported_by=self.request.user)
        # Count only this citizen's reports that have not expired.
        self.total_active_count = user_reports.filter(expires_at__gt=timezone.now()).count()
        # Return all owned reports, including expired submissions.
        return (
            user_reports
            .only(
                "id",
                "location_name",
                "latitude",
                "longitude",
                "report_type",
                "severity",
                "description",
                "reported_at",
                "expires_at",
            )
            .order_by("-reported_at", "-id")
        )
# reported_by=self.request.user -
# This is the security-critical part. A citizen cannot retrieve another citizen's reports simply by changing a URL or query parameters.
