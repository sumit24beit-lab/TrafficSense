import math

from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status

from TrafficSenseApp.models import SavedPlace, TrafficReport
from TrafficSenseApp.api.serializers import TrafficReportSerializer

EARTH_RADIUS_KM = 6371.0088
ALLOWED_RADII_KM = {1, 2, 5, 10}
MAX_NEARBY_RESULTS = 200

def calculate_distance_km(lat1, lon1, lat2, lon2):
    """
    Calculate the geographical distance between two coordinates using the Haversine formula.
    """
    lat1 = math.radians(lat1)
    lon1 = math.radians(lon1)
    lat2 = math.radians(lat2)
    lon2 = math.radians(lon2)
    delta_lat = lat2 - lat1
    delta_lon = lon2 - lon1
    a = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat1)
        * math.cos(lat2)
        * math.sin(delta_lon / 2) ** 2
    )
    # Protect against floating-point rounding errors.
    a = min(1.0, max(0.0, a))
    central_angle = 2 * math.atan2(
        math.sqrt(a),
        math.sqrt(1 - a),
    )
    return EARTH_RADIUS_KM * central_angle

class SavedPlaceNearbyReportsView(APIView):
    """
    Retrieve active traffic reports near a citizen's saved place.
    """
    permission_classes = [IsAuthenticated]
    def get(self, request, pk):
        # Only retrieve a saved place owned by the logged-in citizen.
        saved_place = get_object_or_404(
            SavedPlace.objects.only(
                "id",
                "user_id",
                "name",
                "category",
                "location_name",
                "latitude",
                "longitude",
            ),
            pk=pk,
            user=request.user,
        )
        # Read and validate the requested radius
        raw_radius = request.query_params.get("radius_km", "2")
        try:
            radius_km = int(raw_radius)
        except (TypeError, ValueError):
            return Response(
                {"detail": "Radius must be an integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if radius_km not in ALLOWED_RADII_KM:
            return Response(
                {
                    "detail": (
                        "Radius must be one of: 1, 2, 5 or 10 km."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        center_lat = float(saved_place.latitude)
        center_lon = float(saved_place.longitude)
        # Step 1: Calculate a bounding box.
        # This reduces the number of reports requiring distance calculation.
        latitude_delta = radius_km / 111.32
        min_lat = max(-90, center_lat - latitude_delta)
        max_lat = min(90, center_lat + latitude_delta)
        reports = TrafficReport.objects.filter(
            expires_at__gt=timezone.now(),
            latitude__isnull=False,
            longitude__isnull=False,
            latitude__gte=min_lat,
            latitude__lte=max_lat,
        ).only(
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
        # Calculate the longitude range, accounting for latitude.
        cos_lat = abs(math.cos(math.radians(center_lat)))
        if cos_lat > 1e-6:
            longitude_delta = radius_km / (111.32 * cos_lat)
            if longitude_delta < 180:
                west = center_lon - longitude_delta
                east = center_lon + longitude_delta
                # Handle longitude ranges crossing the international date line.
                if west < -180:
                    reports = reports.filter(
                        Q(longitude__gte=west + 360)
                        | Q(longitude__lte=east)
                    )
                elif east > 180:
                    reports = reports.filter(
                        Q(longitude__gte=west)
                        | Q(longitude__lte=east - 360)
                    )
                else:
                    reports = reports.filter(
                        longitude__gte=west,
                        longitude__lte=east,
                    )
        # Step 2: Calculate exact distance for each candidate report.
        nearby_reports = []
        for report in reports:
            distance = calculate_distance_km(
                center_lat,
                center_lon,
                float(report.latitude),
                float(report.longitude),
            )
            # Keep only reports inside the requested radius.
            if distance <= radius_km:
                nearby_reports.append((distance, report))
        # Display the nearest incidents first.
        nearby_reports.sort(key=lambda item: item[0])
        total_count = len(nearby_reports)
        # Step 3: Convert the reports into frontend-friendly JSON.
        results = []
        for distance, report in nearby_reports[:MAX_NEARBY_RESULTS]:
            report_data = dict(TrafficReportSerializer(report).data)
            report_data["distance_km"] = round(distance, 2)
            results.append(report_data)
        return Response({
            "saved_place": {
                "id": saved_place.id,
                "name": saved_place.name,
                "category": saved_place.category,
                "location_name": saved_place.location_name,
                "latitude": str(saved_place.latitude),
                "longitude": str(saved_place.longitude),
            },
            "radius_km": radius_km,
            "count": total_count,
            "returned": len(results),
            "limit": MAX_NEARBY_RESULTS,
            "truncated": total_count > MAX_NEARBY_RESULTS,
            "results": results,
        })