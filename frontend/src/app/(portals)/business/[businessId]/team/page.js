"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

import {
  getBusinessById,
  getBusinessMembers,
  addBusinessMember,
  updateBusinessMember,
} from "@/lib/business";

import BusinessLogoutButton from "@/components/business/BusinessLogoutButton";

const TEAM_VIEW_ROLES = [
  "owner",
  "manager",
  "dispatcher",
];

const TEAM_MANAGEMENT_ROLES = [
  "owner",
  "manager",
];

const OPERATIONAL_ROLES = [
  "dispatcher",
  "delivery_partner",
];

const ROLE_OPTIONS = [
  { value: "owner", label: "Owner" },
  { value: "manager", label: "Manager" },
  { value: "dispatcher", label: "Dispatcher" },
  { value: "delivery_partner", label: "Delivery Partner" },
];

function getRoleLabel(role) {
  return (
    ROLE_OPTIONS.find((option) => option.value === role)
      ?.label || role || "Member"
  );
}

function formatDate(value) {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function MetricCard({ label, value, description, accent }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">
          {label}
        </p>

        <span
          className={`h-2.5 w-2.5 rounded-full ${accent}`}
        />
      </div>

      <p className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
        {value}
      </p>

      <p className="mt-2 text-xs text-slate-500">
        {description}
      </p>
    </div>
  );
}

function RoleBadge({ role }) {
  const styles = {
    owner: "bg-purple-50 text-purple-700",
    manager: "bg-blue-50 text-blue-700",
    dispatcher: "bg-teal-50 text-teal-700",
    delivery_partner: "bg-orange-50 text-orange-700",
  };

  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${
        styles[role] || "bg-slate-100 text-slate-600"
      }`}
    >
      {getRoleLabel(role)}
    </span>
  );
}

function EmptyState({ message }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-5 py-12 text-center">
      <p className="text-sm text-slate-500">
        {message}
      </p>
    </div>
  );
}

export default function BusinessTeamPage() {
  const params = useParams();

  const businessId = Array.isArray(params?.businessId)
    ? params.businessId[0]
    : params?.businessId;

  const [business, setBusiness] = useState(null);
  const [members, setMembers] = useState([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [showAddForm, setShowAddForm] = useState(false);
  const [username, setUsername] = useState("");
  const [newMemberRole, setNewMemberRole] = useState("dispatcher");
  const [newMemberManagerId, setNewMemberManagerId] = useState("");

  const [adding, setAdding] = useState(false);
  const [updatingMemberId, setUpdatingMemberId] = useState(null);

  const [editingMemberId, setEditingMemberId] = useState(null);
  const [editingRole, setEditingRole] = useState("");
  const [editingManagerId, setEditingManagerId] = useState("");
  const [reactivatingMemberId, setReactivatingMemberId] = useState(null);
  const [reactivationManagerId, setReactivationManagerId] = useState("");

  const [formError, setFormError] = useState("");
  const [actionError, setActionError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Load the workspace and its memberships.
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadPage() {
      try {
        setLoading(true);
        setLoadError("");

        const workspace = await getBusinessById(
          businessId,
          { signal: controller.signal }
        );

        if (!active) return;

        setBusiness(workspace);

        const actorRole =
          workspace.membership_role?.toLowerCase();

        if (!TEAM_VIEW_ROLES.includes(actorRole)) {
          setMembers([]);
          return;
        }

        const data = await getBusinessMembers(
          businessId,
          { signal: controller.signal }
        );

        if (!active) return;

        setMembers(data);
      } catch (error) {
        if (!active || error.name === "AbortError") {
          return;
        }

        setLoadError(
          error.message ||
            "Unable to load the business team."
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    if (businessId) {
      loadPage();
    }

    return () => {
      active = false;
      controller.abort();
    };
  }, [businessId]);

  const actorRole =
    business?.membership_role?.toLowerCase();

  const canViewTeam =
    TEAM_VIEW_ROLES.includes(actorRole);

  const canManageTeam =
    TEAM_MANAGEMENT_ROLES.includes(actorRole);

  function canManageMembership(member) {
    // Owners retain workspace-wide management access.
    if (actorRole === "owner") {
      return true;
    }
    // Only Managers can manage operational members.
    if (actorRole !== "manager") {
      return false;
    }
    if (!OPERATIONAL_ROLES.includes(member.role)) {
      return false;
    }
    // Managers can manage Delivery Partners.
    if (member.role === "delivery_partner") {
      return true;
    }
    // Managers can manage their own or unassigned Dispatchers.
    if (!member.reports_to_id) {
      return true;
    }
    return (
      business?.membership_id != null &&
      String(member.reports_to_id) ===
        String(business.membership_id)
    );
  }

  const activeMembers = members.filter(
    (member) => member.is_active
  );

  const inactiveMembers = members.filter(
    (member) => !member.is_active
  );

  const activeOwners = activeMembers.filter(
    (member) => member.role === "owner"
  );

  const activeManagers = activeMembers.filter(
    (member) => member.role === "manager"
  );

  const activeDispatchers = activeMembers.filter(
    (member) => member.role === "dispatcher"
  );

  const activeDeliveryPartners = activeMembers.filter(
    (member) => member.role === "delivery_partner"
  );

  const availableAddRoles =
    actorRole === "owner"
      ? ROLE_OPTIONS
      : ROLE_OPTIONS.filter((option) =>
          OPERATIONAL_ROLES.includes(option.value)
        );

  const filteredMembers = members.filter((member) => {
    const search = searchQuery.trim().toLowerCase();

    const matchesSearch =
      !search ||
      member.username?.toLowerCase().includes(search) ||
      member.email?.toLowerCase().includes(search);

    const matchesRole =
      roleFilter === "all" ||
      member.role === roleFilter;

    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "active" && member.is_active) ||
      (statusFilter === "inactive" && !member.is_active);

    return (
      matchesSearch &&
      matchesRole &&
      matchesStatus
    );
  });

  function upsertMember(updatedMember) {
    setMembers((current) => {
      const exists = current.some(
        (member) => member.id === updatedMember.id
      );

      if (exists) {
        return current.map((member) =>
          member.id === updatedMember.id
            ? updatedMember
            : member
        );
      }

      return [updatedMember, ...current];
    });
  }

  function resetAddForm() {
    setUsername("");
    setNewMemberRole("dispatcher");
    setNewMemberManagerId("");
    setShowAddForm(false);
    setFormError("");
  }

  // Add an existing TrafficSense account to this workspace.
  async function handleAddMember(event) {
    event.preventDefault();

    const cleanUsername = username.trim();

    if (!cleanUsername) {
      setFormError("Enter the registered user's username.");
      return;
    }

    if (
      !availableAddRoles.some(
        (option) => option.value === newMemberRole
      )
    ) {
      setFormError("You cannot assign the selected role.");
      return;
    }

    if (
      actorRole === "owner" &&
      newMemberRole === "dispatcher"
    ) {
      const selectedManager = activeManagers.find(
        (manager) =>
          String(manager.id) === newMemberManagerId
      );
      if (!selectedManager) {
        setFormError(
          "Select an active Manager for this Dispatcher."
        );
        return;
      }
    }

    const previousMembership = members.find(
      (member) =>
        member.username?.toLowerCase() ===
        cleanUsername.toLowerCase()
    );

    if (previousMembership?.is_active) {
      setFormError(
        "This user is already an active member of this workspace."
      );
      return;
    }

    setAdding(true);
    setFormError("");
    setActionError("");
    setSuccessMessage("");

    try {
      const payload = {
        username: cleanUsername,
        role: newMemberRole,
      };
      if (
        actorRole === "owner" &&
        newMemberRole === "dispatcher"
      ) {
        payload.reports_to_id = Number(newMemberManagerId);
      }
      const result = await addBusinessMember(
        businessId,
        payload
      );

      upsertMember(result);

      setSuccessMessage(
        previousMembership
          ? `${result.username} has been reactivated in this workspace.`
          : `${result.username} has been added to the team.`
      );

      resetAddForm();
    } catch (error) {
      setFormError(
        error.message ||
          "Unable to add this team member."
      );
    } finally {
      setAdding(false);
    }
  }

  function startEditingMember(member) {
    setEditingMemberId(member.id);
    setEditingRole(member.role);
    setEditingManagerId(
      member.reports_to_id
        ? String(member.reports_to_id)
        : ""
    );
    setActionError("");
    setSuccessMessage("");
  }

  function cancelEditingMember() {
    setEditingMemberId(null);
    setEditingRole("");
    setEditingManagerId("");
  }

  // Change a member's business role.
  async function handleRoleUpdate(member) {
    if (!canManageMembership(member)) {
      setActionError(
        "You do not have permission to manage this member."
      );
      return;
    }
    const roleChanged = editingRole !== member.role;
    const managerChanged =
      actorRole === "owner" &&
      editingRole === "dispatcher" &&
      editingManagerId !==
        (member.reports_to_id
          ? String(member.reports_to_id)
          : "");
    if (!roleChanged && !managerChanged) {
      cancelEditingMember();
      return;
    }

    if (
      actorRole === "manager" &&
      (
        !OPERATIONAL_ROLES.includes(member.role) ||
        !OPERATIONAL_ROLES.includes(editingRole)
      )
    ) {
      setActionError(
        "Managers can only manage Dispatcher and Delivery Partner memberships."
      );
      return;
    }

    if (
      member.role === "owner" &&
      member.is_active &&
      activeOwners.length <= 1 &&
      editingRole !== "owner"
    ) {
      setActionError(
        "The last active Owner cannot be demoted."
      );
      return;
    }

    if (
      actorRole === "owner" &&
      editingRole === "dispatcher"
    ) {
      const selectedManager = activeManagers.find(
        (manager) =>
          String(manager.id) === editingManagerId
      );
      if (!selectedManager) {
        setActionError(
          "Select an active Manager for this Dispatcher."
        );
        return;
      }
    }

    setUpdatingMemberId(member.id);
    setActionError("");
    setSuccessMessage("");

    try {
      const payload = {
        role: editingRole,
      };

      if (
        actorRole === "owner" &&
        editingRole === "dispatcher"
      ) {
        payload.reports_to_id = Number(editingManagerId);
      }
      const result = await updateBusinessMember(
        businessId,
        member.id,
        payload
      );
      upsertMember(result);
      setSuccessMessage(
        `${result.username}'s membership has been updated.`
      );
      cancelEditingMember();
    } catch (error) {
      setActionError(
        error.message ||
          "Unable to update this member's membership."
      );
    } finally {
      setUpdatingMemberId(null);
    }
  }

  function startManagerSelectionForReactivation(member) {
    setReactivatingMemberId(member.id);
    setReactivationManagerId("");
    setActionError("");
    setSuccessMessage("");
  }

  function cancelManagerSelectionForReactivation() {
    setReactivatingMemberId(null);
    setReactivationManagerId("");
  }

  // Activate or deactivate an existing membership.
  async function handleToggleStatus(member) {
    if (!canManageMembership(member)) {
      setActionError(
        "You do not have permission to manage this member."
      );
      return;
    }
    if (
      member.role === "owner" &&
      member.is_active &&
      activeOwners.length <= 1
    ) {
      setActionError(
        "The last active Owner cannot be deactivated."
      );
      return;
    }
    const isReactivation = !member.is_active;
    const payload = {
      is_active: isReactivation,
    };
    // Owners must select a Manager when reactivating a Dispatcher.
    if (
      isReactivation &&
      member.role === "dispatcher" &&
      actorRole === "owner"
    ) {
      const selectedManager = activeManagers.find(
        (manager) =>
          String(manager.id) === reactivationManagerId
      );
      if (!selectedManager) {
        setActionError(
          "Select an active Manager before reactivating this Dispatcher."
        );
        return;
      }
      payload.reports_to_id = Number(reactivationManagerId);
    }
    setUpdatingMemberId(member.id);
    setActionError("");
    setSuccessMessage("");
    try {
      const result = await updateBusinessMember(
        businessId,
        member.id,
        payload
      );
      upsertMember(result);
      setSuccessMessage(
        result.is_active
          ? `${result.username} has been reactivated.`
          : `${result.username} has been deactivated.`
      );
      cancelManagerSelectionForReactivation();
    } catch (error) {
      setActionError(
        error.message ||
          "Unable to update membership status."
      );
    } finally {
      setUpdatingMemberId(null);
    }
  }

  // Resolve invalid workspace IDs without updating state in an effect.
  if (!businessId) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9] px-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">
            Invalid workspace
          </h1>

          <Link
            href="/business"
            className="mt-5 inline-flex rounded-lg bg-[#101c2e] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Back to workspaces
          </Link>
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9]">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-slate-200 border-t-teal-600" />

          <p className="mt-4 text-sm font-medium text-slate-600">
            Loading business team...
          </p>
        </div>
      </main>
    );
  }

  if (loadError || !business) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9] px-5">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">
            Unable to open team
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            {loadError || "Business workspace not found."}
          </p>

          <Link
            href="/business"
            className="mt-6 inline-flex rounded-lg bg-[#101c2e] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Back to workspaces
          </Link>
        </div>
      </main>
    );
  }

  if (!canViewTeam) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9] px-5">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">
            Access restricted
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Your workspace role does not have permission to view the business team.
          </p>

          <Link
            href={`/business/${businessId}/dashboard`}
            className="mt-6 inline-flex rounded-lg bg-[#101c2e] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Return to dashboard
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f1f5f9] text-slate-900">
      {/* BUSINESS HEADER */}
      <header className="bg-[#101c2e] text-white">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <div>
            <p className="text-xs font-bold tracking-[0.2em] text-teal-400">
              TRAFFICSENSE / BUSINESS
            </p>

            <h1 className="mt-1 text-lg font-bold">
              {business.name}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden rounded-full border border-teal-400/30 bg-teal-400/10 px-3 py-1.5 text-xs font-semibold capitalize text-teal-300 sm:block">
              {actorRole?.replaceAll("_", " ")}
            </span>

            <Link
              href="/business"
              className="rounded-lg border border-slate-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-700"
            >
              All workspaces
            </Link>
            <BusinessLogoutButton />
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1500px] gap-6 px-5 py-7 sm:px-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        {/* SIDEBAR */}
        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="mb-3 px-3 text-[10px] font-bold tracking-[0.18em] text-slate-400">
            WORKSPACE
          </p>

          <nav className="space-y-1 text-sm">
            <Link
              href={`/business/${businessId}/dashboard`}
              className="block rounded-lg px-3 py-2.5 text-slate-600 transition hover:bg-slate-50"
            >
              Overview
            </Link>

            <Link
              href={`/business/${businessId}/team`}
              className="block rounded-lg bg-teal-50 px-3 py-2.5 font-semibold text-teal-800"
            >
              Team management
            </Link>

            <Link
              href={`/business/${businessId}/areas`}
              className="block rounded-lg px-3 py-2.5 text-slate-600 transition hover:bg-slate-50"
            >
              Operational areas
            </Link>

            <Link
              href={`/business/${businessId}/deliveries`}
              className="block rounded-lg px-3 py-2.5 text-slate-600 transition hover:bg-slate-50"
            >
              Delivery activity
            </Link>
          </nav>

          <div className="mt-7 border-t border-slate-100 pt-4">
            <p className="px-3 text-xs text-slate-400">
              Workspace status
            </p>

            <div className="mt-2 flex items-center gap-2 px-3">
              <span
                className={`h-2 w-2 rounded-full ${
                  business.is_active
                    ? "bg-emerald-500"
                    : "bg-red-500"
                }`}
              />

              <span className="text-xs font-semibold text-slate-700">
                {business.is_active ? "Active" : "Inactive"}
              </span>
            </div>
          </div>
        </aside>

        {/* MAIN CONTENT */}
        <div className="min-w-0 space-y-6">
          {/* PAGE INTRODUCTION */}
          <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
                People and permissions
              </p>

              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                Team management
              </h2>

              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                Manage the people who operate this business workspace and control their access through membership roles.
              </p>
            </div>

            {canManageTeam && (
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(true);
                  setFormError("");
                  setActionError("");
                  setSuccessMessage("");
                }}
                className="rounded-xl bg-[#101c2e] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
              >
                + Add team member
              </button>
            )}
          </section>

          {/* TEAM METRICS */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Total members"
              value={members.length}
              description="All workspace memberships"
              accent="bg-slate-500"
            />

            <MetricCard
              label="Active members"
              value={activeMembers.length}
              description="Currently active accounts"
              accent="bg-emerald-500"
            />

            <MetricCard
              label="Inactive members"
              value={inactiveMembers.length}
              description="Deactivated memberships"
              accent="bg-amber-500"
            />

            <MetricCard
              label="Active Owners"
              value={activeOwners.length}
              description="Workspace ownership"
              accent="bg-purple-500"
            />
          </section>

          {/* ROLE DISTRIBUTION */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5">
              <h3 className="text-base font-bold text-slate-900">
                Role distribution
              </h3>

              <p className="mt-1 text-sm text-slate-500">
                Active members grouped by their workspace responsibilities.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                {
                  label: "Owners",
                  count: activeOwners.length,
                  color: "border-purple-200 bg-purple-50",
                },
                {
                  label: "Managers",
                  count: activeManagers.length,
                  color: "border-blue-200 bg-blue-50",
                },
                {
                  label: "Dispatchers",
                  count: activeDispatchers.length,
                  color: "border-teal-200 bg-teal-50",
                },
                {
                  label: "Delivery Partners",
                  count: activeDeliveryPartners.length,
                  color: "border-orange-200 bg-orange-50",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className={`rounded-xl border p-4 ${item.color}`}
                >
                  <p className="text-xs font-semibold text-slate-600">
                    {item.label}
                  </p>

                  <p className="mt-2 text-2xl font-bold text-slate-900">
                    {item.count}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* FEEDBACK */}
          {successMessage && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
              {successMessage}
            </div>
          )}

          {actionError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {actionError}
            </div>
          )}

          {/* ADD MEMBER FORM */}
          {showAddForm && canManageTeam && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="mb-6 flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Add a team member
                  </h3>

                  <p className="mt-1 text-sm text-slate-500">
                    Connect an existing TrafficSense account to this workspace.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={resetAddForm}
                  disabled={adding}
                  className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  Close
                </button>
              </div>

              <form onSubmit={handleAddMember}>
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="member-username"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Registered username
                    </label>

                    <input
                      id="member-username"
                      type="text"
                      value={username}
                      onChange={(event) => {
                        setUsername(event.target.value);
                        setFormError("");
                      }}
                      placeholder="Enter TrafficSense username"
                      maxLength={150}
                      required
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                    />

                    <p className="mt-1.5 text-xs text-slate-500">
                      The user must already have an active TrafficSense account.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="member-role"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Assign workspace role
                    </label>

                    <select
                      id="member-role"
                      value={newMemberRole}
                      onChange={(event) => {
                        setNewMemberRole(event.target.value);
                        setNewMemberManagerId("");
                        setFormError("");
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                    >
                      {availableAddRoles.map((option) => (
                        <option
                          key={option.value}
                          value={option.value}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>

                    {actorRole === "manager" && (
                      <p className="mt-1.5 text-xs text-slate-500">
                        Managers can add Dispatchers and Delivery Partners only.
                      </p>
                    )}
                  </div>
                  {actorRole === "owner" &&
                    newMemberRole === "dispatcher" && (
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="member-manager"
                          className="mb-2 block text-sm font-semibold text-slate-700"
                        >
                          Assign reporting Manager
                        </label>
                        <select
                          id="member-manager"
                          value={newMemberManagerId}
                          onChange={(event) => {
                            setNewMemberManagerId(event.target.value);
                            setFormError("");
                          }}
                          required
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                        >
                          <option value="">
                            {activeManagers.length > 0
                              ? "Select an active Manager"
                              : "No active Managers available"}
                          </option>
                          {activeManagers.map((manager) => (
                            <option
                              key={manager.id}
                              value={String(manager.id)}
                            >
                              {manager.username}
                            </option>
                          ))}
                        </select>
                        <p className="mt-1.5 text-xs text-slate-500">
                          This Dispatcher will report to the selected Manager.
                        </p>
                      </div>
                    )
                  }
                </div>

                {formError && (
                  <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {formError}
                  </div>
                )}

                <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5">
                  <button
                    type="button"
                    onClick={resetAddForm}
                    disabled={adding}
                    className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={adding}
                    className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {adding ? "Adding member..." : "Add to workspace"}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* MEMBER DIRECTORY */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5">
              <h3 className="text-base font-bold text-slate-900">
                Member directory
              </h3>

              <p className="mt-1 text-sm text-slate-500">
                View membership details, roles, and account status.
              </p>
            </div>

            {/* SEARCH AND FILTERS */}
            <div className="mb-5 grid gap-3 md:grid-cols-3">
              <input
                type="search"
                value={searchQuery}
                onChange={(event) =>
                  setSearchQuery(event.target.value)
                }
                placeholder="Search username or email..."
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
              />

              <select
                value={roleFilter}
                onChange={(event) =>
                  setRoleFilter(event.target.value)
                }
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
              >
                <option value="all">All roles</option>

                {ROLE_OPTIONS.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value)
                }
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            <div className="mb-4 flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">
                Showing {filteredMembers.length} of {members.length} members
              </p>

              {(searchQuery || roleFilter !== "all" || statusFilter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setRoleFilter("all");
                    setStatusFilter("all");
                  }}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900"
                >
                  Clear filters
                </button>
              )}
            </div>

            {filteredMembers.length === 0 ? (
              <EmptyState
                message={
                  members.length === 0
                    ? "No team members are registered in this workspace yet."
                    : "No members match your search or filters."
                }
              />
            ) : (
              <div className="space-y-3">
                {filteredMembers.map((member) => {
                  const canManageMember =
                    canManageMembership(member);

                  const protectedLastOwner =
                    member.role === "owner" &&
                    member.is_active &&
                    activeOwners.length <= 1;

                  const memberRoleOptions =
                    actorRole === "manager"
                      ? ROLE_OPTIONS.filter((option) =>
                          OPERATIONAL_ROLES.includes(option.value)
                        )
                      : (
                          protectedLastOwner
                            ? ROLE_OPTIONS.filter(
                                (option) => option.value === "owner"
                              )
                            : ROLE_OPTIONS
                        );

                  const isEditing =
                    editingMemberId === member.id;

                  const isUpdating =
                    updatingMemberId === member.id;

                  const managerAssignmentChanged =
                    actorRole === "owner" &&
                    editingRole === "dispatcher" &&
                    editingManagerId !== (
                      member.reports_to_id
                        ? String(member.reports_to_id)
                        : ""
                    );

                  const hasPendingChanges =
                    editingRole !== member.role ||
                    managerAssignmentChanged;

                  return (
                    <article
                      key={member.id}
                      className="rounded-xl border border-slate-200 p-4 transition hover:border-slate-300"
                    >
                      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                        {/* MEMBER IDENTITY */}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-bold text-slate-900">
                              {member.username}
                            </h4>

                            <RoleBadge role={member.role} />

                            <span
                              className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                                member.is_active
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {member.is_active ? "Active" : "Inactive"}
                            </span>
                          </div>

                          <p className="mt-2 break-all text-sm text-slate-500">
                            {member.email || "No email available"}
                          </p>

                          {member.role === "dispatcher" && (
                            <p className="mt-2 text-xs text-slate-500">
                              <strong>Reports to:</strong>{" "}
                              <span className="font-semibold text-slate-700">
                                {member.reports_to_username ||
                                  (member.is_active
                                    ? "Manager not assigned"
                                    : "Manager required on reactivation"
                                  )
                                }
                              </span>
                            </p>
                          )}

                          <p className="mt-2 text-xs text-slate-400">
                            Joined {formatDate(member.joined_at)}
                          </p>
                        </div>

                        {/* MEMBER ACTIONS */}
                        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                          {canManageMember && (
                            <>
                              {!isEditing ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    startEditingMember(member)
                                  }
                                  disabled={
                                    updatingMemberId !== null ||
                                    (memberRoleOptions.length <= 1)
                                  }
                                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                  title={
                                    protectedLastOwner
                                      ? "The last active Owner cannot be demoted."
                                      : "Change membership role"
                                  }
                                >
                                  Change role
                                </button>
                              ) : (
                                <div className="flex flex-wrap items-center gap-2">
                                  <select
                                    value={editingRole}
                                    onChange={(event) =>
                                      setEditingRole(event.target.value)
                                    }
                                    disabled={isUpdating}
                                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-teal-600"
                                  >
                                    {memberRoleOptions.map((option) => (
                                      <option
                                        key={option.value}
                                        value={option.value}
                                      >
                                        {option.label}
                                      </option>
                                    ))}
                                  </select>

                                  {actorRole === "owner" &&
                                    editingRole === "dispatcher" && (
                                      <select
                                        value={editingManagerId}
                                        onChange={(event) =>
                                          setEditingManagerId(event.target.value)
                                        }
                                        disabled={isUpdating}
                                        required
                                        aria-label={`Reporting Manager for ${member.username}`}
                                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-teal-600"
                                      >
                                        <option value="">
                                          Select Manager
                                        </option>
                                        {activeManagers.map((manager) => (
                                          <option
                                            key={manager.id}
                                            value={String(manager.id)}
                                          >
                                            {manager.username}
                                          </option>
                                        ))}
                                      </select>
                                    )}

                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRoleUpdate(member)
                                    }
                                    disabled={
                                      isUpdating ||
                                      !hasPendingChanges
                                    }
                                    className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50"
                                  >
                                    {isUpdating ? "Saving..." : "Save"}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={cancelEditingMember}
                                    disabled={isUpdating}
                                    className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              )}

                              {!isEditing && (
                                !member.is_active &&
                                member.role === "dispatcher" &&
                                actorRole === "owner" &&
                                reactivatingMemberId === member.id ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <select
                                      value={reactivationManagerId}
                                      onChange={(event) =>
                                        setReactivationManagerId(event.target.value)
                                      }
                                      disabled={isUpdating}
                                      aria-label={`Select reporting Manager for ${member.username}`}
                                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-teal-600"
                                    >
                                      <option value="">
                                        Select Manager
                                      </option>
                                      {activeManagers.map((manager) => (
                                        <option
                                          key={manager.id}
                                          value={String(manager.id)}
                                        >
                                          {manager.username}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleStatus(member)}
                                      disabled={isUpdating || !reactivationManagerId}
                                      className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      {isUpdating ? "Reactivating..." : "Confirm"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={cancelManagerSelectionForReactivation}
                                      disabled={isUpdating}
                                      className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (
                                        !member.is_active &&
                                        member.role === "dispatcher" &&
                                        actorRole === "owner"
                                      ) {
                                        startManagerSelectionForReactivation(member);
                                      } else {
                                        handleToggleStatus(member);
                                      }
                                    }}
                                    disabled={
                                      updatingMemberId !== null ||
                                      protectedLastOwner
                                    }
                                    title={
                                      protectedLastOwner
                                      ? "The last active Owner cannot be deactivated."
                                      : member.is_active
                                        ? "Deactivate membership"
                                        : "Reactivate membership"
                                    }
                                    className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                                        member.is_active
                                          ? "bg-amber-50 text-amber-800 hover:bg-amber-100"
                                          : "bg-teal-50 text-teal-800 hover:bg-teal-100"
                                      }`}
                                    >
                                      {isUpdating
                                        ? "Updating..."
                                        : member.is_active
                                          ? "Deactivate"
                                          : "Reactivate"}
                                    </button>
                                  )
                                )
                              }
                            </>
                          )}

                          {!canManageMember && (
                            <span className="text-xs text-slate-400">
                              Read only
                            </span>
                          )}
                        </div>
                      </div>

                      {protectedLastOwner && canManageTeam && (
                        <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-amber-700">
                          This is the last active Owner. The workspace must retain at least one active Owner.
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* PERMISSIONS NOTE */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">
              Membership permissions
            </h3>

            <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <p className="font-semibold text-purple-700">
                  Owner
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Can assign and manage all four membership roles, subject to the last active Owner protection.
                </p>
              </div>

              <div>
                <p className="font-semibold text-blue-700">
                  Manager
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Can add and manage Dispatcher and Delivery Partner memberships only.
                </p>
              </div>

              <div>
                <p className="font-semibold text-teal-700">
                  Dispatcher
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Can view the team but cannot add or modify memberships.
                </p>
              </div>

              <div>
                <p className="font-semibold text-orange-700">
                  Delivery Partner
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Does not have access to the Team Management page.
                </p>
              </div>
            </div>
          </section>

          <footer className="border-t border-slate-200 py-5 text-center text-xs text-slate-400">
            TrafficSense Business Workspace · {business.name}
          </footer>
        </div>
      </div>
    </main>
  );
}
