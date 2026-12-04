import math
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from TrafficSenseApp.models import (
    BusinessMembership,
    OperationalArea,
    TrafficReport,
)
from TrafficSenseApp.api.serializers import TrafficReportSerializer
from TrafficSenseApp.api.views.business import TEAM_VIEW_ROLES
from TrafficSenseApp.api.views.nearby_reports import calculate_distance_km

class BusinessTrafficDisruptionsView(APIView):
    """
    Retrieve active traffic disruptions affecting a business's active operational areas.
    """
    permission_classes = [IsAuthenticated]
    def get_business_context(self):
        """
        Retrieve the business and the requesting user's active membership.
        """
        membership =get_object_or_404(
            BusinessMembership.objects.select_related("business"),
            business_id=self.kwargs["business_id"],
            user=self.request.user,
            is_active=True,
        )
        return membership.business, membership
    def get(self, request, *args, **kwargs):
        """
        Return unique active traffic reports affecting one or more operational areas.
        A report can be associated with multiple operational areas, but is counted only once in the business-wide total.
        """
        business, actor_membership = self.get_business_context()
        if actor_membership.role not in TEAM_VIEW_ROLES:
            raise PermissionDenied("You do not have permission to view business traffic disruptions.")
        now = timezone.now()
        areas = list(
            OperationalArea.objects.filter(
                business=business,
                is_active=True,
            ).only(
                "id",
                "name",
                "location_name",
                "latitude",
                "longitude",
                "radius_km",
            ).order_by("name", "id")
        )
        disruptions_by_report = {}
        for area in areas:
            center_lat = float(area.latitude)
            center_lon = float(area.longitude)
            radius_km = float(area.radius_km)
            # Reduce database candidates using a latitude bounding box.
            latitude_delta = radius_km / 111.32
            min_lat = max(-90, center_lat - latitude_delta)
            max_lat = min(90, center_lat + latitude_delta)
            candidates = TrafficReport.objects.filter(
                expires_at__gt=now,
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
            # Reduce Longitude candidates while accounting for
            # latitude and international date-line boundaries.
            cos_lat = abs(math.cos(math.radians(center_lat)))
            if cos_lat > 1e-6:
                longitude_delta = radius_km / (111.32 * cos_lat)
                if longitude_delta < 180:
                    west = center_lon - longitude_delta
                    east = center_lon + longitude_delta
                    if west < -180:
                        candidates = candidates.filter(
                            Q(longitude__gte=west + 360)
                            | Q(longitude__lte=east)
                        )
                    elif east > 180:
                        candidates = candidates.filter(
                            Q(longitude__gte=west)
                            | Q(longitude__lte=east - 360)
                        )
                    else:
                        candidates = candidates.filter(
                            longitude__gte=west,
                            longitude__lte=east
                        )
            # Calculate exact distance for each candidate.
            for report in candidates.iterator():
                distance = calculate_distance_km(
                    center_lat,
                    center_lon,
                    float(report.latitude),
                    float(report.longitude),
                )
                if distance > radius_km:
                    continue
                if report.id not in disruptions_by_report:
                    disruptions_by_report[report.id] = {
                        "report": dict(
                            TrafficReportSerializer(report).data
                        ),
                        "affected_areas": [],
                    }
                disruptions_by_report[report.id][
                    "affected_areas"
                ].append({
                    "id": area.id,
                    "name": area.name,
                    "location_name": area.location_name,
                    "radius_km": radius_km,
                    "distance_km": round(distance, 2),
                })
        results = list(disruptions_by_report.values())
        affected_area_ids = {
            area["id"]
            for disruption in results
            for area in disruption["affected_areas"]
        }
        for disruption in results:
            disruption["affected_areas"].sort(
                key=lambda area: area["distance_km"]
            )
        results.sort(
            key=lambda disruption: min(
                area["distance_km"]
                for area in disruption["affected_areas"]
            )
        )
        return Response({
            "business_id": business.id,
            "summary": {
                "active_disruption_count": len(results),
                "affected_area_count": len(affected_area_ids),
                "operational_area_count":len(areas),
            },
            "count":len(results),
            "results": results,
        })
# What this view does
# Checks active business membership.
# Restricts access to Owner, Manager and Dispatcher.
# Checks active operational areas only.
# Excludes expired traffic reports.
# Uses bounding-box filtering and exact Haversine distances.
# Supports reports affecting multiple operational areas.
# Counts each unique report only once.
