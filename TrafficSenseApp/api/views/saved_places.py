from rest_framework import generics
from rest_framework.permissions import IsAuthenticated
from TrafficSenseApp.models import SavedPlace
from TrafficSenseApp.api.serializers import SavedPlaceSerializer

class SavedPlaceListCreateView(generics.ListCreateAPIView):
    """
    Allow authenticated citizens to list and create their saved places.
    """
    serializer_class = SavedPlaceSerializer
    permission_classes = [IsAuthenticated]
    def get_queryset(self):
        # Citizens can only retrieve their own saved places.
        return SavedPlace.objects.filter(
            user=self.request.user
        ).order_by("-created_at", "-id")
    def perform_create(self, serializer):
        # Assign ownership using the authenticated session.
        serializer.save(user=self.request.user)

class SavedPlaceDetailView(generics.RetrieveUpdateDestroyAPIView):
    """
    Allow citizens to retrieve, update and delete their own saved places.
    """
    serializer_class = SavedPlaceSerializer
    permission_classes = [IsAuthenticated]
    def get_queryset(self):
        # This also prevents access to another user's place by ID.
        return SavedPlace.objects.filter(
            user=self.request.user
        )