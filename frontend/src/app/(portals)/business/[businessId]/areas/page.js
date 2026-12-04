"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  getBusinessById,
  getOperationalAreas,
  createOperationalArea,
  updateOperationalArea,
} from "@/lib/business";
import BusinessLogoutButton from "@/components/business/BusinessLogoutButton";

const VIEW_ROLES = ["owner", "manager", "dispatcher"];
const MANAGE_ROLES = ["owner", "manager"];
const INITIAL_FORM = {
  name: "",
  location_name: "",
  latitude: "",
  longitude: "",
  radius_km: "2.00",
};

function FormField({
  label,
  name,
  value,
  onChange,
  type = "text",
  hint,
  ...inputProps
}) {
  return (
    <div>
      <label
        htmlFor={name}
        className="mb-2 block text-sm font-semibold text-slate-700"
      >
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        value={value}
        onChange={onChange}
        required
        {...inputProps}
        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
      />
      {hint && (
        <p className="mt-1.5 text-xs text-slate-500">
          {hint}
        </p>
      )}
    </div>
  );
}

function MetricCard({ label, value, description, accent }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">
          {label}
        </p>
        <span className={`h-2.5 w-2.5 rounded-full ${accent}`} />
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

export default function OperationalAreasPage() {
  const params = useParams();
  const businessId = Array.isArray(params?.businessId)
    ? params.businessId[0]
    : params?.businessId;
  const [business, setBusiness] = useState(null);
  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingAreaId, setEditingAreaId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [updatingAreaId, setUpdatingAreaId] = useState(null);
  const [formError, setFormError] = useState("");
  const [actionError, setActionError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  // Load the workspace first, then retrieve areas
  // only when the user's role permits viewing them.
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
        const role = workspace.membership_role?.toLowerCase();
        if (!VIEW_ROLES.includes(role)) {
          setAreas([]);
          return;
        }
        const data = await getOperationalAreas(
          businessId,
          { signal: controller.signal }
        );
        if (!active) return;
        setAreas(data);
      } catch (error) {
        if (!active || error.name === "AbortError") return;
        setLoadError(
          error.message ||
            "Unable to load operational areas."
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
  const role = business?.membership_role?.toLowerCase();
  const canViewAreas = VIEW_ROLES.includes(role);
  const canManageAreas = MANAGE_ROLES.includes(role);
  const activeAreas = areas.filter(
    (area) => area.is_active
  );
  const inactiveAreas = areas.filter(
    (area) => !area.is_active
  );
  function handleFieldChange(event) {
    const { name, value } = event.target;
    setForm((current) => ({
      ...current,
      [name]: value,
    }));

    setFormError("");
  }

  function resetForm() {
    setForm(INITIAL_FORM);
    setEditingAreaId(null);
    setShowForm(false);
    setFormError("");
  }

  function handleCreateClick() {
    setForm(INITIAL_FORM);
    setEditingAreaId(null);
    setFormError("");
    setSuccessMessage("");
    setShowForm(true);
  }

  function handleEditClick(area) {
    setForm({
      name: area.name || "",
      location_name: area.location_name || "",
      latitude: String(area.latitude ?? ""),
      longitude: String(area.longitude ?? ""),
      radius_km: String(area.radius_km ?? "2.00"),
    });

    setEditingAreaId(area.id);
    setFormError("");
    setSuccessMessage("");
    setShowForm(true);
  }

  function validateForm() {
    const name = form.name.trim();
    const locationName = form.location_name.trim();
    const latitudeText = form.latitude.trim();
    const longitudeText = form.longitude.trim();
    const radiusText = form.radius_km.trim();

    if (!name || !locationName) {
      return "Area name and location are required.";
    }

    if (name.length > 100) {
      return "Area name cannot exceed 100 characters.";
    }

    if (locationName.length > 255) {
      return "Location name cannot exceed 255 characters.";
    }

    if (
      !latitudeText ||
      !longitudeText ||
      !radiusText
    ) {
      return "Enter latitude, longitude, and operating radius.";
    }

    const latitude = Number(latitudeText);
    const longitude = Number(longitudeText);
    const radius = Number(radiusText);

    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      return "Latitude must be between -90 and 90.";
    }

    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return "Longitude must be between -180 and 180.";
    }

    if (!Number.isFinite(radius) || radius < 0.1 || radius > 100) {
      return "Radius must be between 0.10 and 100 km.";
    }

    const latitudeDecimals = latitudeText.split(".")[1]?.length || 0;
    const longitudeDecimals = longitudeText.split(".")[1]?.length || 0;
    const radiusDecimals = radiusText.split(".")[1]?.length || 0;

    if (latitudeDecimals > 6 || longitudeDecimals > 6) {
      return "Coordinates can have a maximum of 6 decimal places.";
    }

    if (radiusDecimals > 2) {
      return "Radius can have a maximum of 2 decimal places.";
    }

    return "";
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const validationMessage = validateForm();

    if (validationMessage) {
      setFormError(validationMessage);
      return;
    }

    const payload = {
      name: form.name.trim(),
      location_name: form.location_name.trim(),
      latitude: form.latitude.trim(),
      longitude: form.longitude.trim(),
      radius_km: Number(form.radius_km).toFixed(2),
    };

    setSaving(true);
    setFormError("");
    setActionError("");
    setSuccessMessage("");

    try {
      if (editingAreaId !== null) {
        const updatedArea = await updateOperationalArea(
          businessId,
          editingAreaId,
          payload
        );

        setAreas((current) =>
          current.map((area) =>
            area.id === editingAreaId
              ? updatedArea
              : area
          )
        );

        setSuccessMessage("Operational area updated successfully.");
      } else {
        const newArea = await createOperationalArea(
          businessId,
          payload
        );

        setAreas((current) => [
          newArea,
          ...current,
        ]);

        setSuccessMessage("Operational area created successfully.");
      }

      resetForm();
    } catch (error) {
      setFormError(
        error.message ||
          "Unable to save the operational area."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(area) {
    setUpdatingAreaId(area.id);
    setActionError("");
    setSuccessMessage("");

    try {
      const updatedArea = await updateOperationalArea(
        businessId,
        area.id,
        {
          is_active: !area.is_active,
        }
      );

      setAreas((current) =>
        current.map((item) =>
          item.id === area.id
            ? updatedArea
            : item
        )
      );

      setSuccessMessage(
        updatedArea.is_active
          ? `${area.name} has been reactivated.`
          : `${area.name} has been deactivated.`
      );
    } catch (error) {
      setActionError(
        error.message ||
          "Unable to update the area's status."
      );
    } finally {
      setUpdatingAreaId(null);
    }
  }

  if (!businessId) {
    return (
        <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9] px-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-lg font-bold text-slate-900">
            Invalid business workspace
            </h1>
            <p className="mt-2 text-sm text-slate-500">
            A valid workspace ID is required to view operational areas.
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
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9]">
        <p className="text-sm font-medium text-slate-500">
          Loading operational areas...
        </p>
      </main>
    );
  }

  if (loadError || !business) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9] px-5">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">
            Unable to open workspace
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

  if (!canViewAreas) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9] px-5">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">
            Access restricted
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Your workspace role does not have access to operational-area management.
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
              {role?.replaceAll("_", " ")}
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
        {/* WORKSPACE NAVIGATION */}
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
              href={`/business/${businessId}/deliveries`}
              className="block rounded-lg px-3 py-2.5 text-slate-600 transition hover:bg-slate-50"
            >
              Delivery activity
            </Link>

            <Link
              href={`/business/${businessId}/dashboard#performance`}
              className="block rounded-lg px-3 py-2.5 text-slate-600 transition hover:bg-slate-50"
            >
              Performance
            </Link>

            <Link
              href={`/business/${businessId}/dashboard#team`}
              className="block rounded-lg px-3 py-2.5 text-slate-600 transition hover:bg-slate-50"
            >
              Team
            </Link>

            <Link
              href={`/business/${businessId}/areas`}
              className="block rounded-lg bg-teal-50 px-3 py-2.5 font-semibold text-teal-800"
            >
              Operational areas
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

              <span className="text-xs font-semibold text-slate-600">
                {business.is_active ? "Active" : "Inactive"}
              </span>
            </div>
          </div>
        </aside>

        {/* MAIN CONTENT */}
        <div className="min-w-0 space-y-6">
          {/* PAGE TITLE */}
          <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
                Business configuration
              </p>

              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                Operational areas
              </h2>

              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                Manage the locations and geographic coverage where your business operates.
              </p>
            </div>

            {canManageAreas && (
              <button
                type="button"
                onClick={handleCreateClick}
                className="rounded-xl bg-[#101c2e] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
              >
                + Add operational area
              </button>
            )}
          </section>

          {/* SUMMARY CARDS */}
          <section className="grid gap-4 sm:grid-cols-3">
            <MetricCard
              label="Total areas"
              value={areas.length}
              description="All registered operational areas"
              accent="bg-slate-500"
            />

            <MetricCard
              label="Active areas"
              value={activeAreas.length}
              description="Currently operational locations"
              accent="bg-emerald-500"
            />

            <MetricCard
              label="Inactive areas"
              value={inactiveAreas.length}
              description="Temporarily disabled locations"
              accent="bg-amber-500"
            />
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

          {/* CREATE / EDIT FORM */}
          {showForm && canManageAreas && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="mb-6 flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    {editingAreaId !== null
                      ? "Edit operational area"
                      : "Register an operational area"}
                  </h3>

                  <p className="mt-1 text-sm text-slate-500">
                    Enter the location details and geographic coverage.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 transition hover:bg-slate-100"
                >
                  Close
                </button>
              </div>

              <form onSubmit={handleSubmit}>
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    label="Area name"
                    name="name"
                    value={form.name}
                    onChange={handleFieldChange}
                    placeholder="e.g. Central Mumbai"
                    maxLength={100}
                  />

                  <FormField
                    label="Location description"
                    name="location_name"
                    value={form.location_name}
                    onChange={handleFieldChange}
                    placeholder="e.g. Andheri East, Mumbai"
                    maxLength={255}
                  />

                  <FormField
                    label="Latitude"
                    name="latitude"
                    type="number"
                    value={form.latitude}
                    onChange={handleFieldChange}
                    placeholder="e.g. 19.1136"
                    min="-90"
                    max="90"
                    step="0.000001"
                    hint="Valid range: -90 to 90"
                  />

                  <FormField
                    label="Longitude"
                    name="longitude"
                    type="number"
                    value={form.longitude}
                    onChange={handleFieldChange}
                    placeholder="e.g. 72.8697"
                    min="-180"
                    max="180"
                    step="0.000001"
                    hint="Valid range: -180 to 180"
                  />

                  <FormField
                    label="Operating radius (km)"
                    name="radius_km"
                    type="number"
                    value={form.radius_km}
                    onChange={handleFieldChange}
                    placeholder="2.00"
                    min="0.10"
                    max="100"
                    step="0.01"
                    hint="Choose a radius between 0.10 and 100 km."
                  />
                </div>

                {formError && (
                  <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {formError}
                  </div>
                )}

                <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5">
                  <button
                    type="button"
                    onClick={resetForm}
                    disabled={saving}
                    className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saving
                      ? "Saving..."
                      : editingAreaId !== null
                        ? "Save changes"
                        : "Create area"}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* AREAS LIST */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Registered locations
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  All active and inactive areas belonging to this workspace.
                </p>
              </div>

              <span className="w-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                {areas.length} total
              </span>
            </div>

            {areas.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-5 py-12 text-center">
                <h4 className="text-sm font-bold text-slate-800">
                  No operational areas yet
                </h4>

                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                  Register the locations your business operates in to establish its geographic coverage.
                </p>

                {canManageAreas && (
                  <button
                    type="button"
                    onClick={handleCreateClick}
                    className="mt-5 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800"
                  >
                    Register first area
                  </button>
                )}
              </div>
            ) : (
              <div className="grid gap-4 xl:grid-cols-2">
                {areas.map((area) => (
                  <article
                    key={area.id}
                    className="rounded-xl border border-slate-200 p-5 transition hover:border-slate-300 hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h4 className="truncate font-bold text-slate-900">
                          {area.name}
                        </h4>

                        <p className="mt-1 text-sm text-slate-500">
                          {area.location_name}
                        </p>
                      </div>

                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                          area.is_active
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {area.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-3">
                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Latitude
                        </p>
                        <p className="mt-1 text-sm font-semibold text-slate-700">
                          {area.latitude}
                        </p>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Longitude
                        </p>
                        <p className="mt-1 text-sm font-semibold text-slate-700">
                          {area.longitude}
                        </p>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Coverage radius
                        </p>
                        <p className="mt-1 text-sm font-semibold text-slate-700">
                          {Number(area.radius_km).toFixed(2)} km
                        </p>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Last updated
                        </p>
                        <p className="mt-1 text-sm font-semibold text-slate-700">
                          {formatDate(area.updated_at)}
                        </p>
                      </div>
                    </div>

                    {area.created_by_username && (
                      <p className="mt-3 text-xs text-slate-400">
                        Created by {area.created_by_username}
                      </p>
                    )}

                    {canManageAreas && (
                      <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                        <button
                          type="button"
                          onClick={() => handleEditClick(area)}
                          disabled={saving || updatingAreaId !== null}
                          className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                        >
                          Edit details
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleStatus(area)}
                          disabled={
                            saving ||
                            updatingAreaId !== null
                          }
                          className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                            area.is_active
                              ? "bg-amber-50 text-amber-800 hover:bg-amber-100"
                              : "bg-teal-50 text-teal-800 hover:bg-teal-100"
                          }`}
                        >
                          {updatingAreaId === area.id
                            ? "Updating..."
                            : area.is_active
                              ? "Deactivate"
                              : "Reactivate"}
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* ROLE INFORMATION */}
          {!canManageAreas && (
            <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-500">
              You have read-only access to operational areas. Only Owners and Managers can create, edit, or change their status.
            </div>
          )}

          <footer className="border-t border-slate-200 py-5 text-center text-xs text-slate-400">
            TrafficSense Business Workspace
          </footer>
        </div>
      </div>
    </main>
  );
}
