from django.db import transaction
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import (
    PermissionDenied,
    ValidationError,
)
from rest_framework.response import Response
from TrafficSenseApp.models import (
    Business,
    BusinessMembership,
    OperationalArea,
)
from TrafficSenseApp.api.business_serializers import (
    BusinessSerializer,
    BusinessMembershipSerializer,
    BusinessMembershipCreateSerializer,
    BusinessMembershipUpdateSerializer,
    OperationalAreaSerializer,
    OperationalAreaCreateSerializer,
    OperationalAreaUpdateSerializer,
)

TEAM_VIEW_ROLES = {
    BusinessMembership.Role.OWNER,
    BusinessMembership.Role.MANAGER,
    BusinessMembership.Role.DISPATCHER,
}
MEMBERSHIP_MANAGEMENT_ROLES = {
    BusinessMembership.Role.OWNER,
    BusinessMembership.Role.MANAGER,
}
OPERATIONAL_MEMBER_ROLES = {
    BusinessMembership.Role.DISPATCHER,
    BusinessMembership.Role.DELIVERY_PARTNER,
}

def get_active_business_manager(business, manager_membership_id):
    """
    Retrieve an active Manager membership belonging to this business.
    """
    manager_membership = (
        BusinessMembership.objects
        .select_related("user")
        .filter(
            id=manager_membership_id,
            business=business,
            role=BusinessMembership.Role.MANAGER,
            is_active=True,
        )
        .first()
    )
    if not manager_membership:
        raise ValidationError({
            "reports_to_id": (
                "Select an active Manager belonging to this business."
            )
        })
    return manager_membership

class BusinessListCreateView(generics.ListCreateAPIView):

    """
    Allow authenticated users to list their businesses
    and create new business workspaces.
    """
    serializer_class = BusinessSerializer
    permission_classes = [IsAuthenticated]
    def get_queryset(self):
        # Retrieve only businesses where the current user has an active membership.
        current_user = self.request.user
        current_memberships = BusinessMembership.objects.filter(
            user=current_user,
            is_active=True,
        ).only(
            "id",
            "business_id",
            "role",
        )
        return (
            Business.objects.filter(
                memberships__user=current_user,
                memberships__is_active=True,
            )
            .distinct()
            .prefetch_related(
                Prefetch(
                    "memberships",
                    queryset=current_memberships,
                    to_attr="current_user_memberships",
                )
            )
        )
    def perform_create(self, serializer):
        # Create the business and its initial Owner membership together. If either operation fails, both are rolled back.
        with transaction.atomic():
            business = serializer.save(
                created_by=self.request.user,
            )
            BusinessMembership.objects.create(
                business=business,
                user=self.request.user,
                role=BusinessMembership.Role.OWNER,
            )

# Query optimisation -
# We use Prefetch to retrieve the current user's active memberships alongside their businesses.
# This prevents unnecessary additional database queries when the serializer retrieves the user's role.

class BusinessMembershipListCreateView(generics.GenericAPIView):
    """
    Allow authorised business members to view and add team members.
    """
    permission_classes = [IsAuthenticated]
    serializer_class = BusinessMembershipSerializer
    def get_business_context(self):
        """
        Retrieve the business and the current user's active membership.
        """
        membership = get_object_or_404(
            BusinessMembership.objects.select_related("business"),
            business_id=self.kwargs["business_id"],
            user=self.request.user,
            is_active=True,
        )
        return membership.business, membership
    def get(self, request, *args, **kwargs):
        """
        List business memberships.
        Owners, managers and dispatchers can view the team.
        """
        business, actor_membership = self.get_business_context()
        if actor_membership.role not in TEAM_VIEW_ROLES:
            raise PermissionDenied(
                "You do not have permission to view this team."
            )
        memberships = (
            BusinessMembership.objects
            .filter(business=business)
            .select_related(
                "user",
                "reports_to__user",
            )
            .order_by("role", "user__username")
        )
        serializer = BusinessMembershipSerializer(
            memberships,
            many=True,
        )
        return Response(serializer.data)

    def post(self, request, *args, **kwargs):
        """
        Add an existing TrafficSense user to the business.

        An inactive membership can be reactivated instead
        of creating a duplicate record.
        """

        with transaction.atomic():

            # Lock the parent business first. Membership modifications
            # for this business will use the same locking strategy.
            business = get_object_or_404(
                Business.objects.select_for_update(),
                pk=self.kwargs["business_id"],
            )

            # Recheck and lock the requesting user's active membership.
            actor_membership = get_object_or_404(
                BusinessMembership.objects.select_for_update(),
                business=business,
                user=request.user,
                is_active=True,
            )

            if actor_membership.role not in MEMBERSHIP_MANAGEMENT_ROLES:
                raise PermissionDenied(
                    "You do not have permission to manage memberships."
                )

            serializer = BusinessMembershipCreateSerializer(
                data=request.data,
            )
            serializer.is_valid(raise_exception=True)

            target_user = serializer.validated_data["user"]
            requested_role = serializer.validated_data["role"]

            # Managers can only add operational team members.
            if (
                actor_membership.role == BusinessMembership.Role.MANAGER
                and requested_role not in OPERATIONAL_MEMBER_ROLES
            ):
                raise PermissionDenied(
                    "Managers can only add Dispatchers and Delivery Partners."
                )
            # Resolve the reporting Manager for Dispatcher memberships.
            requested_manager_id = serializer._validated_data.get(
                "reports_to_id"
            )
            assigned_manager = None
            if requested_role == BusinessMembership.Role.DISPATCHER:
                if actor_membership.role == BusinessMembership.Role.MANAGER:
                    # Managers automatically supervise Dispatchers they add.
                    if (
                        requested_manager_id is not None
                        and requested_manager_id != actor_membership.id
                    ):
                        raise ValidationError({
                            "reports_to_id": (
                                "Managers can only assign Dispatchers to themselves."
                            )
                        })
                    assigned_manager = actor_membership
                else:
                    # Owners must explicitly select an active Manager.
                    if requested_manager_id is None:
                        raise ValidationError({
                            "reports_to_id": (
                                "Select an active Manager for this Dispatcher."
                            )
                        })
                    assigned_manager = get_active_business_manager(
                        business,
                        requested_manager_id,
                    )
            elif requested_manager_id is not None:
                raise ValidationError({
                    "reports_to_id": (
                        "Only Dispatcher memberships can have an assigned Manager."
                    )
                })
            existing_membership = (
                BusinessMembership.objects
                .select_for_update()
                .filter(
                    business=business,
                    user=target_user,
                )
                .first()
            )

            if existing_membership:

                if existing_membership.is_active:
                    return Response(
                        {
                            "detail": (
                                "This user is already an active "
                                "member of this business."
                            )
                        },
                        status=409,
                    )

                # Managers cannot reactivate historical Owner or Manager
                # memberships.
                if (
                    actor_membership.role == BusinessMembership.Role.MANAGER
                    and existing_membership.role
                    not in OPERATIONAL_MEMBER_ROLES
                ):
                    raise PermissionDenied(
                        "Managers cannot reactivate Owner or Manager memberships."
                    )

                existing_membership.role = requested_role
                existing_membership.is_active = True
                existing_membership.reports_to = assigned_manager
                existing_membership.save(
                    update_fields=[
                        "role",
                        "is_active",
                        "reports_to",
                        "updated_at",
                    ]
                )

                membership = existing_membership
                response_status = 200

            else:
                membership = BusinessMembership.objects.create(
                    business=business,
                    user=target_user,
                    role=requested_role,
                    reports_to=assigned_manager,
                )

                response_status = 201

        response_serializer = BusinessMembershipSerializer(
            membership,
        )

        return Response(
            response_serializer.data,
            status=response_status,
        )

class BusinessMembershipDetailView(generics.GenericAPIView):
    """
    Allow authorised business members to update team memberships.
    Supports role changes and membership activation/deactivation.
    """
    permission_classes = [IsAuthenticated]
    serializer_class = BusinessMembershipUpdateSerializer
    def patch(self, request, *args, **kwargs):
        with transaction.atomic():
            # Lock the business row to serialize membership updates.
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
            if actor_membership.role not in MEMBERSHIP_MANAGEMENT_ROLES:
                raise PermissionDenied(
                    "You do not have permission to manage memberships."
                )
            # Retrieve the target membership within this business.
            membership = get_object_or_404(
                BusinessMembership.objects.select_for_update(
                    of=("self",)
                ).select_related(
                    "user",
                    "reports_to__user",
                ),
                pk=self.kwargs["membership_id"],
                business=business,
            )
            serializer = self.get_serializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            requested_role = serializer.validated_data.get(
                "role",
                membership.role,
            )
            requested_status = serializer.validated_data.get(
                "is_active",
                membership.is_active,
            )
            reporting_was_supplied = (
                "reports_to_id" in serializer.validated_data
            )
            requested_manager_id = serializer.validated_data.get(
                "reports_to_id"
            )
            # Managers can manage operational members only.
            if actor_membership.role == BusinessMembership.Role.MANAGER:
                if membership.role not in OPERATIONAL_MEMBER_ROLES:
                    raise PermissionDenied(
                        "Managers cannot modify Owner or Manager memberships."
                    )
                if requested_role not in OPERATIONAL_MEMBER_ROLES:
                    raise PermissionDenied(
                        "Managers can only assign Dispatcher "
                        "and Delivery Partner roles."
                    )
                # Managers cannot manage another Manager's Dispatcher.
                if (
                    membership.role == BusinessMembership.Role.DISPATCHER
                    and membership.reports_to_id not in (
                        None,
                        actor_membership.id,
                    )
                ):
                    raise PermissionDenied(
                        "You can only manage Dispatchers assigned to your team."
                    )
                # Managers cannot assign Dispatchers to other Managers.
                if (
                    reporting_was_supplied
                    and requested_manager_id not in (
                        None,
                        actor_membership.id,
                    )
                ):
                    raise PermissionDenied(
                        "Managers can only assign Dispatchers to themselves."
                    )
            # Protect the last active Owner.
            removes_active_owner = (
                membership.role == BusinessMembership.Role.OWNER
                and membership.is_active
                and (
                    requested_role != BusinessMembership.Role.OWNER
                    or not requested_status
                )
            )
            if removes_active_owner:
                active_owner_count = (
                    BusinessMembership.objects
                    .select_for_update()
                    .filter(
                        business=business,
                        role=BusinessMembership.Role.OWNER,
                        is_active=True,
                    )
                    .count()
                )
                if active_owner_count <= 1:
                    raise PermissionDenied(
                        "A business must retain at least one active Owner."
                    )
            # A Manager cannot be deactivated or demoted while
            # Dispatchers are still assigned to that Manager.
            removes_manager = (
                membership.role == BusinessMembership.Role.MANAGER
                and (
                    requested_role != BusinessMembership.Role.MANAGER
                    or not requested_status
                )
            )
            if removes_manager and membership.direct_reports.exists():
                raise ValidationError({
                    "detail": (
                        "Reassign or deactivate this Manager's Dispatchers "
                        "before changing the Manager's role or status."
                    )
                })
            # Determine the resulting reporting relationship.
            assigned_manager = membership.reports_to
            if requested_role != BusinessMembership.Role.DISPATCHER:
                # Only Dispatcher memberships can have a reporting Manager.
                if (
                    reporting_was_supplied
                    and requested_manager_id is not None
                ):
                    raise ValidationError({
                        "reports_to_id": (
                            "Only Dispatcher memberships can have "
                            "an assigned Manager."
                        )
                    })
                assigned_manager = None
            elif not requested_status:
                # Deactivated Dispatchers are removed from their Manager's team.
                assigned_manager = None
            elif actor_membership.role == BusinessMembership.Role.MANAGER:
                # A Manager automatically supervises Dispatchers
                # they reactivate or promote.
                assigned_manager = actor_membership
            else:
                # Owners must select an active Manager when assigning
                # an active Dispatcher.
                if reporting_was_supplied:
                    if requested_manager_id is None:
                        raise ValidationError({
                            "reports_to_id": (
                                "Select an active Manager for this Dispatcher."
                            )
                        })
                    assigned_manager = get_active_business_manager(
                        business,
                        requested_manager_id,
                    )
                else:
                    # Preserve an existing valid assignment.
                    if (
                        membership.role != BusinessMembership.Role.DISPATCHER
                        or membership.reports_to_id is None
                    ):
                        raise ValidationError({
                            "reports_to_id": (
                                "Select an active Manager for this Dispatcher."
                            )
                        })
                    assigned_manager = get_active_business_manager(
                        business,
                        membership.reports_to_id,
                    )
            # Apply the validated changes.
            membership.role = requested_role
            membership.is_active = requested_status
            membership.reports_to = assigned_manager
            membership.save(
                update_fields=[
                    "role",
                    "is_active",
                    "reports_to",
                    "updated_at",
                ]
            )
            response_serializer = BusinessMembershipSerializer(
                membership,
            )
        return Response(response_serializer.data)
# Understand the protection mechanisms
# 1. Business isolation
# The target membership is retrieved using both its membership ID and business ID.
# A Manager from Business A cannot modify a membership belonging to Business B by manipulating the URL.
# 2. Manager restrictions
# Managers can only modify Dispatchers and Delivery Partners. They cannot modify Owners or other Managers, even when those memberships are inactive.
# 3. Last active Owner protection
# Suppose a business has only one active Owner.
# If that Owner attempts to deactivate or demote themselves, the API rejects the request.
# We also lock the parent Business row during updates. This serializes concurrent membership updates, helping prevent two simultaneous requests from both removing the last active Owner.

class OperationalAreaListCreateView(generics.GenericAPIView):
    """
    List and create operational areas belonging to a business.
    """
    permission_classes = [IsAuthenticated]
    serializer_class = OperationalAreaSerializer
    def get_business_context(self):
        membership = get_object_or_404(
            BusinessMembership.objects.select_related("business"),
            business_id=self.kwargs["business_id"],
            user=self.request.user,
            is_active=True,
        )
        return membership.business, membership
    def get(self, request, *args, **kwargs):
        """
        Owners, managers and dispatchers can view operational areas.
        """
        business, actor_membership = self.get_business_context()
        if actor_membership.role not in TEAM_VIEW_ROLES:
            raise PermissionDenied("You do not have permission to view operational areas.")
        areas = (
            OperationalArea.objects
            .filter(business=business)
            .select_related("business", "created_by")
            .order_by("name", "id")
        )
        serializer = OperationalAreaSerializer(
            areas,
            many=True,
        )
        return Response(serializer.data)
    def post(self, request, *args, **kwargs):
        """
        Owners and managers can create operational areas.
        """
        with transaction.atomic():
            business = get_object_or_404(
                Business.objects.select_for_update(),
                pk=self.kwargs["business_id"],
            )
            actor_membership = get_object_or_404(
                BusinessMembership.objects.select_for_update(),
                business=business,
                user=request.user,
                is_active=True,
            )
            if actor_membership.role not in MEMBERSHIP_MANAGEMENT_ROLES:
                raise PermissionDenied("You do not have permission to create operational areas.")
            serializer = OperationalAreaCreateSerializer(
                data=request.data,
            )
            serializer.is_valid(raise_exception=True)
            area_name=serializer.validated_data["name"]
            # Prevent duplicate area names within this business.
            if OperationalArea.objects.filter(
                business=business,
                name=area_name,
            ).exists():
                raise ValidationError({
                    "name": (
                        "An operational area with this name "
                        "already exists in this business."
                    )
                })
            area = serializer.save(
                business=business,
                created_by=request.user,
            )
        response_serializer = OperationalAreaSerializer(area)
        return Response(
            response_serializer.data,
            status=201,
        )

class OperationalAreaDetailView(generics.GenericAPIView):
    """
    Retrieve and update an individual business operational area.
    """
    permission_classes = [IsAuthenticated]
    serializer_class = OperationalAreaUpdateSerializer
    def get_business_context(self):
        membership = get_object_or_404(
            BusinessMembership.objects.select_related("business"),
            business_id=self.kwargs["business_id"],
            user=self.request.user,
            is_active=True,
        )
        return membership.business, membership
    def get(self, request, *args, **kwargs):
        """
        Retrieve one operational area.
        """
        business, actor_membership = self.get_business_context()
        if actor_membership.role not in TEAM_VIEW_ROLES:
            raise PermissionDenied("You do not have permission to view operational areas.")
        area = get_object_or_404(
            OperationalArea.objects.select_related(
                "business",
                "created_by",
            ),
            pk=self.kwargs["area_id"],
            business=business,
        )
        serializer = OperationalAreaSerializer(area)
        return Response(serializer.data)
    def patch(self, request, *args, **kwargs):
        """
        Update operational area information or active status.
        """
        with transaction.atomic():
            business = get_object_or_404(
                Business.objects.select_for_update(),
                pk=self.kwargs["business_id"],
            )
            actor_membership = get_object_or_404(
                BusinessMembership.objects.select_for_update(),
                business=business,
                user=request.user,
                is_active=True,
            )
            if actor_membership.role not in MEMBERSHIP_MANAGEMENT_ROLES:
                raise PermissionDenied("You do not have permission to update operational areas.")
            area = get_object_or_404(
                OperationalArea.objects.select_for_update(),
                pk=self.kwargs["area_id"],
                business=business,
            )
            serializer = OperationalAreaUpdateSerializer(
                area,
                data=request.data,
                partial=True,
            )
            serializer.is_valid(raise_exception=True)
            # Prevent duplicate area names within this business.
            requested_name = serializer.validated_data.get("name")
            if (
                requested_name is not None
                and OperationalArea.objects.filter(
                    business=business,
                    name=requested_name,
                ).exclude(pk=area.pk).exists()
            ):
                raise ValidationError({
                    "name": (
                        "An operational area with this name "
                        "already exists in this business."
                    )
                })
            updated_area = serializer.save()
        response_serializer = OperationalAreaSerializer(updated_area)
        return Response(response_serializer.data)