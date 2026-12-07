import json
from unittest.mock import patch
from decimal import Decimal
from datetime import timedelta
from django.conf import settings
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.cache import caches
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from rest_framework.test import APITestCase
from TrafficSenseApp.models import (
    SavedPlace,
    TrafficReport,
    Business,
    BusinessMembership,
    OperationalArea,
    DeliveryTrip,
    UserPortalPreference,
)
from TrafficSenseApp.api.views.nearby_reports import calculate_distance_km

# Create your tests here.
class TrafficReportListAPITests(APITestCase):
    def setUp(self):
        self.url = reverse("traffic-report-list")
    def create_report(
        self,
        location="Test Junction",
        report_type=TrafficReport.ReportType.HEAVY_TRAFFIC,
        severity=TrafficReport.Severity.MEDIUM,
    ):
        return TrafficReport.objects.create(
            location_name=location,
            report_type=report_type,
            severity=severity,
            description="Test traffic observation.",
        )
    def test_public_access(self):
        self.create_report()
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertIn("results", response.data)
    def test_expired_reports_are_excluded(self):
        active_report = self.create_report(
            location="Active Junction"
        )
        TrafficReport.objects.create(
            location_name="Expired Junction",
            report_type=TrafficReport.ReportType.ACCIDENT,
            severity=TrafficReport.Severity.HIGH,
            expires_at=timezone.now() - timedelta(minutes=10),
        )
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        returned_ids = [
            item["id"]
            for item in response.data["results"]
        ]
        self.assertIn(active_report.id, returned_ids)
        self.assertEqual(response.data["total_active_count"], 1)
        self.assertEqual(response.data["count"], 1)
    def test_location_search(self):
        self.create_report(location="Central Market")
        self.create_report(location="Railway Station")
        response = self.client.get(
            self.url,
            {"location": "Market"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["location_name"],
            "Central Market",
        )
    def test_report_type_filter(self):
        self.create_report(
            report_type=TrafficReport.ReportType.ACCIDENT
        )
        self.create_report(
            report_type=TrafficReport.ReportType.HEAVY_TRAFFIC
        )
        response = self.client.get(
            self.url,
            {"type": "accident"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["report_type"],
            "accident",
        )
    def test_severity_filter(self):
        self.create_report(
            severity=TrafficReport.Severity.HIGH
        )
        self.create_report(
            severity=TrafficReport.Severity.LOW
        )
        response = self.client.get(
            self.url,
            {"severity": "high"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["severity"],
            "high",
        )
    def test_pagination(self):
        for index in range(12):
            self.create_report(
                location=f"Test Junction {index}"
            )
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 12)
        self.assertEqual(len(response.data["results"]), 10)
        self.assertIsNotNone(response.data["next"])
        second_page = self.client.get(
            self.url,
            {"page": 2},
        )
        self.assertEqual(second_page.status_code, 200)
        self.assertEqual(len(second_page.data["results"]), 2)

class TrafficReportMapAPITests(APITestCase):
    def setUp(self):
        self.url = reverse("traffic-report-map")
    def get_map(self, **params):
        default_bounds = {
            "north": 19.3,
            "south": 18.8,
            "east": 73.2,
            "west": 72.6,
        }
        default_bounds.update(params)
        return self.client.get(self.url, default_bounds)
    def test_map_returns_only_active_geolocated_reports_inside_bounds(self):
        now = timezone.now()
        inside = TrafficReport.objects.create(
            location_name="Inside map boundary",
            latitude=19.0760,
            longitude=72.8777,
            report_type="accident",
            severity="high",
        )
        TrafficReport.objects.create(
            location_name="Outside map boundary",
            latitude=19.5000,
            longitude=73.5000,
            report_type="accident",
            severity="high",
        )
        TrafficReport.objects.create(
            location_name="Without coordinates",
            report_type="accident",
            severity="medium",
        )
        TrafficReport.objects.create(
            location_name="Expired report",
            latitude=19.0760,
            longitude=72.8777,
            report_type="accident",
            severity="medium",
            expires_at=now - timedelta(minutes=5),
        )
        self.assertEqual(
            TrafficReport.objects.filter(
                latitude__isnull=False,
                longitude__isnull=False,
                expires_at__gt=timezone.now(),
            ).count(),
            2,
        )
        response = self.get_map()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["returned"], 1)
        self.assertFalse(response.data["truncated"])
        returned_ids = [
            report["id"] for report in response.data["results"]
        ]
        self.assertEqual(returned_ids, [inside.id])
    def test_map_requires_all_four_boundaries(self):
        response = self.client.get(
            self.url,
            {
                "north": 19.3,
                "south": 18.8,
                "east": 73.2,
            },
        )
        self.assertEqual(response.status_code, 400)
    def test_map_rejects_invalid_latitude_boundaries(self):
        response = self.get_map(
            north=18.0,
            south=19.0,
        )
        self.assertEqual(response.status_code, 400)
    def test_map_limits_results_to_500(self):
        now = timezone.now()
        reports = [
            TrafficReport(
                location_name=f"Map limit test {index}",
                latitude=19.0760,
                longitude=72.8777,
                report_type="accident",
                severity="medium",
                reported_at=now,
                expires_at=now + timedelta(hours=2),
            )
            for index in range(501)
        ]
        TrafficReport.objects.bulk_create(reports, batch_size=500)
        self.assertEqual(
            TrafficReport.objects.filter(
                latitude__isnull=False,
                longitude__isnull=False,
                expires_at__gt=timezone.now(),
            ).count(),
            501,
        )
        response = self.get_map()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 501)
        self.assertEqual(response.data["returned"], 500)
        self.assertEqual(response.data["limit"], 500)
        self.assertTrue(response.data["truncated"])

class TrafficReportCreateAPITests(APITestCase):
    def setUp(self):
        self.User = get_user_model()
        self.user = self.User.objects.create_user(
            username="citizen_one",
            password="TestPassword123!",
        )
        self.other_user = self.User.objects.create_user(
            username="citizen_two",
            password="TestPassword123!",
        )
        self.url = reverse("traffic-report-create")
        self.payload = {
            "location_name": "Panvel Railway Station",
            "latitude": "18.989400",
            "longitude": "73.117500",
            "report_type": "heavy_traffic",
            "severity": "high",
            "description": "Heavy congestion near the station entrance.",
        }
    def test_authenticated_user_can_create_report(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            self.url,
            self.payload,
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        report = TrafficReport.objects.get(id=response.data["id"])
        self.assertEqual(report.reported_by, self.user)
        self.assertEqual(report.location_name, self.payload["location_name"])
        self.assertTrue(report.is_active)
        self.assertIsNotNone(report.expires_at)
        # Ownership information must not be exposed in the response.
        self.assertNotIn("reported_by", response.data)
    def test_unauthenticated_user_cannot_create_report(self):
        response = self.client.post(
            self.url,
            self.payload,
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(TrafficReport.objects.count(), 0)
    def test_user_cannot_submit_report_for_another_user(self):
        self.client.force_authenticate(user=self.user)
        malicious_payload = {
            **self.payload,
            "reported_by": self.other_user.id,
        }
        response = self.client.post(
            self.url,
            malicious_payload,
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        report = TrafficReport.objects.get(id=response.data["id"])
        # Django must assign the authenticated user, not the user supplied in the request.
        self.assertEqual(report.reported_by, self.user)
        self.assertNotEqual(report.reported_by, self.other_user)
    def test_invalid_latitude_is_rejected(self):
        self.client.force_authenticate(user=self.user)
        invalid_payload = {
            **self.payload,
            "latitude": "91.000000",
        }
        response = self.client.post(
            self.url,
            invalid_payload,
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(TrafficReport.objects.count(), 0)
    def test_invalid_longitude_is_rejected(self):
        self.client.force_authenticate(user=self.user)
        invalid_payload = {
            **self.payload,
            "longitude": "181.000000",
        }
        response = self.client.post(
            self.url,
            invalid_payload,
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(TrafficReport.objects.count(), 0)

class SavedPlaceAPITests(APITestCase):
    def setUp(self):
        self.User = get_user_model()
        self.user = self.User.objects.create_user(
            username="saved_place_user",
            password="TestPassword123!",
        )
        self.other_user = self.User.objects.create_user(
            username="another_saved_place_user",
            password="TestPassword123!",
        )
        self.list_url = reverse("saved-place-list-create")
        self.payload = {
            "name": "My Home",
            "category": "home",
            "location_name": "Panvel Railway Station",
            "latitude": "18.989166",
            "longitude": "73.121222",
            "provider_place_id": "test-place-id",
        }
    def create_saved_place(self, user, name="My Home"):
        return SavedPlace.objects.create(
            user=user,
            name=name,
            category=SavedPlace.Category.HOME,
            location_name="Panvel Railway Station",
            latitude="18.989166",
            longitude="73.121222",
            provider_place_id="test-place-id",
        )
    def test_unauthenticated_user_cannot_access_saved_places(self):
        get_response = self.client.get(self.list_url)
        self.assertEqual(get_response.status_code, 403)
        post_response = self.client.post(
            self.list_url,
            self.payload,
            format="json",
        )
        self.assertEqual(post_response.status_code, 403)
        self.assertEqual(SavedPlace.objects.count(), 0)
    def test_authenticated_user_can_create_saved_place(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            self.list_url,
            self.payload,
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        saved_place = SavedPlace.objects.get(
            id=response.data["id"]
        )
        self.assertEqual(saved_place.user, self.user)
        self.assertEqual(saved_place.name, "My Home")
        self.assertEqual(
            saved_place.location_name,
            self.payload["location_name"],
        )
        self.assertNotIn("user", response.data)
    def test_user_can_only_list_their_own_saved_places(self):
        own_place = self.create_saved_place(self.user)
        self.create_saved_place(
            self.other_user,
            name="Someone Else's Home",
        )
        self.client.force_authenticate(user=self.user)
        response=self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
        results = (
            response.data["results"]
            if isinstance(response.data, dict)
            else response.data
        )
        returned_ids = [
            item["id"] for item in results
        ]
    def test_user_cannot_access_another_users_saved_place(self):
        other_place = self.create_saved_place(
            self.other_user,
            name="Private Location",
        )
        detail_url = reverse(
            "saved-place-detail",
            kwargs={"pk": other_place.id},
        )
        self.client.force_authenticate(user=self.user)
        get_response=self.client.get(detail_url)
        self.assertEqual(get_response.status_code, 404)
        patch_response = self.client.patch(
            detail_url,
            {"name": "Modified Location"},
            format="json",
        )

        self.assertEqual(patch_response.status_code, 404)
        delete_response = self.client.delete(detail_url)
        self.assertEqual(delete_response.status_code, 404)
        self.assertTrue(SavedPlace.objects.filter(id=other_place.id).exists())
    def test_user_can_update_their_own_saved_place(self):
        saved_place = self.create_saved_place(self.user)
        detail_url = reverse(
            "saved-place-detail",
            kwargs={"pk": saved_place.id},
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.patch(
            detail_url,
            {
                "name": "Updated Home",
                "category": "workplace",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        saved_place.refresh_from_db()
        self.assertEqual(saved_place.name, "Updated Home")
        self.assertEqual(
            saved_place.category,
            SavedPlace.Category.WORKPLACE,
        )
    def test_user_can_delete_their_own_saved_place(self):
        saved_place = self.create_saved_place(self.user)
        detail_url = reverse(
            "saved-place-detail",
            kwargs={"pk": saved_place.id},
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.delete(detail_url)
        self.assertEqual(response.status_code, 204)
        self.assertFalse(SavedPlace.objects.filter(id=saved_place.id).exists())
    def test_invalid_latitude_is_rejected(self):
        self.client.force_authenticate(user=self.user)
        invalid_payload = {
            **self.payload,
            "latitude": "91.000000",
        }
        response = self.client.post(
            self.list_url,
            invalid_payload,
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(SavedPlace.objects.count(), 0)
    def test_invalid_longitude_is_rejected(self):
        self.client.force_authenticate(user=self.user)
        invalid_payload = {
            **self.payload,
            "longitude": "181.000000",
        }
        response = self.client.post(
            self.list_url,
            invalid_payload,
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(SavedPlace.objects.count(), 0)
    def test_invalid_category_is_rejected(self):
        self.client.force_authenticate(user=self.user)
        invalid_payload = {
            **self.payload,
            "category": "invalid_category",
        }
        response = self.client.post(
            self.list_url,
            invalid_payload,
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(SavedPlace.objects.count(), 0)
    def test_user_cannot_create_place_for_another_user(self):
        self.client.force_authenticate(user=self.user)
        malicious_payload = {
            **self.payload,
            "user": self.other_user.id,
        }
        response = self.client.post(
            self.list_url,
            malicious_payload,
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        saved_place = SavedPlace.objects.get(
            id=response.data["id"]
        )
        self.assertEqual(saved_place.user, self.user)
        self.assertNotEqual(saved_place.user, self.other_user)

class SavedPlaceNearbyReportsAPITests(APITestCase):
    def setUp(self):
        self.User = get_user_model()
        self.user = self.User.objects.create_user(
            username="nearby_user",
            password="TestPassword123!",
        )
        self.other_user = self.User.objects.create_user(
            username="another_nearby_user",
            password="TestPassword123!",
        )
        # Panvel Railway Station coordinates.
        self.place = SavedPlace.objects.create(
            user=self.user,
            name="Panvel Railway Station",
            category=SavedPlace.Category.MARKET,
            location_name="Panvel Railway Station",
            latitude="18.989166",
            longitude="73.121222",
        )
        self.url = reverse(
            "saved-place-nearby-reports",
            kwargs={"pk": self.place.id},
        )
    def create_report(
        self,
        location,
        latitude,
        longitude,
        expires_at=None,
    ):
        report = TrafficReport(
            location_name=location,
            latitude=latitude,
            longitude=longitude,
            report_type=TrafficReport.ReportType.HEAVY_TRAFFIC,
            severity=TrafficReport.Severity.MEDIUM,
            description="Test nearby traffic observation.",
        )
        if expires_at is not None:
            report.expires_at = expires_at
        report.save()
        return report
    def test_haversine_returns_zero_for_same_location(self):
        distance = calculate_distance_km(
            18.989166,
            73.121222,
            18.989166,
            73.121222,
        )
        self.assertEqual(distance, 0)
    def test_haversine_calculates_approximately_one_km(self):
        distance = calculate_distance_km(
            0,
            0,
            0,
            0.0089831528,
        )
        self.assertAlmostEqual(distance, 1.0, places=2)
    def test_authenticated_user_can_retrieve_nearby_reports(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.get(
            self.url,
            {"radius_km": 2},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["saved_place"]["id"],
            self.place.id,
        )
        self.assertEqual(response.data["radius_km"], 2)
        self.assertEqual(response.data["count"], 0)
    def test_reports_inside_radius_are_returned_by_distance(self):
        # Approximately 0.33 km from the saved place.
        closer_report = self.create_report(
            "Closer Road",
            "18.992166",
            "73.121222",
        )
        # Appproximately 0.89 km from the saved place.
        farther_report = self.create_report(
            "Farther Road",
            "18.997166",
            "73.121222",
        )
        # Approximately 3.3 km away.
        self.create_report(
            "Distant Road",
            "19.019166",
            "73.121222",
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.get(
            self.url,
            {"radius_km": 2},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        returned_ids = [
            item["id"]
            for item in response.data["results"]
        ]
        self.assertEqual(
            returned_ids,
            [closer_report.id, farther_report.id],
        )
        distances = [
            item["distance_km"]
            for item in response.data["results"]
        ]
        self.assertLess(distances[0], distances[1])
    def test_expired_reports_are_excluded(self):
        from datetime import timedelta
        from django.utils import timezone
        self.create_report(
            "Expired Road",
            "18.990166",
            "73.121222",
            expires_at=timezone.now() - timedelta(minutes=10),
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.get(
            self.url,
            {"radius_km": 2},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 0)
    def test_reports_without_coordinates_are_excluded(self):
        TrafficReport.objects.create(
            location_name="Unknown Location",
            report_type=TrafficReport.ReportType.HEAVY_TRAFFIC,
            severity=TrafficReport.Severity.MEDIUM,
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.get(
            self.url,
            {"radius_km": 2},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 0)
    def test_invalid_radius_is_rejected(self):
        self.client.force_authenticate(user=self.user)
        for invalid_radius in ["abc", "3", "0", "-1", "1.5"]:
            response = self.client.get(
                self.url,
                {"radius_km": invalid_radius},
            )
            self.assertEqual(
                response.status_code,
                400,
                msg=f"Unexpected result for radius {invalid_radius}",
            )
    def test_unauthenticated_user_cannot_access_nearby_reports(self):
        response = self.client.get(
            self.url,
            {"radius_km": 2},
        )
        self.assertEqual(response.status_code, 403)
    def test_user_cannot_access_another_users_saved_place(self):
        other_place = SavedPlace.objects.create(
            user=self.other_user,
            name="Private Home",
            category=SavedPlace.Category.HOME,
            location_name="Private Location",
            latitude="18.989166",
            longitude="73.121222",
        )
        other_url = reverse(
            "saved-place-nearby-reports",
            kwargs={"pk": other_place.id},
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.get(
            other_url,
            {"radius_km": 2},
        )
        self.assertEqual(response.status_code, 404)

class MyTrafficReportListAPITests(APITestCase):
    def setUp(self):
        self.User = get_user_model()
        self.user = self.User.objects.create_user(
            username="dashboard_citizen",
            password="TestPassword123!",
        )
        self.other_user = self.User.objects.create_user(
            username="another_citizen",
            password="TestPassword123!",
        )
        self.url = reverse("my-traffic-report-list")
    def create_report(
        self,
        user,
        location="Test Junction",
        expires_at=None,
    ):
        payload = {
            "reported_by": user,
            "location_name": location,
            "report_type": TrafficReport.ReportType.HEAVY_TRAFFIC,
            "severity": TrafficReport.Severity.MEDIUM,
            "description": "Test traffic observation.",
        }
        if expires_at is not None:
            payload["expires_at"] = expires_at
        return TrafficReport.objects.create(**payload)
    def test_unauthenticated_user_cannot_access_report_history(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 403)
    def test_citizen_only_receives_their_own_reports(self):
        self.client.force_authenticate(user=self.user)
        own_report = self.create_report(
            self.user,
            location="My Traffic Report",
        )
        other_report = self.create_report(
            self.other_user,
            location="Another Citizen Report",
        )
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        returned_ids = [
            item["id"]
            for item in response.data["results"]
        ]
        self.assertIn(own_report.id, returned_ids)
        self.assertNotIn(other_report.id, returned_ids)
    def test_expired_reports_remain_in_personal_history(self):
        self.client.force_authenticate(user=self.user)
        active_report = self.create_report(
            self.user,
            location="Active Personal Report",
        )
        expired_report = self.create_report(
            self.user,
            location="Expired Personal Report",
            expires_at=timezone.now() - timedelta(hours=1),
        )
        self.create_report(
            self.other_user,
            location="Another Citizen Active Report",
        )
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        # Both owned submissions remain in report history.
        self.assertEqual(response.data["count"], 2)
        # Only the active owned report contributes to this count.
        self.assertEqual(response.data["total_active_count"], 1)
        returned_ids = [
            item["id"]
            for item in response.data["results"]
        ]
        self.assertIn(active_report.id, returned_ids)
        self.assertIn(expired_report.id, returned_ids)
    def test_personal_report_history_is_paginated(self):
        self.client.force_authenticate(user=self.user)
        for index in range(12):
            self.create_report(
                self.user,
                location=f"Personal Junction {index}",
            )
        # Another citizen's report must not affect pagination.
        self.create_report(
            self.other_user,
            location="Foreign Junction",
        )
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 12)
        self.assertEqual(response.data["total_active_count"], 12)
        self.assertEqual(len(response.data["results"]), 10)
        self.assertIsNotNone(response.data["next"])
        first_page_ids = {
            item["id"]
            for item in response.data["results"]
        }
        second_page = self.client.get(
            self.url,
            {"page": 2},
        )
        self.assertEqual(second_page.status_code, 200)
        self.assertEqual(len(second_page.data["results"]), 2)
        second_page_ids = {
            item["id"]
            for item in second_page.data["results"]
        }
        # A report must not appear on both pages.
        self.assertTrue(first_page_ids.isdisjoint(second_page_ids))
    def test_report_ownership_is_not_exposed_in_response(self):
        self.client.force_authenticate(user=self.user)
        self.create_report(self.user)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertNotIn(
            "reported_by",
            response.data["results"][0],
        )

class BusinessModelTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.owner = self.User.objects.create_user(
            username="business_owner",
            password="TestPassword123!",
        )
        self.partner = self.User.objects.create_user(
            username="delivery_partner",
            password="TestPassword123!",
        )
        self.external_user = self.User.objects.create_user(
            username="external_user",
            password="TestPassword123!",
        )
        self.business = Business.objects.create(
            name="Panvel Food Delivery",
            business_type=Business.BusinessType.FOOD_DELIVERY,
            description="Test delivery business.",
            created_by=self.owner,
        )
        self.owner_membership = BusinessMembership.objects.create(
            business=self.business,
            user=self.owner,
            role=BusinessMembership.Role.OWNER,
        )
        self.partner_membership = BusinessMembership.objects.create(
            business=self.business,
            user=self.partner,
            role=BusinessMembership.Role.DELIVERY_PARTNER,
        )
    def create_area(self, **overrides):
        data = {
            "business": self.business,
            "name": "Panvel Central",
            "location_name": "Panvel, Maharashtra",
            "latitude": "18.989166",
            "longitude": "73.121222",
            "radius_km": "3.00",
            "created_by": self.owner,
        }
        data.update(overrides)
        return OperationalArea.objects.create(**data)
    def trip_data(self, **overrides):
        now = timezone.now()
        data = {
            "business": self.business,
            "delivery_partner": self.partner,
            "recorded_by": self.owner,
            "origin_location": "Panvel Central",
            "origin_latitude": "18.989166",
            "origin_longitude": "73.121222",
            "destination_location": "Kharghar",
            "destination_latitude": "19.047300",
            "destination_longitude": "73.069900",
            "started_at": now - timedelta(minutes=45),
            "completed_at": now - timedelta(minutes=10),
            "distance_km": "5.50",
            "notes": "Test delivery journey.",
        }
        data.update(overrides)
        return data
    def create_trip(self, **overrides):
        trip = DeliveryTrip(**self.trip_data(**overrides))
        trip.full_clean()
        trip.save()
        return trip
    # -------------------------------
    # Business tests
    # -------------------------------
    def test_business_creation(self):
        self.assertEqual(
            self.business.name,
            "Panvel Food Delivery",
        )
        self.assertEqual(
            self.business.created_by,
            self.owner,
        )
        self.assertTrue(self.business.is_active)
        self.assertIsNotNone(self.business.created_at)
    def test_business_remains_after_creator_deletion(self):
        business_id = self.business.id
        self.owner.delete()
        self.business.refresh_from_db()
        self.assertTrue(
            Business.objects.filter(id=business_id).exists()
        )
        self.assertIsNone(self.business.created_by)
    # -------------------------------
    # Business membership tests
    # -------------------------------
    def test_user_can_belong_to_multiple_businesses(self):
        another_business = Business.objects.create(
            name="Kharghar Retail",
            business_type=Business.BusinessType.RETAIL,
        )
        membership = BusinessMembership.objects.create(
            business=another_business,
            user=self.partner,
            role=BusinessMembership.Role.MANAGER,
        )
        self.assertEqual(
            BusinessMembership.objects.filter(
                user=self.partner
            ).count(),
            2,
        )
        self.assertEqual(
            membership.role,
            BusinessMembership.Role.MANAGER,
        )
    def test_duplicate_business_membership_is_rejected(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                BusinessMembership.objects.create(
                    business=self.business,
                    user=self.owner,
                    role=BusinessMembership.Role.MANAGER,
                )
    # -------------------------------
    # Operational area tests
    # -------------------------------
    def test_operational_area_creation(self):
        area = self.create_area()
        # Reload the object so we verify the persisted database value.
        area.refresh_from_db()
        self.assertEqual(area.business, self.business)
        self.assertEqual(area.name, "Panvel Central")
        self.assertEqual(area.radius_km, Decimal("3.00"))
        self.assertTrue(area.is_active)
    def test_operational_area_name_is_unique_per_business(self):
        self.create_area()
        another_business = Business.objects.create(
            name="Kharghar Retail",
        )
        # The same area name is allowed in a different business.
        other_area = self.create_area(
            business=another_business,
        )
        self.assertEqual(other_area.name, "Panvel Central")
        # But duplicate names are rejected within one business.
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self.create_area()
    def test_operational_area_radius_constraint(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self.create_area(radius_km="0.05")
    def test_operational_area_rejects_invalid_coordinates(self):
        area = OperationalArea(
            business=self.business,
            name="Invalid Area",
            location_name="Invalid Location",
            latitude="91.000000",
            longitude="73.121222",
            radius_km="2.00",
        )
        with self.assertRaises(ValidationError):
            area.full_clean()
    # -------------------------------
    # Delivery trip tests
    # -------------------------------
    def test_valid_delivery_trip(self):
        trip = self.create_trip()
        self.assertEqual(trip.business, self.business)
        self.assertEqual(trip.delivery_partner, self.partner)
        self.assertEqual(trip.recorded_by, self.owner)
        self.assertEqual(trip.distance_km, 5.50)
    def test_delivery_partner_must_belong_to_business(self):
        another_business = Business.objects.create(
            name="Another Delivery Business",
        )
        BusinessMembership.objects.create(
            business=another_business,
            user=self.external_user,
            role=BusinessMembership.Role.DELIVERY_PARTNER,
        )
        trip = DeliveryTrip(
            **self.trip_data(
                delivery_partner=self.external_user,
            )
        )
        with self.assertRaises(ValidationError) as context:
            trip.full_clean()
        self.assertIn(
            "delivery_partner",
            context.exception.message_dict,
        )
    def test_recorder_must_belong_to_business(self):
        trip = DeliveryTrip(
            **self.trip_data(
                recorded_by=self.external_user,
            )
        )
        with self.assertRaises(ValidationError) as context:
            trip.full_clean()
        self.assertIn(
            "recorded_by",
            context.exception.message_dict,
        )
    def test_operational_areas_must_belong_to_same_business(self):
        another_business = Business.objects.create(
            name="Another Delivery Business",
        )
        foreign_area = OperationalArea.objects.create(
            business=another_business,
            name="Foreign Area",
            location_name="Another Location",
            latitude="19.000000",
            longitude="73.000000",
            radius_km="2.00",
        )
        trip = DeliveryTrip(
            **self.trip_data(
                origin_area=foreign_area,
            )
        )
        with self.assertRaises(ValidationError) as context:
            trip.full_clean()
        self.assertIn(
            "origin_area",
            context.exception.message_dict,
        )
    def test_trip_time_order_constraint(self):
        now = timezone.now()
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                DeliveryTrip.objects.create(
                    **self.trip_data(
                        started_at=now,
                        completed_at=now - timedelta(minutes=10),
                    )
                )
    def test_trip_distance_must_be_positive(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                DeliveryTrip.objects.create(
                    **self.trip_data(distance_km="-1.00")
                )
    def test_delivery_trip_protects_business_and_users(self):
        self.create_trip()
        # Historical delivery records protect their business.
        with self.assertRaises(ProtectedError):
            self.business.delete()
        # Historical delivery records protect their participants.
        with self.assertRaises(ProtectedError):
            self.partner.delete()
        with self.assertRaises(ProtectedError):
            self.owner.delete()
    def test_deleting_operational_area_preserves_trip(self):
        area = self.create_area()
        trip = self.create_trip(
            origin_area=area,
        )
        area.delete()
        trip.refresh_from_db()
        self.assertIsNone(trip.origin_area)
        self.assertTrue(DeliveryTrip.objects.filter(id=trip.id).exists())
    def test_inactive_delivery_partner_membership_is_rejected(self):
        self.partner_membership.is_active = False
        self.partner_membership.save(update_fields=["is_active"])
        trip = DeliveryTrip(**self.trip_data())
        with self.assertRaises(ValidationError) as context:
            trip.full_clean()
        self.assertIn(
            "delivery_partner",
            context.exception.message_dict,
        )
    def test_delivery_partner_with_manager_role_is_rejected(self):
        self.partner_membership.role = BusinessMembership.Role.MANAGER
        self.partner_membership.save(update_fields=["role"])
        trip = DeliveryTrip(**self.trip_data())
        with self.assertRaises(ValidationError) as context:
            trip.full_clean()
        self.assertIn(
            "delivery_partner",
            context.exception.message_dict,
        )
    def test_inactive_recorder_membership_is_rejected(self):
        self.owner_membership.is_active = False
        self.owner_membership.save(update_fields=["is_active"])
        trip = DeliveryTrip(**self.trip_data())
        with self.assertRaises(ValidationError) as context:
            trip.full_clean()
        self.assertIn(
            "recorded_by",
            context.exception.message_dict,
        )

class BusinessListCreateAPITests(APITestCase):
    def setUp(self):
        self.User = get_user_model()
        self.user = self.User.objects.create_user(
            username="business_api_owner",
            password="TestPassword123!",
        )
        self.other_user = self.User.objects.create_user(
            username="another_business_user",
            password="TestPassword123!",
        )
        self.url = reverse("business-list-create")
        self.payload = {
            "name": "Panvel Food Delivery",
            "business_type": "food_delivery",
            "description": "Food delivery operations in Panvel.",
        }
    def test_unauthenticated_user_cannot_access_businesses(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 403)
    def test_authenticated_user_can_create_business(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            self.url,
            self.payload,
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        business = Business.objects.get(id=response.data["id"])
        self.assertEqual(business.name, self.payload["name"])
        self.assertEqual(business.created_by, self.user)
        self.assertTrue(business.is_active)
        # The creator must automatically become the Owner.
        membership = BusinessMembership.objects.get(
            business=business,
            user=self.user,
        )
        self.assertEqual(
            membership.role,
            BusinessMembership.Role.OWNER,
        )
        self.assertTrue(membership.is_active)
        # The response must expose the current user's role.
        self.assertEqual(
            response.data["membership_role"],
            BusinessMembership.Role.OWNER,
        )
    def test_creator_cannot_assign_another_owner_or_change_status(self):
        self.client.force_authenticate(user=self.user)
        malicious_payload = {
            **self.payload,
            "created_by": self.other_user.id,
            "is_active": False,
            "membership_role": "manager",
            "role": "manager",
        }
        response = self.client.post(
            self.url,
            malicious_payload,
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        business = Business.objects.get(id=response.data["id"])
        # The authenticated user must be the creator.
        self.assertEqual(business.created_by, self.user)
        # A newly created business must remain active.
        self.assertTrue(business.is_active)
        # The creator must receive the Owner role.
        self.assertEqual(
            response.data["membership_role"],
            BusinessMembership.Role.OWNER,
        )
        # The maliciously supplied role must not be accepted.
        membership = BusinessMembership.objects.get(
            business=business,
            user=self.user,
        )
        self.assertEqual(
            membership.role,
            BusinessMembership.Role.OWNER,
        )
    def test_user_only_receives_businesses_with_active_memberships(self):
        self.client.force_authenticate(user=self.user)
        active_business = Business.objects.create(
            name="My Active Business",
            created_by=self.user,
        )
        BusinessMembership.objects.create(
            business=active_business,
            user=self.user,
            role=BusinessMembership.Role.MANAGER,
            is_active=True,
        )
        inactive_business = Business.objects.create(
            name="My Inactive Membership Business",
            created_by=self.user,
        )
        BusinessMembership.objects.create(
            business=inactive_business,
            user=self.user,
            role=BusinessMembership.Role.OWNER,
            is_active=False,
        )
        another_business = Business.objects.create(
            name="Another User Business",
            created_by=self.other_user,
        )
        BusinessMembership.objects.create(
            business=another_business,
            user=self.other_user,
            role=BusinessMembership.Role.OWNER,
        )
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        # Support either a normal list or a paginated response.
        results = (
            response.data["results"]
            if isinstance(response.data, dict)
            else response.data
        )
        returned_names = [
            business["name"]
            for business in results
        ]
        self.assertEqual(
            returned_names,
            ["My Active Business"],
        )
        self.assertEqual(
            results[0]["membership_role"],
            BusinessMembership.Role.MANAGER,
        )
        expected_membership = BusinessMembership.objects.get(
            business=active_business,
            user=self.user,
        )
        self.assertEqual(
            results[0]["membership_id"],
            expected_membership.id,
        )
    def test_user_can_list_multiple_businesses(self):
        self.client.force_authenticate(user=self.user)
        business_one = Business.objects.create(
            name="Business One",
        )
        business_two = Business.objects.create(
            name="Business Two",
        )
        membership_one = BusinessMembership.objects.create(
            business=business_one,
            user=self.user,
            role=BusinessMembership.Role.OWNER,
        )
        membership_two = BusinessMembership.objects.create(
            business=business_two,
            user=self.user,
            role=BusinessMembership.Role.DISPATCHER,
        )
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        results = (
            response.data["results"]
            if isinstance(response.data, dict)
            else response.data
        )
        self.assertEqual(len(results), 2)
        returned_names = {
            business["name"]
            for business in results
        }
        returned_membership_ids = {
            business["name"]: business["membership_id"]
            for business in results
        }
        self.assertEqual(
            returned_membership_ids,
            {
                "Business One": membership_one.id,
                "Business Two": membership_two.id,
            },
        )
        self.assertEqual(
            returned_names,
            {"Business One", "Business Two"},
        )
    def test_invalid_business_type_is_rejected(self):
        self.client.force_authenticate(user=self.user)
        invalid_payload = {
            **self.payload,
            "business_type": "invalid_business_type",
        }
        response = self.client.post(
            self.url,
            invalid_payload,
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            Business.objects.count(),
            0,
        )
        self.assertEqual(
            BusinessMembership.objects.count(),
            0,
        )
    def test_business_creation_rolls_back_if_owner_membership_fails(self):
        self.client.force_authenticate(user=self.user)
        with patch.object(
            BusinessMembership.objects,
            "create",
            side_effect=RuntimeError("Simulated membership failure"),
        ):
            with self.assertRaises(RuntimeError):
                self.client.post(
                    self.url,
                    self.payload,
                    format="json",
                )
        # The business must also be rolled back.
        self.assertEqual(Business.objects.count(), 0)
        # No orphaned membership should remain.
        self.assertEqual(BusinessMembership.objects.count(), 0)

class BusinessMembershipListCreateAPITests(APITestCase):
    def setUp(self):
        self.User = get_user_model()
        self.owner = self.User.objects.create_user(
            username="membership_owner",
            password="TestPassword123!",
        )
        self.manager = self.User.objects.create_user(
            username="membership_manager",
            password="TestPassword123!",
        )
        self.dispatcher = self.User.objects.create_user(
            username="membership_dispatcher",
            password="TestPassword123!",
        )
        self.partner = self.User.objects.create_user(
            username="membership_partner",
            password="TestPassword123!",
        )
        self.target = self.User.objects.create_user(
            username="new_business_member",
            password="TestPassword123!",
        )
        self.target_two = self.User.objects.create_user(
            username="another_business_member",
            password="TestPassword123!",
        )
        self.outsider = self.User.objects.create_user(
            username="membership_outsider",
            password="TestPassword123!",
        )
        self.business = Business.objects.create(
            name="Membership Test Business",
            created_by=self.owner,
        )
        self.owner_membership = self.create_membership(
            self.owner,
            BusinessMembership.Role.OWNER,
        )
        self.manager_membership = self.create_membership(
            self.manager,
            BusinessMembership.Role.MANAGER,
        )
        self.dispatcher_membership = self.create_membership(
            self.dispatcher,
            BusinessMembership.Role.DISPATCHER,
        )
        self.partner_membership = self.create_membership(
            self.partner,
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.url = reverse(
            "business-membership-list-create",
            kwargs={"business_id": self.business.id},
        )
    def create_membership(
        self,
        user,
        role,
        is_active=True,
    ):
        return BusinessMembership.objects.create(
            business=self.business,
            user=user,
            role=role,
            is_active=is_active,
        )
    def add_member(
            self,
            username,
            role,
            client=None,
            reports_to_id=None,
    ):
        api_client = client or self.client
        payload = {
            "username": username,
            "role": role,
        }
        if reports_to_id is not None:
            payload["reports_to_id"] = reports_to_id
        return api_client.post(
            self.url,
            payload,
            format="json",
        )
    # --------------------------------
    # Authentication and team access
    # --------------------------------
    def test_unauthenticated_user_cannot_view_team(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 403, response.data)
    def test_owner_can_view_business_members(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        usernames = {
            member["username"]
            for member in response.data
        }
        self.assertEqual(
            usernames,
            {
                "membership_owner",
                "membership_manager",
                "membership_dispatcher",
                "membership_partner",
            },
        )
    def test_dispatcher_can_view_business_members(self):
        self.client.force_authenticate(user=self.dispatcher)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
    def test_delivery_partner_cannot_view_business_members(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 403)
    def test_non_member_cannot_view_another_business(self):
        self.client.force_authenticate(user=self.outsider)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 404)
    # --------------------------------
    # Owner membership management
    # --------------------------------
    def test_owner_can_add_delivery_partner(self):
        self.client.force_authenticate(user=self.owner)
        response = self.add_member(
            "new_business_member",
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.assertEqual(response.status_code, 201)
        membership = BusinessMembership.objects.get(
            business=self.business,
            user=self.target,
        )
        self.assertEqual(
            membership.role,
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.assertTrue(membership.is_active)
    def test_owner_can_add_manager(self):
        self.client.force_authenticate(user=self.owner)
        response = self.add_member(
            "new_business_member",
            BusinessMembership.Role.MANAGER,
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            BusinessMembership.objects.get(
                business=self.business,
                user=self.target,
            ).role,
            BusinessMembership.Role.MANAGER,
        )
    def test_owner_can_add_dispatcher_with_selected_manager(self):
        self.client.force_authenticate(user=self.owner)
        response = self.add_member(
            "new_business_member",
            BusinessMembership.Role.DISPATCHER,
            reports_to_id=self.manager_membership.id,
        )
        self.assertEqual(response.status_code, 201, response.data)
        membership = BusinessMembership.objects.get(
            business=self.business,
            user=self.target,
        )
        self.assertEqual(
            membership.role,
            BusinessMembership.Role.DISPATCHER,
        )
        self.assertEqual(
            membership.reports_to_id,
            self.manager_membership.id,
        )
        self.assertEqual(
            response.data["reports_to_username"],
            "membership_manager",
        )
    def test_owner_cannot_add_dispatcher_without_manager(self):
        self.client.force_authenticate(user=self.owner)
        response = self.add_member(
            "new_business_member",
            BusinessMembership.Role.DISPATCHER,
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(
            BusinessMembership.objects.filter(
                business=self.business,
                user=self.target,
            ).exists()
        )
    # --------------------------------
    # Manager permissions
    # --------------------------------
    def test_manager_can_add_operational_members(self):
        self.client.force_authenticate(user=self.manager)
        dispatcher_response = self.add_member(
            "new_business_member",
            BusinessMembership.Role.DISPATCHER,
        )
        dispatcher_membership = BusinessMembership.objects.get(
            business=self.business,
            user=self.target,
        )
        partner_response = self.add_member(
            "another_business_member",
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.assertEqual(dispatcher_response.status_code, 201)
        self.assertEqual(
            dispatcher_membership.reports_to_id,
            self.manager_membership.id,
        )
        self.assertEqual(partner_response.status_code, 201)
    def test_manager_cannot_assign_dispatcher_to_another_manager(self):
        other_manager = self.create_membership(
            self.target_two,
            BusinessMembership.Role.MANAGER,
        )
        self.client.force_authenticate(user=self.manager)
        response = self.add_member(
            "new_business_member",
            BusinessMembership.Role.DISPATCHER,
            reports_to_id=other_manager.id,
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(
            BusinessMembership.objects.filter(
                business=self.business,
                user=self.target,
            ).exists()
        )
    def test_manager_cannot_add_owner_or_manager(self):
        self.client.force_authenticate(user=self.manager)
        for role in [
            BusinessMembership.Role.OWNER,
            BusinessMembership.Role.MANAGER,
        ]:
            with self.subTest(role=role):
                response = self.add_member(
                    "new_business_member",
                    role,
                )
                self.assertEqual(response.status_code, 403, response.data,)
        self.assertFalse(
            BusinessMembership.objects.filter(
                business=self.business,
                user=self.target,
            ).exists()
        )
    def test_dispatcher_cannot_add_members(self):
        self.client.force_authenticate(user=self.dispatcher)
        response = self.add_member(
            "new_business_member",
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.assertEqual(response.status_code, 403)
    def test_delivery_partner_cannot_add_members(self):
        self.client.force_authenticate(user=self.partner)
        response = self.add_member(
            "new_business_member",
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.assertEqual(response.status_code, 403)
    # --------------------------------
    # Target account validation
    # --------------------------------
    def test_unknown_username_is_rejected(self):
        self.client.force_authenticate(user=self.owner)
        response = self.add_member(
            "unknown_traffic_user",
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            BusinessMembership.objects.count(),
            4,
        )
    def test_inactive_user_account_is_rejected(self):
        self.client.force_authenticate(user=self.owner)
        self.target.is_active = False
        self.target.save(update_fields=["is_active"])
        response = self.add_member(
            "new_business_member",
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.assertEqual(response.status_code, 400)
    def test_invalid_membership_role_is_rejected(self):
        self.client.force_authenticate(user=self.owner)
        response = self.add_member(
            "new_business_member",
            "super_admin",
        )
        self.assertEqual(response.status_code, 400)
    # --------------------------------
    # Existing membership handling
    # --------------------------------
    def test_duplicate_active_membership_returns_conflict(self):
        self.client.force_authenticate(user=self.owner)
        response = self.add_member(
            "membership_manager",
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            BusinessMembership.objects.filter(
                business=self.business,
                user=self.manager,
            ).count(),
            1,
        )
    def test_owner_can_reactivate_inactive_membership(self):
        self.client.force_authenticate(user=self.owner)
        inactive_membership = self.create_membership(
            self.target,
            BusinessMembership.Role.DELIVERY_PARTNER,
            is_active=False,
        )
        response = self.add_member(
            "new_business_member",
            BusinessMembership.Role.DISPATCHER,
            reports_to_id=self.manager_membership.id,
        )
        self.assertEqual(response.status_code, 200)
        inactive_membership.refresh_from_db()
        self.assertTrue(inactive_membership.is_active)
        self.assertEqual(
            inactive_membership.role,
            BusinessMembership.Role.DISPATCHER,
        )
        # Reactivation must preserve the original membership record.
        self.assertEqual(
            BusinessMembership.objects.filter(
                business=self.business,
                user=self.target,
            ).count(),
            1,
        )
    def test_manager_cannot_reactivate_inactive_owner_or_manager(self):
        self.client.force_authenticate(user=self.manager)
        inactive_owner = self.create_membership(
            self.target,
            BusinessMembership.Role.OWNER,
            is_active=False,
        )
        inactive_manager = self.create_membership(
            self.target_two,
            BusinessMembership.Role.MANAGER,
            is_active=False,
        )
        for username in [
            "new_business_member",
            "another_business_member",
        ]:
            with self.subTest(username=username):
                response = self.add_member(
                    username,
                    BusinessMembership.Role.DELIVERY_PARTNER,
                )
                self.assertEqual(response.status_code, 403)
        inactive_owner.refresh_from_db()
        inactive_manager.refresh_from_db()
        self.assertFalse(inactive_owner.is_active)
        self.assertFalse(inactive_manager.is_active)


class BusinessMembershipDetailAPITests(APITestCase):
    def setUp(self):
        self.User = get_user_model()
        self.owner = self.User.objects.create_user(
            username="patch_owner",
            password="TestPassword123!",
        )
        self.manager = self.User.objects.create_user(
            username="patch_manager",
            password="TestPassword123!",
        )
        self.dispatcher = self.User.objects.create_user(
            username="patch_dispatcher",
            password="TestPassword123!",
        )
        self.partner = self.User.objects.create_user(
            username="patch_partner",
            password="TestPassword123!",
        )
        self.outsider = self.User.objects.create_user(
            username="patch_outsider",
            password="TestPassword123!",
        )
        self.business = Business.objects.create(
            name="PATCH Test Business",
            created_by=self.owner,
        )
        self.owner_membership = self.create_membership(
            self.owner,
            BusinessMembership.Role.OWNER,
        )
        self.manager_membership = self.create_membership(
            self.manager,
            BusinessMembership.Role.MANAGER,
        )
        self.dispatcher_membership = self.create_membership(
            self.dispatcher,
            BusinessMembership.Role.DISPATCHER,
        )
        self.partner_membership = self.create_membership(
            self.partner,
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
    def create_membership(self, user, role):
        return BusinessMembership.objects.create(
            business=self.business,
            user=user,
            role=role,
        )
    def patch_member(self, membership, payload):
        url = reverse(
            "business-membership-detail",
            kwargs={
                "business_id": self.business.id,
                "membership_id": membership.id,
            },
        )
        return self.client.patch(
            url,
            payload,
            format="json",
        )
    # --------------------------------
    # Authentication and isolation
    # --------------------------------
    def test_unauthenticated_user_cannot_update_membership(self):
        response = self.patch_member(
            self.partner_membership,
            {"is_active": False},
        )
        self.assertEqual(response.status_code, 403)
    def test_non_member_cannot_update_business_membership(self):
        self.client.force_authenticate(user=self.outsider)
        response = self.patch_member(
            self.partner_membership,
            {"is_active": False},
        )
        self.assertEqual(response.status_code, 404)
    def test_membership_from_another_business_is_not_accessible(self):
        self.client.force_authenticate(user=self.owner)
        another_business = Business.objects.create(
            name="Another PATCH Business",
        )
        foreign_membership = BusinessMembership.objects.create(
            business=another_business,
            user=self.outsider,
            role=BusinessMembership.Role.DELIVERY_PARTNER,
        )
        response = self.patch_member(
            foreign_membership,
            {"is_active": False},
        )
        self.assertEqual(response.status_code, 404)
        foreign_membership.refresh_from_db()
        self.assertTrue(foreign_membership.is_active)
    # --------------------------------
    # Owner permissions
    # --------------------------------
    def test_owner_can_change_operational_member_role(self):
        self.client.force_authenticate(user=self.owner)
        response = self.patch_member(
            self.partner_membership,
            {
                "role": BusinessMembership.Role.DISPATCHER,
                "reports_to_id": self.manager_membership.id,
            },
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.partner_membership.refresh_from_db()
        self.assertEqual(
            self.partner_membership.role,
            BusinessMembership.Role.DISPATCHER,
        )
        self.assertEqual(
            self.partner_membership.reports_to_id,
            self.manager_membership.id,
        )
    def test_owner_can_reassign_dispatcher_to_another_manager(self):
        second_manager = self.User.objects.create_user(
            username="second_patch_manager",
            password="TestPassword123!",
        )
        second_manager_membership = self.create_membership(
            second_manager,
            BusinessMembership.Role.MANAGER,
        )
        self.dispatcher_membership.reports_to = self.manager_membership
        self.dispatcher_membership.save(update_fields=["reports_to"])
        self.client.force_authenticate(user=self.owner)
        response = self.patch_member(
            self.dispatcher_membership,
            {
                "reports_to_id": second_manager_membership.id,
            },
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.dispatcher_membership.refresh_from_db()
        self.assertEqual(
            self.dispatcher_membership.reports_to_id,
            second_manager_membership.id,
        )
        self.assertEqual(
            response.data["reports_to_username"],
            "second_patch_manager",
        )
    def test_owner_can_deactivate_membership(self):
        self.client.force_authenticate(user=self.owner)
        response = self.patch_member(
            self.partner_membership,
            {"is_active": False},
        )
        self.assertEqual(response.status_code, 200)
        self.partner_membership.refresh_from_db()
        self.assertFalse(self.partner_membership.is_active)
        # Membership history must be preserved.
        self.assertTrue(
            BusinessMembership.objects.filter(
                id=self.partner_membership.id
            ).exists()
        )
    def test_owner_can_reactivate_inactive_membership(self):
        self.client.force_authenticate(user=self.owner)
        self.partner_membership.is_active = False
        self.partner_membership.save(update_fields=["is_active"])
        response = self.patch_member(
            self.partner_membership,
            {"is_active": True},
        )
        self.assertEqual(response.status_code, 200)
        self.partner_membership.refresh_from_db()
        self.assertTrue(self.partner_membership.is_active)
    def test_owner_can_demote_an_owner_when_another_active_owner_exists(self):
        self.client.force_authenticate(user=self.owner)
        another_owner = self.User.objects.create_user(
            username="second_patch_owner",
            password="TestPassword123!",
        )
        another_owner_membership = self.create_membership(
            another_owner,
            BusinessMembership.Role.OWNER,
        )
        response = self.patch_member(
            another_owner_membership,
            {"role": BusinessMembership.Role.MANAGER},
        )
        self.assertEqual(response.status_code, 200)
        another_owner_membership.refresh_from_db()
        self.assertEqual(
            another_owner_membership.role,
            BusinessMembership.Role.MANAGER,
        )
        self.assertEqual(
            BusinessMembership.objects.filter(
                business=self.business,
                role=BusinessMembership.Role.OWNER,
                is_active=True,
            ).count(),
            1,
        )
    def test_owner_cannot_deactivate_or_demote_manager_with_dispatchers(self):
        self.dispatcher_membership.reports_to = self.manager_membership
        self.dispatcher_membership.save(update_fields=["reports_to"])
        self.client.force_authenticate(user=self.owner)
        payloads = [
            {"is_active": False},
            {"role": BusinessMembership.Role.DELIVERY_PARTNER},
        ]
        for payload in payloads:
            with self.subTest(payload=payload):
                response = self.patch_member(
                    self.manager_membership,
                    payload,
                )
                self.assertEqual(response.status_code, 400)
        self.manager_membership.refresh_from_db()
        self.dispatcher_membership.refresh_from_db()
        self.assertTrue(self.manager_membership.is_active)
        self.assertEqual(
            self.manager_membership.role,
            BusinessMembership.Role.MANAGER,
        )
        self.assertEqual(
            self.dispatcher_membership.reports_to_id,
            self.manager_membership.id,
        )
    def test_owner_can_deactivate_dispatcher_and_clear_manager_assignment(self):
        self.dispatcher_membership.reports_to = self.manager_membership
        self.dispatcher_membership.save(update_fields=["reports_to"])
        self.client.force_authenticate(user=self.owner)
        response = self.patch_member(
            self.dispatcher_membership,
            {"is_active": False},
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.dispatcher_membership.refresh_from_db()
        self.assertFalse(self.dispatcher_membership.is_active)
        self.assertIsNone(
            self.dispatcher_membership.reports_to_id,
        )
    def test_owner_can_convert_dispatcher_to_delivery_partner(self):
        self.dispatcher_membership.reports_to = self.manager_membership
        self.dispatcher_membership.save(update_fields=["reports_to"])
        self.client.force_authenticate(user=self.owner)
        response = self.patch_member(
            self.dispatcher_membership,
            {
                "role": BusinessMembership.Role.DELIVERY_PARTNER,
            },
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.dispatcher_membership.refresh_from_db()
        self.assertEqual(
            self.dispatcher_membership.role,
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.assertIsNone(
            self.dispatcher_membership.reports_to_id,
        )
    # --------------------------------
    # Manager permissions
    # --------------------------------

    def test_manager_can_change_operational_member_role(self):
        self.client.force_authenticate(user=self.manager)
        response = self.patch_member(
            self.partner_membership,
            {"role": BusinessMembership.Role.DISPATCHER},
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.partner_membership.refresh_from_db()
        self.assertEqual(
            self.partner_membership.role,
            BusinessMembership.Role.DISPATCHER,
        )
        self.assertEqual(
            self.partner_membership.reports_to_id,
            self.manager_membership.id,
        )

    def test_manager_can_deactivate_operational_member(self):
        self.client.force_authenticate(user=self.manager)

        response = self.patch_member(
            self.partner_membership,
            {"is_active": False},
        )

        self.assertEqual(response.status_code, 200)

        self.partner_membership.refresh_from_db()

        self.assertFalse(self.partner_membership.is_active)

    def test_manager_can_reactivate_operational_member(self):
        self.client.force_authenticate(user=self.manager)

        self.partner_membership.is_active = False
        self.partner_membership.save(update_fields=["is_active"])

        response = self.patch_member(
            self.partner_membership,
            {"is_active": True},
        )

        self.assertEqual(response.status_code, 200)

        self.partner_membership.refresh_from_db()

        self.assertTrue(self.partner_membership.is_active)

    def test_manager_cannot_modify_owner_or_manager_memberships(self):
        self.client.force_authenticate(user=self.manager)

        for membership in [
            self.owner_membership,
            self.manager_membership,
        ]:
            with self.subTest(
                membership_role=membership.role
            ):
                response = self.patch_member(
                    membership,
                    {"is_active": False},
                )

                self.assertEqual(response.status_code, 403)

    def test_manager_cannot_assign_owner_or_manager_roles(self):
        self.client.force_authenticate(user=self.manager)

        for role in [
            BusinessMembership.Role.OWNER,
            BusinessMembership.Role.MANAGER,
        ]:
            with self.subTest(role=role):
                response = self.patch_member(
                    self.partner_membership,
                    {"role": role},
                )

                self.assertEqual(response.status_code, 403)

        self.partner_membership.refresh_from_db()

        self.assertEqual(
            self.partner_membership.role,
            BusinessMembership.Role.DELIVERY_PARTNER,
        )

    def test_manager_cannot_modify_another_managers_dispatcher(self):
        second_manager = self.User.objects.create_user(
            username="second_patch_manager",
            password="TestPassword123!",
        )
        second_manager_membership = self.create_membership(
            second_manager,
            BusinessMembership.Role.MANAGER,
        )
        self.dispatcher_membership.reports_to = second_manager_membership
        self.dispatcher_membership.save(update_fields=["reports_to"])
        self.client.force_authenticate(user=self.manager)
        response = self.patch_member(
            self.dispatcher_membership,
            {"is_active": False},
        )
        self.assertEqual(response.status_code, 403)
        self.dispatcher_membership.refresh_from_db()
        self.assertTrue(self.dispatcher_membership.is_active)
        self.assertEqual(
            self.dispatcher_membership.reports_to_id,
            second_manager_membership.id,
        )

    def test_manager_cannot_assign_dispatcher_to_another_manager(self):
        second_manager = self.User.objects.create_user(
            username="third_patch_manager",
            password="TestPassword123!",
        )
        second_manager_membership = self.create_membership(
            second_manager,
            BusinessMembership.Role.MANAGER,
        )
        self.client.force_authenticate(user=self.manager)
        response = self.patch_member(
            self.partner_membership,
            {
                "role": BusinessMembership.Role.DISPATCHER,
                "reports_to_id": second_manager_membership.id,
            },
        )
        self.assertEqual(response.status_code, 403)
        self.partner_membership.refresh_from_db()
        self.assertEqual(
            self.partner_membership.role,
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.assertIsNone(
            self.partner_membership.reports_to_id,
        )
    def test_manager_can_deactivate_and_reactivate_own_dispatcher(self):
        self.dispatcher_membership.reports_to = self.manager_membership
        self.dispatcher_membership.save(update_fields=["reports_to"])
        self.client.force_authenticate(user=self.manager)
        deactivate_response = self.patch_member(
            self.dispatcher_membership,
            {"is_active": False},
        )
        self.assertEqual(
            deactivate_response.status_code,
            200,
            deactivate_response.data,
        )
        self.dispatcher_membership.refresh_from_db()
        self.assertFalse(self.dispatcher_membership.is_active)
        self.assertIsNone(self.dispatcher_membership.reports_to_id)
        reactivate_response = self.patch_member(
            self.dispatcher_membership,
            {"is_active": True},
        )
        self.assertEqual(
            reactivate_response.status_code,
            200,
            reactivate_response.data,
        )
        self.dispatcher_membership.refresh_from_db()
        self.assertTrue(self.dispatcher_membership.is_active)
        self.assertEqual(
            self.dispatcher_membership.reports_to_id,
            self.manager_membership.id,
        )

    # --------------------------------
    # Other roles
    # --------------------------------

    def test_dispatcher_cannot_update_membership(self):
        self.client.force_authenticate(user=self.dispatcher)

        response = self.patch_member(
            self.partner_membership,
            {"is_active": False},
        )

        self.assertEqual(response.status_code, 403)

    def test_delivery_partner_cannot_update_membership(self):
        self.client.force_authenticate(user=self.partner)

        response = self.patch_member(
            self.dispatcher_membership,
            {"is_active": False},
        )

        self.assertEqual(response.status_code, 403)

    # --------------------------------
    # Last active Owner protection
    # --------------------------------

    def test_owner_cannot_demote_last_active_owner(self):
        self.client.force_authenticate(user=self.owner)

        response = self.patch_member(
            self.owner_membership,
            {"role": BusinessMembership.Role.MANAGER},
        )

        self.assertEqual(response.status_code, 403)

        self.owner_membership.refresh_from_db()

        self.assertEqual(
            self.owner_membership.role,
            BusinessMembership.Role.OWNER,
        )

        self.assertTrue(self.owner_membership.is_active)

    def test_owner_cannot_deactivate_last_active_owner(self):
        self.client.force_authenticate(user=self.owner)

        response = self.patch_member(
            self.owner_membership,
            {"is_active": False},
        )

        self.assertEqual(response.status_code, 403)

        self.owner_membership.refresh_from_db()

        self.assertTrue(self.owner_membership.is_active)

    # --------------------------------
    # Input validation
    # --------------------------------

    def test_invalid_role_is_rejected(self):
        self.client.force_authenticate(user=self.owner)

        response = self.patch_member(
            self.partner_membership,
            {"role": "super_admin"},
        )

        self.assertEqual(response.status_code, 400)

    def test_empty_patch_request_is_rejected(self):
        self.client.force_authenticate(user=self.owner)

        response = self.patch_member(
            self.partner_membership,
            {},
        )

        self.assertEqual(response.status_code, 400)

class OperationalAreaAPITests(APITestCase):
    def setUp(self):
        self.User = get_user_model()
        self.owner = self.User.objects.create_user(
            username="area_owner",
            password="TestPassword123!",
        )
        self.manager = self.User.objects.create_user(
            username="area_manager",
            password="TestPassword123!",
        )
        self.dispatcher = self.User.objects.create_user(
            username="area_dispatcher",
            password="TestPassword123!",
        )
        self.partner = self.User.objects.create_user(
            username="area_partner",
            password="TestPassword123!",
        )
        self.business = Business.objects.create(
            name="Operational Area Test Business",
            created_by=self.owner,
        )
        self.owner_membership = self.create_membership(
            self.owner,
            BusinessMembership.Role.OWNER,
        )
        self.manager_membership = self.create_membership(
            self.manager,
            BusinessMembership.Role.MANAGER,
        )
        self.dispatcher_membership = self.create_membership(
            self.dispatcher,
            BusinessMembership.Role.DISPATCHER,
        )
        self.partner_membership = self.create_membership(
            self.partner,
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.list_url = reverse(
            "operational-area-list-create",
            kwargs={"business_id": self.business.id},
        )
        self.area = self.create_area()
        self.area_url = self.detail_url(self.area)
    def create_membership(self, user, role, is_active=True):
        return BusinessMembership.objects.create(
            business=self.business,
            user=user,
            role=role,
            is_active=is_active,
        )
    def create_area(self, business=None, **overrides):
        data = {
            "business": business or self.business,
            "name": "Panvel Central",
            "location_name": "Panvel, Maharashtra",
            "latitude": "18.989166",
            "longitude": "73.121222",
            "radius_km": "3.00",
            "created_by": self.owner,
        }
        data.update(overrides)
        return OperationalArea.objects.create(**data)
    def area_payload(self, **overrides):
        data = {
            "name": "Kharghar Central",
            "location_name": "Kharghar, Maharashtra",
            "latitude": "19.047300",
            "longitude": "73.069900",
            "radius_km": "2.50",
        }
        data.update(overrides)
        return data
    def detail_url(self, area):
        return reverse(
            "operational-area-detail",
            kwargs={
                "business_id": self.business.id,
                "area_id": area.id,
            },
        )
    # --------------------------------
    # Authentication and access control
    # --------------------------------
    def test_unauthenticated_user_cannot_list_areas(self):
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 403)
    def test_owner_can_list_operational_areas(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["id"], self.area.id)
    def test_manager_can_list_operational_areas(self):
        self.client.force_authenticate(user=self.manager)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
    def test_dispatcher_can_list_operational_areas(self):
        self.client.force_authenticate(user=self.dispatcher)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
    def test_delivery_partner_cannot_list_operational_areas(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 403)
    # --------------------------------
    # Business isolation
    # --------------------------------
    def test_user_without_business_membership_cannot_list_areas(self):
        outsider = self.User.objects.create_user(
            username="area_outsider",
            password="TestPassword123!",
        )
        self.client.force_authenticate(user=outsider)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 404)
    def test_list_only_returns_areas_from_requested_business(self):
        another_business = Business.objects.create(
            name="Another Operational Business",
        )
        self.create_area(
            business=another_business,
            name="Other Business Area",
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["id"], self.area.id)
    # --------------------------------
    # Operational area creation
    # --------------------------------
    def test_owner_can_create_operational_area(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.area_payload(),
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        area = OperationalArea.objects.get(
            id=response.data["id"]
        )
        self.assertEqual(area.business, self.business)
        self.assertEqual(area.created_by, self.owner)
        self.assertEqual(area.name, "Kharghar Central")
        self.assertEqual(area.radius_km, Decimal("2.50"))
        self.assertTrue(area.is_active)
    def test_manager_can_create_operational_area(self):
        self.client.force_authenticate(user=self.manager)
        response = self.client.post(
            self.list_url,
            self.area_payload(),
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        area = OperationalArea.objects.get(
            id=response.data["id"]
        )
        self.assertEqual(area.business, self.business)
        self.assertEqual(area.created_by, self.manager)
    def test_dispatcher_cannot_create_operational_area(self):
        self.client.force_authenticate(user=self.dispatcher)
        response = self.client.post(
            self.list_url,
            self.area_payload(),
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            OperationalArea.objects.filter(
                business=self.business
            ).count(),
            1,
        )
    def test_delivery_partner_cannot_create_operational_area(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.post(
            self.list_url,
            self.area_payload(),
            format="json",
        )
        self.assertEqual(response.status_code, 403)
    def test_duplicate_area_name_is_rejected(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.area_payload(name="Panvel Central"),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("name", response.data)
    # --------------------------------
    # Input validation
    # --------------------------------
    def test_invalid_latitude_is_rejected(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.area_payload(latitude="91.000000"),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
    def test_invalid_radius_is_rejected(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.area_payload(radius_km="0.05"),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
    # --------------------------------
    # Server-controlled fields
    # --------------------------------
    def test_client_cannot_assign_area_to_another_business(self):
        another_business = Business.objects.create(
            name="Another Operational Business",
        )
        outsider = self.User.objects.create_user(
            username="area_creation_outsider",
            password="TestPassword123!",
        )
        self.client.force_authenticate(user=self.owner)
        payload = self.area_payload()
        payload["business"] = another_business.id
        payload["created_by"] = outsider.id
        response = self.client.post(
            self.list_url,
            payload,
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        area = OperationalArea.objects.get(
            id=response.data["id"]
        )
        self.assertEqual(area.business, self.business)
        self.assertEqual(area.created_by, self.owner)
    # --------------------------------
    # Individual area retrieval
    # --------------------------------
    def test_owner_can_retrieve_operational_area(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.area_url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["id"], self.area.id)
        self.assertEqual(response.data["name"], "Panvel Central")
    def test_manager_can_retrieve_operational_area(self):
        self.client.force_authenticate(user=self.manager)
        response = self.client.get(self.area_url)
        self.assertEqual(response.status_code, 200)
    def test_dispatcher_can_retrieve_operational_area(self):
        self.client.force_authenticate(user=self.dispatcher)
        response = self.client.get(self.area_url)
        self.assertEqual(response.status_code, 200)
    def test_delivery_partner_cannot_retrieve_operational_area(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.get(self.area_url)
        self.assertEqual(response.status_code, 403)
    def test_unauthenticated_user_cannot_retrieve_operational_area(self):
        response = self.client.get(self.area_url)
        self.assertEqual(response.status_code, 403)
    def test_user_without_membership_cannot_retrieve_operational_area(self):
        outsider = self.User.objects.create_user(
            username="area_detail_outsider",
            password="TestPassword123!",
        )
        self.client.force_authenticate(user=outsider)
        response = self.client.get(self.area_url)
        self.assertEqual(response.status_code, 404)
    def test_user_cannot_retrieve_another_business_area(self):
        another_business = Business.objects.create(
            name="Foreign Area Business",
        )
        foreign_area = self.create_area(
            business=another_business,
            name="Foreign Area",
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.detail_url(foreign_area))
        self.assertEqual(response.status_code, 404)
    # --------------------------------
    # Operational area updates
    # --------------------------------
    def test_owner_can_update_operational_area(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.patch(
            self.area_url,
            {
                "name": "Updated Panvel Central",
                "location_name": "New Panvel, Maharashtra",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.area.refresh_from_db()
        self.assertEqual(self.area.name, "Updated Panvel Central")
        self.assertEqual(
            self.area.location_name,
            "New Panvel, Maharashtra",
        )
    def test_manager_can_update_operational_area(self):
        self.client.force_authenticate(user=self.manager)
        response = self.client.patch(
            self.area_url,
            {"radius_km": "5.00"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.area.refresh_from_db()
        self.assertEqual(self.area.radius_km, Decimal("5.00"))
    def test_dispatcher_cannot_update_operational_area(self):
        self.client.force_authenticate(user=self.dispatcher)
        response = self.client.patch(
            self.area_url,
            {"name": "Unauthorized Update"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.area.refresh_from_db()
        self.assertEqual(self.area.name, "Panvel Central")
    def test_delivery_partner_cannot_update_operational_area(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.patch(
            self.area_url,
            {"name": "Unauthorized Update"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
    def test_unauthenticated_user_cannot_update_operational_area(self):
        response = self.client.patch(
            self.area_url,
            {"name": "Unauthorized Update"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
    def test_duplicate_area_name_is_rejected_during_update(self):
        self.create_area(name="Kharghar Central")
        self.client.force_authenticate(user=self.owner)
        response = self.client.patch(
            self.area_url,
            {"name": "Kharghar Central"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("name", response.data)
        self.area.refresh_from_db()
        self.assertEqual(self.area.name, "Panvel Central")
    # --------------------------------
    # Update input validation
    # --------------------------------
    def test_invalid_coordinates_are_rejected_during_update(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.patch(
            self.area_url,
            {"latitude": "91.000000"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.area.refresh_from_db()
        self.assertEqual(
            self.area.latitude,
            Decimal("18.989166"),
        )
    def test_invalid_radius_is_rejected_during_update(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.patch(
            self.area_url,
            {"radius_km": "150.00"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.area.refresh_from_db()
        self.assertEqual(self.area.radius_km, Decimal("3.00"))
    def test_empty_patch_request_is_rejected(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.patch(
            self.area_url,
            {},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
    # --------------------------------
    # Activation and deactivation
    # --------------------------------
    def test_owner_can_deactivate_operational_area(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.patch(
            self.area_url,
            {"is_active": False},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.area.refresh_from_db()
        self.assertFalse(self.area.is_active)
        # Deactivation must not delete the record.
        self.assertTrue(
            OperationalArea.objects.filter(
                id=self.area.id
            ).exists()
        )
    def test_owner_can_reactivate_operational_area(self):
        self.area.is_active = False
        self.area.save(update_fields=["is_active"])
        self.client.force_authenticate(user=self.owner)
        response = self.client.patch(
            self.area_url,
            {"is_active": True},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.area.refresh_from_db()
        self.assertTrue(self.area.is_active)
    # --------------------------------
    # Business isolation
    # --------------------------------
    def test_user_cannot_update_another_business_area(self):
        another_business = Business.objects.create(
            name="Foreign Update Business",
        )
        foreign_area = self.create_area(
            business=another_business,
            name="Foreign Area",
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.patch(
            self.detail_url(foreign_area),
            {"name": "Unauthorized Change"},
            format="json",
        )
        self.assertEqual(response.status_code, 404)
        foreign_area.refresh_from_db()
        self.assertEqual(foreign_area.name, "Foreign Area")

class DeliveryTripAPITests(APITestCase):
    def setUp(self):
        self.User = get_user_model()
        # Create business users.
        self.owner = self.User.objects.create_user(
            username="trip_owner",
            password="TestPassword123!",
        )
        self.manager = self.User.objects.create_user(
            username="trip_manager",
            password="TestPassword123!",
        )
        self.dispatcher = self.User.objects.create_user(
            username="trip_dispatcher",
            password="TestPassword123!",
        )
        self.partner = self.User.objects.create_user(
            username="trip_partner",
            password="TestPassword123!",
        )
        self.partner_two = self.User.objects.create_user(
            username="trip_partner_two",
            password="TestPassword123!",
        )
        self.outsider = self.User.objects.create_user(
            username="trip_outsider",
            password="TestPassword123!",
        )
        # Create business workspace.
        self.business = Business.objects.create(
            name="Delivery Trip Test Business",
            created_by=self.owner,
        )
        # Create business memberships.
        self.owner_membership = self.create_membership(
            self.owner,
            BusinessMembership.Role.OWNER,
        )
        self.manager_membership = self.create_membership(
            self.manager,
            BusinessMembership.Role.MANAGER,
        )
        self.dispatcher_membership = self.create_membership(
            self.dispatcher,
            BusinessMembership.Role.DISPATCHER,
        )
        self.partner_membership = self.create_membership(
            self.partner,
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.partner_two_membership = self.create_membership(
            self.partner_two,
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        # Create operational areas.
        self.origin_area = self.create_area(
            name="Panvel Central",
        )
        self.destination_area = self.create_area(
            name="Kharghar Central",
        )
        self.list_url = reverse(
            "delivery-trip-list-create",
            kwargs={"business_id": self.business.id},
        )
        self.analytics_url = reverse(
            "delivery-trip-analytics",
            kwargs={"business_id": self.business.id},
        )
        # Create existing trips for list and filtering tests.
        now = timezone.now()
        first_started = now - timedelta(days=2)
        self.partner_trip = self.create_trip(
            delivery_partner=self.partner,
            started_at=first_started,
            completed_at=first_started + timedelta(minutes=30),
        )
        second_started = now - timedelta(days=1)
        self.partner_two_trip = self.create_trip(
            delivery_partner=self.partner_two,
            started_at=second_started,
            completed_at=second_started + timedelta(minutes=40),
        )
    def create_membership(
        self,
        user,
        role,
        is_active=True,
        business=None,
    ):
        return BusinessMembership.objects.create(
            business=business or self.business,
            user=user,
            role=role,
            is_active=is_active,
        )
    def create_area(
        self,
        business=None,
        name="Test Operational Area",
        created_by=None,
        **overrides,
    ):
        area_business = business or self.business
        data = {
            "business": area_business,
            "name": name,
            "location_name": "Panvel, Maharashtra",
            "latitude": "18.989166",
            "longitude": "73.121222",
            "radius_km": "3.00",
            "created_by": created_by or self.owner,
        }
        data.update(overrides)
        return OperationalArea.objects.create(**data)
    def create_trip(self, **overrides):
        started_at = timezone.now() - timedelta(minutes=45)
        data = {
            "business": self.business,
            "delivery_partner": self.partner,
            "recorded_by": self.owner,
            "origin_location": "Panvel Central",
            "origin_latitude": "18.989166",
            "origin_longitude": "73.121222",
            "destination_location": "Kharghar",
            "destination_latitude": "19.047300",
            "destination_longitude": "73.069900",
            "started_at": started_at,
            "completed_at": started_at + timedelta(minutes=30),
            "distance_km": "5.50",
            "notes": "Test delivery journey.",
        }
        data.update(overrides)
        trip = DeliveryTrip(**data)
        trip.full_clean()
        trip.save()
        return trip
    def trip_payload(self, **overrides):
        now = timezone.now()
        data = {
            "delivery_partner_username": self.partner.username,
            "origin_area": self.origin_area.id,
            "destination_area": self.destination_area.id,
            "origin_location": "Panvel Central",
            "origin_latitude": "18.989166",
            "origin_longitude": "73.121222",
            "destination_location": "Kharghar",
            "destination_latitude": "19.047300",
            "destination_longitude": "73.069900",
            "started_at": (
                now - timedelta(minutes=45)
            ).isoformat(),
            "completed_at": (
                now - timedelta(minutes=10)
            ).isoformat(),
            "distance_km": "5.50",
            "notes": "Test delivery journey.",
        }
        data.update(overrides)
        return data
    def detail_url(self, trip, business=None):
        return reverse(
            "delivery-trip-detail",
            kwargs={
                "business_id": (business or self.business).id,
                "trip_id": trip.id,
            },
        )
    def completion_url(self, trip, business=None):
        return reverse(
            "delivery-trip-complete",
            kwargs={
                "business_id": (business or self.business).id,
                "trip_id": trip.id,
            },
        )
    def get_list_results(self, response):
        """
        Support both paginated and non-paginated list responses.
        """
        if isinstance(response.data, dict):
            return response.data.get("results", [])
        return response.data
    # --------------------------------
    # Authentication and permissions
    # --------------------------------
    def test_unauthenticated_user_cannot_list_trips(self):
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 403)
    def test_owner_can_list_delivery_trips(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(self.get_list_results(response)), 2)
    def test_manager_can_list_delivery_trips(self):
        self.client.force_authenticate(user=self.manager)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
    def test_dispatcher_can_list_delivery_trips(self):
        self.client.force_authenticate(user=self.dispatcher)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
    def test_delivery_partner_can_list_only_own_trips(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
        results = self.get_list_results(response)
        self.assertEqual(len(results), 1)
        self.assertEqual(
            results[0]["id"],
            self.partner_trip.id,
        )
    def test_user_without_business_membership_cannot_list_trips(self):
        self.client.force_authenticate(user=self.outsider)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 404)
    def test_inactive_member_cannot_list_trips(self):
        self.owner_membership.is_active = False
        self.owner_membership.save(update_fields=["is_active"])
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 404)
    # --------------------------------
    # Delivery trip creation
    # --------------------------------
    def test_owner_can_create_delivery_trip(self):
        another_business = Business.objects.create(
            name="Another Business",
            created_by=self.outsider,
        )
        payload = self.trip_payload()
        # The client must not control these fields.
        payload["business"] = another_business.id
        payload["recorded_by"] = self.outsider.id
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            payload,
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        trip = DeliveryTrip.objects.get(id=response.data["id"])
        self.assertEqual(trip.business, self.business)
        self.assertEqual(trip.recorded_by, self.owner)
        self.assertEqual(trip.delivery_partner, self.partner)
        self.assertEqual(
            response.data["business_name"],
            self.business.name,
        )
        self.assertEqual(
            response.data["delivery_partner_username"],
            self.partner.username,
        )
    def test_manager_and_dispatcher_can_create_delivery_trips(self):
        for user in (self.manager, self.dispatcher):
            with self.subTest(role=user.username):
                self.client.force_authenticate(user=user)
                response = self.client.post(
                    self.list_url,
                    self.trip_payload(),
                    format="json",
                )
                self.assertEqual(
                    response.status_code,
                    201,
                    response.data,
                )
                trip = DeliveryTrip.objects.get(
                    id=response.data["id"]
                )
                self.assertEqual(trip.recorded_by, user)
    def test_delivery_partner_can_record_own_trip(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(
                delivery_partner_username=self.partner.username,
                completed_at=None,
                distance_km=None,
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        trip = DeliveryTrip.objects.get(id=response.data["id"])
        self.assertEqual(trip.delivery_partner, self.partner)
        self.assertEqual(trip.recorded_by, self.partner)
        self.assertIsNone(trip.completed_at)
    def test_delivery_partner_cannot_create_completed_trip(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(),
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            DeliveryTrip.objects.filter(business=self.business).count(),
            2,
        )
    def test_delivery_partner_cannot_record_another_partners_trip(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(
                delivery_partner_username=self.partner_two.username,
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 403)
    def test_inactive_delivery_partner_cannot_receive_new_trip(self):
        self.partner_membership.is_active = False
        self.partner_membership.save(update_fields=["is_active"])
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
    def test_user_with_non_partner_role_cannot_be_selected(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(
                delivery_partner_username=self.manager.username,
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
    def test_trip_can_reference_active_areas_in_same_business(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(),
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        trip = DeliveryTrip.objects.get(id=response.data["id"])
        self.assertEqual(trip.origin_area, self.origin_area)
        self.assertEqual(
            trip.destination_area,
            self.destination_area,
        )
    def test_trip_cannot_reference_area_from_another_business(self):
        another_business = Business.objects.create(
            name="External Business",
            created_by=self.outsider,
        )
        external_area = self.create_area(
            business=another_business,
            name="External Area",
            created_by=self.outsider,
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(
                origin_area=external_area.id,
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
    def test_trip_cannot_reference_inactive_operational_area(self):
        self.origin_area.is_active = False
        self.origin_area.save(update_fields=["is_active"])
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(
                origin_area=self.origin_area.id,
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
    # --------------------------------
    # Input validation
    # --------------------------------
    def test_trip_rejects_invalid_origin_coordinates(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(
                origin_latitude="91.000000",
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
    def test_trip_rejects_completion_before_start(self):
        now = timezone.now()
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(
                started_at=now.isoformat(),
                completed_at=(
                    now - timedelta(minutes=10)
                ).isoformat(),
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
    def test_trip_rejects_future_starting_time(self):
        future_start = timezone.now() + timedelta(minutes=30)
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(
                started_at=future_start.isoformat(),
                completed_at=None,
                distance_km=None,
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            DeliveryTrip.objects.filter(
                business=self.business
            ).count(),
            2,
        )
    def test_trip_rejects_future_completion_time(self):
        now = timezone.now()
        future_completion = now + timedelta(minutes=30)
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            self.trip_payload(
                started_at=(
                    now - timedelta(minutes=30)
                ).isoformat(),
                completed_at=future_completion.isoformat(),
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            DeliveryTrip.objects.filter(business=self.business).count(),
            2,
        )
    # --------------------------------
    # Delivery trip filtering
    # --------------------------------
    def test_owner_can_filter_trips_by_delivery_partner(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(
            self.list_url,
            {
                "delivery_partner_username": self.partner.username,
            },
        )
        self.assertEqual(response.status_code, 200)
        results = self.get_list_results(response)
        self.assertEqual(len(results), 1)
        self.assertEqual(
            results[0]["delivery_partner_username"],
            self.partner.username,
        )
    def test_delivery_partner_cannot_view_another_partners_trips_using_filter(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.get(
            self.list_url,
            {
                "delivery_partner_username": self.partner_two.username,
            },
        )
        self.assertEqual(response.status_code, 200)
        results = self.get_list_results(response)
        self.assertEqual(len(results), 0)
    def test_owner_can_filter_trips_by_start_date(self):
        now = timezone.now()
        started_at = now - timedelta(minutes=15)
        self.create_trip(
            delivery_partner=self.partner,
            started_at=started_at,
            completed_at=started_at + timedelta(minutes=20),
        )
        target_date = timezone.localdate(started_at).isoformat()
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(
            self.list_url,
            {
                "date_from": target_date,
                "date_to": target_date,
            },
        )
        self.assertEqual(response.status_code, 200)
        results = self.get_list_results(response)
        self.assertEqual(len(results), 1)
    def test_invalid_date_filter_returns_400(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(
            self.list_url,
            {"date_from": "invalid-date"},
        )
        self.assertEqual(response.status_code, 400)
    def test_reversed_date_range_returns_400(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(
            self.list_url,
            {
                "date_from": "2026-11-25",
                "date_to": "2026-11-01",
            },
        )
        self.assertEqual(response.status_code, 400)
    # --------------------------------
    # Individual trip retrieval
    # --------------------------------
    def test_owner_can_retrieve_any_business_trip(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(
            self.detail_url(self.partner_two_trip),
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["id"],
            self.partner_two_trip.id,
        )
    def test_delivery_partner_can_retrieve_own_trip(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.get(
            self.detail_url(self.partner_trip),
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["id"],
            self.partner_trip.id,
        )
    def test_delivery_partner_cannot_retrieve_another_partners_trip(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.get(
            self.detail_url(self.partner_two_trip),
        )
        self.assertEqual(response.status_code, 404)
    def test_user_cannot_retrieve_trip_from_another_business(self):
        another_business = Business.objects.create(
            name="Another Delivery Business",
            created_by=self.outsider,
        )

        # Give the delivery partner an active membership
        # in the second business.
        self.create_membership(
            self.partner,
            BusinessMembership.Role.DELIVERY_PARTNER,
            business=another_business,
        )

        # The person recording the trip must also be
        # an active member of the second business.
        self.create_membership(
            self.outsider,
            BusinessMembership.Role.DISPATCHER,
            business=another_business,
        )

        external_trip = self.create_trip(
            business=another_business,
            delivery_partner=self.partner,
            recorded_by=self.outsider,
        )

        # The original business owner must not retrieve
        # a trip belonging to another business.
        self.client.force_authenticate(user=self.owner)

        response = self.client.get(
            self.detail_url(external_trip),
        )

        self.assertEqual(response.status_code, 404)
    def test_user_without_business_membership_cannot_retrieve_trip(self):
        self.client.force_authenticate(user=self.outsider)
        response = self.client.get(
            self.detail_url(self.partner_trip),
        )
        self.assertEqual(response.status_code, 404)
    # --------------------------------
    # Delivery trip analytics
    def test_owner_can_view_delivery_trip_analytics(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.analytics_url)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertIn("summary", response.data)
        self.assertIn("daily_trends", response.data)
        self.assertIn("partner_performance", response.data)
    def test_analytics_summary_calculates_correct_metrics(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.analytics_url)
        self.assertEqual(response.status_code, 200, response.data)
        summary = response.data["summary"]
        self.assertEqual(summary["total_trips"], 2)
        self.assertEqual(summary["completed_trips"], 2)
        self.assertEqual(summary["in_progress_trips"], 0)
        self.assertEqual(summary["completion_rate"], 100.00)
        self.assertEqual(
            summary["total_recorded_distance_km"],
            11.0,
        )
        self.assertEqual(
            summary["average_recorded_distance_km"],
            5.5,
        )
        self.assertEqual(
            summary["average_duration_seconds"],
            2100,
        )
    def test_analytics_include_in_progress_trips(self):
        started_at = timezone.now() - timedelta(minutes=20)
        self.create_trip(
            delivery_partner=self.partner,
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.analytics_url)
        self.assertEqual(response.status_code, 200, response.data)
        summary = response.data["summary"]
        self.assertEqual(summary["total_trips"], 3)
        self.assertEqual(summary["completed_trips"], 2)
        self.assertEqual(summary["in_progress_trips"], 1)
        self.assertAlmostEqual(
            summary["completion_rate"],
            66.67,
            places=2,
        )
    def test_analytics_calculate_daily_trip_trends(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.analytics_url)
        self.assertEqual(response.status_code, 200, response.data)
        daily_trends = response.data["daily_trends"]
        self.assertEqual(len(daily_trends), 2)
        daily_dates = {
            row["date"]
            for row in daily_trends
        }
        expected_dates = {
            timezone.localdate(self.partner_trip.started_at).isoformat(),
            timezone.localdate(self.partner_two_trip.started_at).isoformat(),
        }
        self.assertEqual(daily_dates, expected_dates)
        for row in daily_trends:
            self.assertEqual(row["total_trips"], 1)
            self.assertEqual(row["completed_trips"], 1)
            self.assertEqual(row["in_progress_trips"], 0)
    def test_analytics_include_partner_performance(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.analytics_url)
        self.assertEqual(response.status_code, 200, response.data)
        performance = response.data["partner_performance"]
        self.assertEqual(len(performance), 2)
        performance_by_username = {
            row["delivery_partner_username"]: row
            for row in performance
        }
        partner_one = performance_by_username[self.partner.username]
        partner_two = performance_by_username[self.partner_two.username]
        self.assertEqual(partner_one["total_trips"], 1)
        self.assertEqual(partner_one["completed_trips"], 1)
        self.assertEqual(partner_one["completion_rate"], 100.0)
        self.assertEqual(partner_two["total_trips"], 1)
        self.assertEqual(partner_two["completed_trips"], 1)
        self.assertEqual(partner_two["completion_rate"], 100.0)
    def test_delivery_partner_sees_only_own_analytics(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.get(self.analytics_url)
        self.assertEqual(response.status_code, 200, response.data)
        summary = response.data["summary"]
        self.assertEqual(summary["total_trips"], 1)
        self.assertEqual(summary["completed_trips"], 1)
        performance = response.data["partner_performance"]
        self.assertEqual(len(performance), 1)
        self.assertEqual(
            performance[0]["delivery_partner_username"],
            self.partner.username,
        )
    def test_delivery_partner_cannot_access_another_partners_analytics_using_filter(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.get(
            self.analytics_url,
            {
                "delivery_partner_username": self.partner_two.username,
            },
        )
        self.assertEqual(response.status_code, 200, response.data)
        summary = response.data["summary"]
        self.assertEqual(summary["total_trips"], 0)
        self.assertEqual(summary["completed_trips"], 0)
        self.assertEqual(summary["in_progress_trips"], 0)
        self.assertEqual(response.data["daily_trends"], [])
        self.assertEqual(response.data["partner_performance"], [])
    def test_owner_can_filter_analytics_by_delivery_partner(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(
            self.analytics_url,
            {
                "delivery_partner_username": self.partner.username,
            },
        )
        self.assertEqual(response.status_code, 200, response.data)
        summary = response.data["summary"]
        self.assertEqual(summary["total_trips"], 1)
        performance = response.data["partner_performance"]
        self.assertEqual(len(performance), 1)
        self.assertEqual(
            performance[0]["delivery_partner_username"],
            self.partner.username,
        )
    def test_owner_can_filter_analytics_by_date(self):
        target_date = timezone.localdate(
            self.partner_trip.started_at
        ).isoformat()
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(
            self.analytics_url,
            {
                "date_from": target_date,
                "date_to": target_date,
            },
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(
            response.data["summary"]["total_trips"],
            1,
        )
    def test_analytics_reject_invalid_date_filter(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(
            self.analytics_url,
            {
                "date_from": "invalid-date",
            },
        )
        self.assertEqual(response.status_code, 400)
    def test_analytics_reject_reversed_date_range(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(
            self.analytics_url,
            {
                "date_from": "2026-11-25",
                "date_to": "2026-11-01",
            },
        )
        self.assertEqual(response.status_code, 400)
    def test_user_without_membership_cannot_access_analytics(self):
        self.client.force_authenticate(user=self.outsider)
        response = self.client.get(self.analytics_url)
        self.assertEqual(response.status_code, 404)
    def test_unauthenticated_user_cannot_access_analytics(self):
        response = self.client.get(self.analytics_url)
        self.assertEqual(response.status_code, 403)
    def test_analytics_for_business_with_no_trips(self):
        # Remove the trips created during setUp().
        DeliveryTrip.objects.filter(
            business=self.business,
        ).delete()
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.analytics_url)
        self.assertEqual(response.status_code, 200, response.data)
        summary = response.data["summary"]
        self.assertEqual(summary["total_trips"], 0)
        self.assertEqual(summary["completed_trips"], 0)
        self.assertEqual(summary["in_progress_trips"], 0)
        self.assertEqual(summary["completion_rate"], 0.0)
        self.assertIsNone(
            summary["total_recorded_distance_km"]
        )
        self.assertIsNone(
            summary["average_recorded_distance_km"]
        )
        self.assertIsNone(
            summary["average_duration_seconds"]
        )
        self.assertEqual(response.data["daily_trends"], [])
        self.assertEqual(response.data["partner_performance"], [])
    def test_analytics_when_no_trips_are_completed(self):
        # Remove the existing completed trips.
        DeliveryTrip.objects.filter(
            business=self.business,
        ).delete()
        started_at = timezone.now() - timedelta(minutes=20)
        # Create one in-progress trip.
        self.create_trip(
            delivery_partner=self.partner,
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.analytics_url)
        self.assertEqual(response.status_code, 200, response.data)
        summary = response.data["summary"]
        self.assertEqual(summary["total_trips"], 1)
        self.assertEqual(summary["completed_trips"], 0)
        self.assertEqual(summary["in_progress_trips"], 1)
        self.assertEqual(summary["completion_rate"], 0.0)
        self.assertIsNone(
            summary["average_duration_seconds"]
        )
        self.assertEqual(len(response.data["daily_trends"]), 1)
        self.assertEqual(len(response.data["partner_performance"]), 1)
    def test_owner_can_create_in_progress_delivery_trip(self):
        payload = self.trip_payload(
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.list_url,
            payload,
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        trip = DeliveryTrip.objects.get(
            id=response.data["id"],
        )
        self.assertIsNone(trip.completed_at)
        self.assertIsNone(trip.distance_km)
        self.assertEqual(trip.delivery_partner, self.partner)
        self.assertEqual(trip.recorded_by, self.owner)
    def test_owner_can_complete_in_progress_delivery_trip(self):
        started_at = timezone.now() - timedelta(minutes=30)
        trip = self.create_trip(
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.owner)
        request_started_at = timezone.now()
        response = self.client.post(
            self.completion_url(trip),
            {},
            format="json",
        )
        request_finished_at = timezone.now()
        self.assertEqual(response.status_code, 200, response.data)
        trip.refresh_from_db()
        self.assertIsNotNone(trip.completed_at)
        self.assertGreaterEqual(
            trip.completed_at,
            request_started_at,
        )
        self.assertLessEqual(
            trip.completed_at,
            request_finished_at,
        )
        self.assertIsNone(trip.distance_km)
        self.assertEqual(trip.delivery_partner, self.partner)
        self.assertEqual(trip.recorded_by, self.owner)
    def test_manager_and_dispatcher_can_complete_delivery_trips(self):
        for user in (self.manager, self.dispatcher):
            with self.subTest(role=user.username):
                started_at = timezone.now() - timedelta(minutes=40)
                trip = self.create_trip(
                    started_at=started_at,
                    completed_at=None,
                    distance_km=None,
                )
                self.client.force_authenticate(user=user)
                response = self.client.post(
                    self.completion_url(trip),
                    {},
                    format="json",
                )
                self.assertEqual(
                    response.status_code,
                    200,
                    response.data,
                )
                trip.refresh_from_db()
                self.assertIsNotNone(trip.completed_at)
                self.assertEqual(
                    trip.recorded_by,
                    self.owner,
                )
    def test_delivery_partner_can_complete_own_trip(self):
        started_at = timezone.now() - timedelta(minutes=30)
        trip = self.create_trip(
            delivery_partner=self.partner,
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.partner)
        response = self.client.post(
            self.completion_url(trip),
            {},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        trip.refresh_from_db()
        self.assertIsNotNone(trip.completed_at)
        self.assertEqual(trip.delivery_partner, self.partner)
        self.assertEqual(trip.recorded_by, self.owner)
    def test_delivery_partner_cannot_complete_another_partners_trip(self):
        started_at = timezone.now() - timedelta(minutes=30)
        trip = self.create_trip(
            delivery_partner=self.partner_two,
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.partner)
        response = self.client.post(
            self.completion_url(trip),
            {},
            format="json",
        )
        self.assertEqual(response.status_code, 404)
        trip.refresh_from_db()
        self.assertIsNone(trip.completed_at)
    def test_already_completed_trip_cannot_be_completed_again(self):
        started_at = timezone.now() - timedelta(minutes=30)
        trip = self.create_trip(
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.owner)
        # First completion should succeed.
        first_response = self.client.post(
            self.completion_url(trip),
            {},
            format="json",
        )
        self.assertEqual(
            first_response.status_code,
            200,
            first_response.data,
        )
        trip.refresh_from_db()
        original_completed_at = trip.completed_at
        # Second completion should be rejected.
        second_response = self.client.post(
            self.completion_url(trip),
            {},
            format="json",
        )
        self.assertEqual(second_response.status_code, 409)
        # Original completion timestamp must remain unchanged.
        trip.refresh_from_db()
        self.assertEqual(
            trip.completed_at,
            original_completed_at,
        )
    def test_owner_can_update_distance_and_notes_when_completing_trip(self):
        started_at = timezone.now() - timedelta(minutes=30)
        trip = self.create_trip(
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.completion_url(trip),
            {
                "distance_km": "7.50",
                "notes": "Delivery completed successfully.",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        trip.refresh_from_db()
        self.assertIsNotNone(trip.completed_at)
        self.assertEqual(trip.distance_km, Decimal("7.50"))
        self.assertEqual(
            trip.notes,
            "Delivery completed successfully.",
        )
    def test_completion_rejects_invalid_distance(self):
        started_at = timezone.now() - timedelta(minutes=30)
        trip = self.create_trip(
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.completion_url(trip),
            {
                "distance_km": "0.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        trip.refresh_from_db()
        self.assertIsNone(trip.completed_at)
        self.assertIsNone(trip.distance_km)
    def test_completing_trip_updates_delivery_trip_analytics(self):
        started_at = timezone.now() - timedelta(minutes=30)
        trip = self.create_trip(
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.owner)
        # Complete the previously unfinished trip.
        completion_response = self.client.post(
            self.completion_url(trip),
            {
                "distance_km": "6.25",
            },
            format="json",
        )
        self.assertEqual(
            completion_response.status_code,
            200,
            completion_response.data,
        )
        # Retrieve updated analytics.
        analytics_response = self.client.get(self.analytics_url)
        self.assertEqual(
            analytics_response.status_code,
            200,
            analytics_response.data,
        )
        summary = analytics_response.data["summary"]
        self.assertEqual(summary["total_trips"], 3)
        self.assertEqual(summary["completed_trips"], 3)
        self.assertEqual(summary["in_progress_trips"], 0)
        self.assertEqual(summary["completion_rate"], 100.0)
        self.assertEqual(
            summary["total_recorded_distance_km"],
            17.25,
        )
    def test_unauthenticated_user_cannot_complete_delivery_trip(self):
        started_at = timezone.now() - timedelta(minutes=30)
        trip = self.create_trip(
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        response = self.client.post(
            self.completion_url(trip),
            {},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        trip.refresh_from_db()
        self.assertIsNone(trip.completed_at)
    def test_user_without_membership_cannot_complete_delivery_trip(self):
        started_at = timezone.now() - timedelta(minutes=30)
        trip = self.create_trip(
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.outsider)
        response = self.client.post(
            self.completion_url(trip),
            {},
            format="json",
        )
        self.assertEqual(response.status_code, 404)
        trip.refresh_from_db()
        self.assertIsNone(trip.completed_at)
    def test_inactive_member_cannot_complete_delivery_trip(self):
        started_at = timezone.now() - timedelta(minutes=30)
        trip = self.create_trip(
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        # Deactivate the owner's business membership.
        self.owner_membership.is_active = False
        self.owner_membership.save(update_fields=["is_active"])
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.completion_url(trip),
            {},
            format="json",
        )
        self.assertEqual(response.status_code, 404)
        trip.refresh_from_db()
        self.assertIsNone(trip.completed_at)
    def test_trip_cannot_be_completed_before_its_start_time(self):
        started_at = timezone.now() + timedelta(minutes=30)
        trip = self.create_trip(
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.completion_url(trip),
            {},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        trip.refresh_from_db()
        self.assertIsNone(trip.completed_at)
    def test_completion_does_not_modify_original_trip_details(self):
        started_at = timezone.now() - timedelta(minutes=45)
        trip = self.create_trip(
            started_at=started_at,
            completed_at=None,
            distance_km=None,
        )
        original_partner = trip.delivery_partner
        original_origin = trip.origin_location
        original_destination = trip.destination_location
        original_started_at = trip.started_at
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            self.completion_url(trip),
            {
                "started_at": timezone.now().isoformat(),
                "delivery_partner": self.partner_two.id,
                "origin_location": "Modified Origin",
                "destination_location": "Modified Destination",
                "distance_km": "6.50",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        trip.refresh_from_db()
        self.assertEqual(trip.started_at, original_started_at)
        self.assertEqual(trip.delivery_partner, original_partner)
        self.assertEqual(trip.origin_location, original_origin)
        self.assertEqual(trip.destination_location, original_destination)
        self.assertEqual(trip.distance_km, Decimal("6.50"))
        self.assertIsNotNone(trip.completed_at)


class BusinessTrafficDisruptionsAPITests(APITestCase):
    def setUp(self):
        self.User = get_user_model()
        self.owner = self.User.objects.create_user(
            username="disruption_owner",
            password="TestPassword123!",
        )
        self.manager = self.User.objects.create_user(
            username="disruption_manager",
            password="TestPassword123!",
        )
        self.dispatcher = self.User.objects.create_user(
            username="disruption_dispatcher",
            password="TestPassword123!",
        )
        self.partner = self.User.objects.create_user(
            username="disruption_partner",
            password="TestPassword123!",
        )
        self.outsider = self.User.objects.create_user(
            username="disruption_outsider",
            password="TestPassword123!",
        )
        self.business = Business.objects.create(
            name="Traffic Disruption Test Business",
            created_by=self.owner,
        )
        self.owner_membership = self.create_membership(
            self.owner,
            BusinessMembership.Role.OWNER,
        )
        self.manager_membership = self.create_membership(
            self.manager,
            BusinessMembership.Role.MANAGER,
        )
        self.dispatcher_membership = self.create_membership(
            self.dispatcher,
            BusinessMembership.Role.DISPATCHER,
        )
        self.partner_membership = self.create_membership(
            self.partner,
            BusinessMembership.Role.DELIVERY_PARTNER,
        )
        self.area = self.create_area()
        self.url = reverse(
            "business-traffic-disruptions",
            kwargs={"business_id": self.business.id},
        )
    def create_membership(self, user, role, is_active=True):
        return BusinessMembership.objects.create(
            business=self.business,
            user=user,
            role=role,
            is_active=is_active,
        )
    def create_area(self, **overrides):
        data = {
            "business": self.business,
            "name": "Panvel Central",
            "location_name": "Panvel, Maharashtra",
            "latitude": "18.989166",
            "longitude": "73.121222",
            "radius_km": "3.00",
            "created_by": self.owner,
        }
        data.update(overrides)
        return OperationalArea.objects.create(**data)
    def create_report(
        self,
        location_name="Panvel Traffic Junction",
        latitude="18.994166",
        longitude="73.121222",
        expires_at=None,
    ):
        return TrafficReport.objects.create(
            location_name=location_name,
            latitude=latitude,
            longitude=longitude,
            report_type=TrafficReport.ReportType.HEAVY_TRAFFIC,
            severity=TrafficReport.Severity.HIGH,
            description="Traffic disruption test report.",
            expires_at=(
                expires_at
                if expires_at is not None
                else timezone.now() + timedelta(hours=1)
            ),
        )
    # --------------------------------
    # Authentication and permissions
    # --------------------------------
    def test_unauthenticated_user_cannot_view_disruptions(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 403)
    def test_owner_manager_and_dispatcher_can_view_disruptions(self):
        for user in (
            self.owner,
            self.manager,
            self.dispatcher,
        ):
            with self.subTest(role=user.username):
                self.client.force_authenticate(user=user)

                response = self.client.get(self.url)

                self.assertEqual(
                    response.status_code,
                    200,
                    response.data,
                )
                self.assertIn("summary", response.data)
                self.assertIn("results", response.data)
    def test_delivery_partner_cannot_view_disruptions(self):
        self.client.force_authenticate(user=self.partner)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 403)
    def test_user_without_business_membership_cannot_view_disruptions(self):
        self.client.force_authenticate(user=self.outsider)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 404)
    def test_inactive_member_cannot_view_disruptions(self):
        self.owner_membership.is_active = False
        self.owner_membership.save(update_fields=["is_active"])
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 404)
    # --------------------------------
    # Traffic disruption matching
    # --------------------------------
    def test_only_active_reports_inside_area_radius_are_returned(self):
        active_report = self.create_report()
        self.create_report(
            location_name="Far Traffic Junction",
            latitude="19.050000",
            longitude="73.121222",
        )
        self.create_report(
            location_name="Expired Traffic Junction",
            latitude="18.989166",
            longitude="73.121222",
            expires_at=timezone.now() - timedelta(minutes=10),
        )
        self.create_report(
            location_name="Report Without Coordinates",
            latitude=None,
            longitude=None,
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["report"]["id"],
            active_report.id,
        )
        self.assertEqual(
            response.data["results"][0]["affected_areas"][0]["id"],
            self.area.id,
        )
    def test_one_report_can_affect_multiple_operational_areas(self):
        second_area = self.create_area(
            name="Panvel East",
            location_name="Panvel East, Maharashtra",
            latitude="18.991000",
            longitude="73.122000",
            radius_km="3.00",
        )
        report = self.create_report(
            latitude="18.990000",
            longitude="73.121500",
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200, response.data)
        # One report must be counted only once.
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["summary"]["active_disruption_count"],
            1,
        )
        affected_areas = (
            response.data["results"][0]["affected_areas"]
        )
        affected_area_ids = {
            area["id"] for area in affected_areas
        }
        self.assertEqual(
            affected_area_ids,
            {self.area.id, second_area.id},
        )
        self.assertEqual(
            response.data["summary"]["affected_area_count"],
            2,
        )
        self.assertEqual(
            response.data["results"][0]["report"]["id"],
            report.id,
        )
    def test_inactive_operational_area_is_not_considered(self):
        self.area.is_active = False
        self.area.save(update_fields=["is_active"])
        self.create_report()
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["count"], 0)
        self.assertEqual(
            response.data["summary"]["operational_area_count"],
            0,
        )

class AuthenticationAPITests(TestCase):
    def setUp(self):
        # Enforce real CSRF validation in these tests.
        self.client = Client(enforce_csrf_checks=True)
        self.User = get_user_model()
        self.user = self.User.objects.create_user(
            username="auth_existing_user",
            email="auth_existing@example.com",
            password="ExistingSecurePass!2026",
        )
        self.csrf_url = reverse("csrf_token")
        self.signup_url = reverse("signup_api")
        self.login_url = reverse("login_api")
        self.session_url = reverse("session_api")
        self.logout_url = reverse("logout_api")

    def get_csrf_token(self):
        response = self.client.get(self.csrf_url)
        self.assertEqual(response.status_code, 200)
        return response.json()["csrfToken"]
    def post_json(self, url, payload, include_csrf=True):
        headers = {}
        if include_csrf:
            headers["HTTP_X_CSRFTOKEN"] = self.get_csrf_token()
        return self.client.post(
            url,
            data=json.dumps(payload),
            content_type="application/json",
            **headers,
        )
    # --------------------------------
    # CSRF
    # --------------------------------
    def test_csrf_endpoint_returns_token_and_cookie(self):
        response = self.client.get(self.csrf_url)
        self.assertEqual(response.status_code, 200)
        self.assertIn("csrfToken", response.json())
        self.assertIn(settings.CSRF_COOKIE_NAME, response.cookies)

    def test_login_rotates_csrf_cookie(self):
        # Obtain the anonymous user's CSRF token and cookie.
        old_csrf_token = self.get_csrf_token()
        old_csrf_cookie = self.client.cookies[
            settings.CSRF_COOKIE_NAME
        ].value
        # Log in using the anonymous user's CSRF token.
        response = self.client.post(
            self.login_url,
            data=json.dumps({
                "identity": self.user.username,
                "password": "ExistingSecurePass!2026",
            }),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=old_csrf_token,
        )
        self.assertEqual(response.status_code, 200)
        # Django should rotate the underlying CSRF cookie.
        new_csrf_cookie = self.client.cookies[
            settings.CSRF_COOKIE_NAME
        ].value
        self.assertNotEqual(old_csrf_cookie, new_csrf_cookie)

    def test_login_without_csrf_token_is_rejected(self):
        response = self.post_json(
            self.login_url,
            {
                "identity": self.user.username,
                "password": "ExistingSecurePass!2026",
            },
            include_csrf=False,
        )
        self.assertEqual(response.status_code, 403)
    # --------------------------------
    # Registration
    # --------------------------------
    def test_signup_creates_user_and_portal_preference(self):
        payload = {
            "username": "new_auth_user",
            "email": "new_auth_user@example.com",
            "password": "RoadSafety!2026Strong",
            "confirmPassword": "RoadSafety!2026Strong",
            "accountPurpose": "business",
        }
        response = self.post_json(self.signup_url, payload)
        self.assertEqual(response.status_code, 201)
        user = self.User.objects.get(username="new_auth_user")
        self.assertTrue(
            user.check_password("RoadSafety!2026Strong")
        )
        preference = UserPortalPreference.objects.get(user=user)
        self.assertEqual(
            preference.preferred_portal,
            UserPortalPreference.Portal.BUSINESS,
        )
        self.assertNotIn("password", response.json()["user"])

    def test_signup_rejects_invalid_account_purpose(self):
        payload = {
            "username": "invalid_purpose_user",
            "email": "invalid_purpose@example.com",
            "password": "RoadSafety!2026Strong",
            "confirmPassword": "RoadSafety!2026Strong",
            "accountPurpose": "platform_admin",
        }
        response = self.post_json(self.signup_url, payload)
        self.assertEqual(response.status_code, 400)
        self.assertFalse(
            self.User.objects.filter(
                username="invalid_purpose_user"
            ).exists()
        )

    @override_settings(
        CACHES={
            "default": {
                "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
                "LOCATION": "trafficsense-test-default",
            },
            "ratelimit": {
                "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
                "LOCATION": "trafficsense-signup-ratelimit-tests",
            },
        },
        RATELIMIT_USE_CACHE="ratelimit",
    )
    def test_signup_rate_limit_blocks_21st_request(self):
        test_cache = caches["ratelimit"]
        self.addCleanup(test_cache.clear)
        payload = {
            "username": "rate_limit_test_user",
            "email": "rate_limit_test@example.com",
            "password": "RoadSafety!2026Strong",
            "confirmPassword": "RoadSafety!2026Strong",
            "accountPurpose": "invalid_purpose",
        }
        # The first 20 requests should reach signup validation.
        for request_number in range(20):
            response = self.client.post(
                self.signup_url,
                data=json.dumps(payload),
                content_type="application/json",
                HTTP_X_CSRFTOKEN=self.get_csrf_token(),
                REMOTE_ADDR="198.51.100.25",
            )
            self.assertEqual(
                response.status_code,
                400,
                f"Request {request_number + 1} was unexpectedly rate-limited.",
            )
        # The 21st request should be rejected.
        response = self.client.post(
            self.signup_url,
            data=json.dumps(payload),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.get_csrf_token(),
            REMOTE_ADDR="198.51.100.25",
        )
        self.assertEqual(response.status_code, 429)
        self.assertIn("Retry-After", response.headers)
        self.assertGreater(
            int(response.headers["Retry-After"]),
            0,
        )
    # --------------------------------
    # Login and session
    # --------------------------------
    def test_login_with_username_creates_session(self):
        UserPortalPreference.objects.create(
            user=self.user,
            preferred_portal=UserPortalPreference.Portal.BUSINESS,
        )
        response = self.post_json(
            self.login_url,
            {
                "identity": self.user.username,
                "password": "ExistingSecurePass!2026",
                "rememberMe": True,
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["success"])
        self.assertEqual(
            response.json()["user"]["preferredPortal"],
            "business",
        )
        session_response = self.client.get(self.session_url)
        self.assertEqual(session_response.status_code, 200)
        self.assertTrue(session_response.json()["authenticated"])
        self.assertEqual(
            session_response.json()["user"]["username"],
            self.user.username,
        )

    def test_login_rotates_anonymous_session_key(self):
        # Create an anonymous session before login.
        self.client.get(self.csrf_url)
        anonymous_session_key = self.client.session.session_key
        self.assertIsNotNone(anonymous_session_key)
        # Log in using the existing anonymous session.
        response = self.post_json(
            self.login_url,
            {
                "identity": self.user.username,
                "password": "ExistingSecurePass!2026",
            },
        )
        self.assertEqual(response.status_code, 200)
        authenticated_session_key = self.client.session.session_key
        # Django must replace the anonymous session key.
        self.assertNotEqual(
            anonymous_session_key,
            authenticated_session_key,
        )
        self.assertTrue(
            self.client.session.get("_auth_user_id")
        )

    def test_login_with_case_insensitive_email(self):
        response = self.post_json(
            self.login_url,
            {
                "identity": self.user.email.upper(),
                "password": "ExistingSecurePass!2026",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["user"]["username"],
            self.user.username,
        )

    def test_invalid_password_is_rejected(self):
        response = self.post_json(
            self.login_url,
            {
                "identity": self.user.username,
                "password": "IncorrectPassword123!",
            },
        )
        self.assertEqual(response.status_code, 401)

    def test_login_without_remember_me_uses_browser_session(self):
        response = self.post_json(
            self.login_url,
            {
                "identity": self.user.username,
                "password": "ExistingSecurePass!2026",
                "rememberMe": False,
            },
        )
        self.assertEqual(response.status_code, 200)
        session = self.client.session
        self.assertTrue(session.get_expire_at_browser_close())

    def test_login_with_remember_me_uses_configured_expiry(self):
        response = self.post_json(
            self.login_url,
            {
                "identity": self.user.username,
                "password": "ExistingSecurePass!2026",
                "rememberMe": True,
            },
        )
        self.assertEqual(response.status_code, 200)
        session = self.client.session
        self.assertFalse(session.get_expire_at_browser_close())
        self.assertEqual(
            session.get("_session_expiry"),
            settings.SESSION_COOKIE_AGE,
        )

    def test_unauthenticated_user_cannot_access_session(self):
        response = self.client.get(self.session_url)
        self.assertEqual(response.status_code, 401)
        self.assertFalse(response.json()["authenticated"])

    def test_axes_records_incorrect_password_attempt(self):
        from axes.models import AccessAttempt
        response = self.post_json(
            self.login_url,
            {
                "identity": self.user.username,
                "password": "IncorrectPassword123!",
            },
        )
        self.assertEqual(response.status_code, 401)
        self.assertTrue(
            AccessAttempt.objects.filter(
                username=self.user.username
            ).exists()
        )

    def test_axes_records_unknown_username_attempt(self):
        from axes.models import AccessAttempt
        unknown_username = "unknown_axes_user"
        response = self.post_json(
            self.login_url,
            {
                "identity": unknown_username,
                "password": "IncorrectPassword123!",
            },
        )
        self.assertEqual(response.status_code, 401)
        self.assertTrue(
            AccessAttempt.objects.filter(
                username=unknown_username
            ).exists()
        )

    def test_axes_locks_out_after_failure_limit(self):
        for attempt_number in range(settings.AXES_FAILURE_LIMIT):
            response = self.post_json(
                self.login_url,
                {
                    "identity": self.user.username,
                    "password": "IncorrectPassword123!",
                },
            )
            if attempt_number < settings.AXES_FAILURE_LIMIT - 1:
                self.assertEqual(response.status_code, 401)
            else:
                self.assertEqual(response.status_code, 429)
                self.assertIn("Retry-After", response.headers)
        # Even correct credentials should now be blocked.
        response = self.post_json(
            self.login_url,
            {
                "identity": self.user.username,
                "password": "ExistingSecurePass!2026",
            },
        )
        self.assertEqual(response.status_code, 429)

    def test_axes_resets_failed_attempts_after_successful_login(self):
        from axes.models import AccessAttempt
        for _ in range(2):
            response = self.post_json(
                self.login_url,
                {
                    "identity": self.user.username,
                    "password": "IncorrectPassword123!",
                },
            )
            self.assertEqual(response.status_code, 401)
        self.assertTrue(
            AccessAttempt.objects.filter(
                username=self.user.username
            ).exists()
        )
        # A successful login should reset previous failures.
        response = self.post_json(
            self.login_url,
            {
                "identity": self.user.username,
                "password": "ExistingSecurePass!2026",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(
            AccessAttempt.objects.filter(
                username=self.user.username
            ).exists()
        )
    # --------------------------------
    # Logout
    # --------------------------------
    def test_logout_terminates_session(self):
        login_response = self.post_json(
            self.login_url,
            {
                "identity": self.user.username,
                "password": "ExistingSecurePass!2026",
            },
        )
        self.assertEqual(login_response.status_code, 200)
        logout_response = self.post_json(
            self.logout_url,
            {},
        )
        self.assertEqual(logout_response.status_code, 200)
        session_response = self.client.get(self.session_url)
        self.assertEqual(session_response.status_code, 401)
        self.assertFalse(session_response.json()["authenticated"])