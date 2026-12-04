"use client";

import { use, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

import { getCurrentUser } from "@/lib/auth";

import {
  getBusinessById,
  getBusinessMembers,
  getOperationalAreas,
  getDeliveryTrips,
  getDeliveryTripAnalytics,
  createDeliveryTrip,
  completeDeliveryTrip,
} from "@/lib/business";

import LocationAutocomplete from "@/components/portal/LocationAutocomplete";

import BusinessLogoutButton from "@/components/business/BusinessLogoutButton";

const MANAGEMENT_ROLES = ["owner", "manager", "dispatcher"];

// ============================================================
// DATE AND DISPLAY HELPERS
// ============================================================

function getLocalDateTimeInputValue() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;

  return new Date(now.getTime() - offset)
    .toISOString()
    .slice(0, 16);
}

function formatDateTime(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDistance(value) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  return `${Number(value).toFixed(2)} km`;
}

// ============================================================
// REUSABLE UI COMPONENTS
// ============================================================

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

function EmptyState({ message }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-4 py-12 text-center">
      <p className="text-sm font-medium text-slate-600">
        {message}
      </p>
    </div>
  );
}

function ErrorState({ message, onRetry }) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-5">
      <p className="text-sm font-semibold text-red-800">
        Unable to load delivery activity
      </p>

      <p className="mt-1 text-sm text-red-700">
        {message}
      </p>

      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-lg bg-[#101c2e] px-4 py-2 text-xs font-semibold text-white"
      >
        Try again
      </button>
    </div>
  );
}

// ============================================================
// MAIN DELIVERY ACTIVITY PAGE
// ============================================================

export default function BusinessDeliveriesPage() {
  const params = useParams();

  const businessId = Array.isArray(params?.businessId)
    ? params.businessId[0]
    : params?.businessId;

  // ----------------------------------------------------------
  // WORKSPACE AND USER STATE
  // ----------------------------------------------------------

  const [business, setBusiness] = useState(null);
  const [currentUsername, setCurrentUsername] = useState("");

  const [members, setMembers] = useState([]);
  const [areas, setAreas] = useState([]);

  // ----------------------------------------------------------
  // DELIVERY TRIP DATA
  // ----------------------------------------------------------

  const [trips, setTrips] = useState([]);
  const [analytics, setAnalytics] = useState(null);

  // ----------------------------------------------------------
  // TRIP RECORDING FORM STATE
  // ----------------------------------------------------------

  const [showCreateForm, setShowCreateForm] = useState(false);

  const [selectedOriginLocation, setSelectedOriginLocation] =
    useState(null);

  const [selectedDestinationLocation, setSelectedDestinationLocation] =
    useState(null);

  const [originLocationInputKey, setOriginLocationInputKey] =
    useState(0);

  const [destinationLocationInputKey, setDestinationLocationInputKey] =
    useState(0);

  const [createForm, setCreateForm] = useState(() => ({
    delivery_partner_username: "",
    origin_area: "",
    destination_area: "",
    recording_mode: "normal", // recording_mode: distinguishes normal and historical recording.
    started_at: getLocalDateTimeInputValue(),
    completed_at: "", // completed_at: stores the historical completion date and time.
    distance_km: "",
    notes: "",
  }));

  const [creatingTrip, setCreatingTrip] = useState(false);
  const [createTripError, setCreateTripError] = useState("");
  const [createTripSuccess, setCreateTripSuccess] = useState("");

  // ----------------------------------------------------------
  // TRIP COMPLETION FORM STATE
  // ----------------------------------------------------------
  const [showCompletionFormForTripId, setShowCompletionFormForTripId] = useState(null);
  const [completionForm, setCompletionForm] = useState({
    distance_km: "",
    notes: "",
  });
  const [completingTripId, setCompletingTripId] = useState(null);
  const [completionError, setCompletionError] = useState("");
  const [completionSuccess, setCompletionSuccess] = useState("");

  // ----------------------------------------------------------
  // FILTER STATE
  // ----------------------------------------------------------

  const [filters, setFilters] = useState({
    delivery_partner_username: "",
    date_from: "",
    date_to: "",
  });

  const [appliedFilters, setAppliedFilters] = useState({
    delivery_partner_username: "",
    date_from: "",
    date_to: "",
  });

  // ----------------------------------------------------------
  // PAGE STATE
  // ----------------------------------------------------------

  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [tripError, setTripError] = useState("");
  const [analyticsError, setAnalyticsError] = useState("");

  const [retryCount, setRetryCount] = useState(0);

  // ----------------------------------------------------------
  // ROLE AND OPERATIONAL DATA
  // ----------------------------------------------------------

  const canViewManagementData = MANAGEMENT_ROLES.includes(
    business?.membership_role
  );

  const activePartners = members.filter(
    (member) =>
      member.is_active &&
      member.role === "delivery_partner"
  );

  const activeAreas = areas.filter(
    (area) => area.is_active
  );

  // ==========================================================
  // LOAD PAGE DATA
  // ==========================================================

  const loadPage = useCallback(async (signal) => {
    try {
      // First retrieve the current business workspace.
      const workspace = await getBusinessById(
        businessId,
        { signal }
      );

      const session = await getCurrentUser();

      if (!session?.authenticated || !session?.user?.username) {
        throw new Error("Unable to identify the current user.");
      }

      if (signal.aborted) return;

      setBusiness(workspace);
      setCurrentUsername(session.user.username);

      const canManage = MANAGEMENT_ROLES.includes(
        workspace.membership_role
      );

      // Delivery Partners cannot filter by another partner.
      const tripFilters = canManage
        ? appliedFilters
        : {
            date_from: appliedFilters.date_from,
            date_to: appliedFilters.date_to,
          };

      // Every role can access its permitted trips and analytics.
      const requests = [
        getDeliveryTrips(businessId, {
          signal,
          filters: tripFilters,
        }),

        getDeliveryTripAnalytics(businessId, {
          signal,
          filters: tripFilters,
        }),
      ];

      // Management roles can also access team and area information.
      if (canManage) {
        requests.push(
          getBusinessMembers(businessId, { signal }),
          getOperationalAreas(businessId, { signal })
        );
      }

      const results = await Promise.allSettled(requests);

      if (signal.aborted) return;

      // DELIVERY TRIPS
      if (results[0].status === "fulfilled") {
        setTrips(results[0].value);
        setTripError("");
      } else {
        setTrips([]);

        setTripError(
          results[0].reason?.message ||
          "Unable to load delivery trips."
        );
      }

      // ANALYTICS
      if (results[1].status === "fulfilled") {
        setAnalytics(results[1].value);
        setAnalyticsError("");
      } else {
        setAnalytics(null);

        setAnalyticsError(
          results[1].reason?.message ||
          "Unable to load delivery analytics."
        );
      }

      // TEAM MEMBERS
      if (canManage && results[2]) {
        if (results[2].status === "fulfilled") {
          setMembers(results[2].value);
        } else {
          setMembers([]);
        }
      } else {
        setMembers([]);
      }

      // OPERATIONAL AREAS
      if (canManage && results[3]) {
        if (results[3].status === "fulfilled") {
          setAreas(results[3].value);
        } else {
          setAreas([]);
        }
      } else {
        setAreas([]);
      }
    } catch (error) {
      if (signal.aborted || error.name === "AbortError") return;

      setPageError(
        error.message || "Unable to load this workspace."
      );
    } finally {
      if (!signal.aborted) {
        setLoading(false);
      }
    }
  }, [businessId, appliedFilters]);

  // ----------------------------------------------------------
  // PAGE DATA EFFECT
  // ----------------------------------------------------------

  useEffect(() => {
    if (!businessId) return;

    const controller = new AbortController();

    Promise.resolve().then(() => {
      if (!controller.signal.aborted) {
        loadPage(controller.signal);
      }
    });

    return () => {
      controller.abort();
    };
  }, [businessId, loadPage, retryCount]);

  // ==========================================================
  // FILTER HANDLERS
  // ==========================================================

  function applyFilters(event) {
    event.preventDefault();

    if (
      filters.date_from &&
      filters.date_to &&
      filters.date_from > filters.date_to
    ) {
      setPageError("Start date cannot be later than end date.");
      return;
    }

    setLoading(true);
    setTripError("");
    setAnalyticsError("");
    setPageError("");

    setAppliedFilters({ ...filters });
  }

  function resetFilters() {
    const emptyFilters = {
      delivery_partner_username: "",
      date_from: "",
      date_to: "",
    };

    setLoading(true);
    setTripError("");
    setAnalyticsError("");
    setPageError("");

    setFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
  }

  function refreshPage() {
    setLoading(true);
    setPageError("");
    setTripError("");
    setAnalyticsError("");

    setRetryCount((count) => count + 1);
  }

  // ==========================================================
  // TRIP FORM FIELD HANDLERS
  // ==========================================================

  function handleTripFieldChange(event) {
    const { name, value } = event.target;

    setCreateForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  // Selecting an operational area automatically fills the
  // corresponding location name and coordinates.

  function handleOperationalAreaChange(side, areaId) {
    const area = activeAreas.find(
      (item) => String(item.id) === areaId
    );

    setCreateForm((current) => ({
      ...current,
      [`${side}_area`]: areaId,
    }));

    const selectedLocation = area
      ? {
          formatted: area.location_name,
          lat: area.latitude,
          lon: area.longitude,
          place_id: `operational-area-${area.id}`,
        }
      : null;

    if (side === "origin") {
      setSelectedOriginLocation(selectedLocation);

      setOriginLocationInputKey(
        (key) => key + 1
      );
    } else {
      setSelectedDestinationLocation(selectedLocation);

      setDestinationLocationInputKey(
        (key) => key + 1
      );
    }
  }

  // Manual location selection removes any previous area association.

  function handleOriginLocationSelect(location) {
    setSelectedOriginLocation(location);

    setCreateForm((current) => ({
      ...current,
      origin_area: "",
    }));
  }

  function handleDestinationLocationSelect(location) {
    setSelectedDestinationLocation(location);

    setCreateForm((current) => ({
      ...current,
      destination_area: "",
    }));
  }

  // ==========================================================
  // CREATE DELIVERY TRIP
  // ==========================================================

  async function handleCreateTrip(event) {
    event.preventDefault();

    setCreateTripError("");
    setCreateTripSuccess("");

    // Delivery Partners are automatically assigned to themselves.
    const partnerUsername = canViewManagementData
      ? createForm.delivery_partner_username.trim()
      : currentUsername.trim();

    if (!partnerUsername) {
      setCreateTripError(
        "Please select an active delivery partner."
      );
      return;
    }

    // Verify that a management user selected an active partner
    // from the currently loaded business membership list.
    if (
      canViewManagementData &&
      !activePartners.some(
        (partner) => partner.username === partnerUsername
      )
    ) {
      setCreateTripError(
        "Please select a valid active delivery partner."
      );
      return;
    }

    if (!selectedOriginLocation || !selectedDestinationLocation) {
      setCreateTripError(
        "Please select both origin and destination locations from the suggestions."
      );
      return;
    }

    const originName = selectedOriginLocation.formatted?.trim();
    const destinationName = selectedDestinationLocation.formatted?.trim();

    if (!originName || !destinationName) {
      setCreateTripError(
        "Both location names are required."
      );
      return;
    }

    if (originName.length > 255 || destinationName.length > 255) {
      setCreateTripError(
        "Location descriptions cannot exceed 255 characters."
      );
      return;
    }

    const originLatitude = Number(selectedOriginLocation.lat);
    const originLongitude = Number(selectedOriginLocation.lon);

    const destinationLatitude = Number(selectedDestinationLocation.lat);
    const destinationLongitude = Number(selectedDestinationLocation.lon);

    if (
      !Number.isFinite(originLatitude) ||
      originLatitude < -90 ||
      originLatitude > 90 ||
      !Number.isFinite(originLongitude) ||
      originLongitude < -180 ||
      originLongitude > 180
    ) {
      setCreateTripError(
        "The origin coordinates are invalid."
      );
      return;
    }

    if (
      !Number.isFinite(destinationLatitude) ||
      destinationLatitude < -90 ||
      destinationLatitude > 90 ||
      !Number.isFinite(destinationLongitude) ||
      destinationLongitude < -180 ||
      destinationLongitude > 180
    ) {
      setCreateTripError(
        "The destination coordinates are invalid."
      );
      return;
    }

    if (!createForm.started_at) {
      setCreateTripError(
        "Please enter the trip starting time."
      );
      return;
    }

    const startedAt = new Date(createForm.started_at);

    if (Number.isNaN(startedAt.getTime())) {
      setCreateTripError(
        "Please enter a valid starting time."
      );
      return;
    }

    const isHistoricalEntry =
      canViewManagementData &&
      createForm.recording_mode === "historical";

    let completedAt = null;
    let historicalDistanceKm = null;

    if (isHistoricalEntry) {
      if (!createForm.completed_at) {
        setCreateTripError(
          "Please enter the trip completion time."
        );
        return;
      }

      completedAt = new Date(createForm.completed_at);

      if (Number.isNaN(completedAt.getTime())) {
        setCreateTripError(
          "Please enter a valid completion time."
        );
        return;
      }

      if (completedAt <= startedAt) {
        setCreateTripError(
          "Completion time must be later than the starting time."
        );
        return;
      }

      if (completedAt > new Date()) {
        setCreateTripError(
          "Completion time cannot be in the future."
        );
        return;
      }

      const rawDistance = createForm.distance_km.trim();

      if (rawDistance !== "") {
        const parsedDistance = Number(rawDistance);

        if (
          !Number.isFinite(parsedDistance) ||
          parsedDistance <= 0 ||
          parsedDistance > 99999.99 ||
          !/^\d+(\.\d{1,2})?$/.test(rawDistance)
        ) {
          setCreateTripError(
            "Distance must be a valid positive number with no more than two decimal places."
          );
          return;
        }

        historicalDistanceKm = parsedDistance;
      }
    }


    // Prepare the payload expected by DeliveryTripCreateSerializer.
    const payload = {
      delivery_partner_username: partnerUsername,

      origin_area: createForm.origin_area
        ? Number(createForm.origin_area)
        : null,

      destination_area: createForm.destination_area
        ? Number(createForm.destination_area)
        : null,

      origin_location: originName,
      origin_latitude: originLatitude.toFixed(6),
      origin_longitude: originLongitude.toFixed(6),

      destination_location: destinationName,
      destination_latitude: destinationLatitude.toFixed(6),
      destination_longitude: destinationLongitude.toFixed(6),

      started_at: startedAt.toISOString(),
      ...(isHistoricalEntry && {
        completed_at: completedAt.toISOString(),
      }),
      ...(historicalDistanceKm !== null && {
        distance_km: historicalDistanceKm.toFixed(2),
      }),
      notes: createForm.notes.trim(),
    };

    setCreatingTrip(true);

    try {
      const createdTrip = await createDeliveryTrip(
        businessId,
        payload
      );

      setCreateTripSuccess(
        isHistoricalEntry
          ? `Historical delivery trip #${createdTrip.id} was recorded as completed successfully.`
          : `Delivery trip #${createdTrip.id} was recorded successfully and is now in progress.`
      );

      setShowCreateForm(false);

      setSelectedOriginLocation(null);
      setSelectedDestinationLocation(null);

      setOriginLocationInputKey((key) => key + 1);
      setDestinationLocationInputKey((key) => key + 1);

      setCreateForm({
        delivery_partner_username: "",
        origin_area: "",
        destination_area: "",
        recording_mode: "normal",
        started_at: getLocalDateTimeInputValue(),
        completed_at: "",
        distance_km: "",
        notes: "",
      });

      // Refresh trip records, metrics and analytics.
      refreshPage();
    } catch (error) {
      setCreateTripError(
        error.message || "Unable to record the delivery trip."
      );
    } finally {
      setCreatingTrip(false);
    }
  }

  // ==========================================================
  // COMPLETE DELIVERY TRIP
  // ==========================================================

  async function handleCompleteTrip(event, tripId) {
    event.preventDefault();

    setCompletionError("");
    setCompletionSuccess("");

    // Validate optional distance.
    const rawDistance = completionForm.distance_km.trim();

    let distanceKm = null;

    if (rawDistance !== "") {
      distanceKm = Number(rawDistance);

      if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
        setCompletionError(
          "Distance must be a valid number greater than zero."
        );
        return;
      }
    }

    // Build the completion payload.
    const payload = {};

    if (distanceKm !== null) {
      payload.distance_km = distanceKm;
    }

    const completionNotes = completionForm.notes.trim();

    if (completionNotes) {
      payload.notes = completionNotes;
    }

    setCompletingTripId(tripId);

    try {
      await completeDeliveryTrip(
        businessId,
        tripId,
        payload
      );

      setCompletionSuccess(
        `Delivery trip #${tripId} was completed successfully.`
      );

      setShowCompletionFormForTripId(null);

      setCompletionForm({
        distance_km: "",
        notes: "",
      });

      // Refresh trip records, metrics and analytics.
      refreshPage();
    } catch (error) {
      setCompletionError(
        error.message ||
          "Unable to complete the delivery trip."
      );
    } finally {
      setCompletingTripId(null);
    }
  }

  function handleCompletionFieldChange(event) {
    const { name, value } = event.target;

    setCompletionForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  function openCompletionForm(tripId) {
    setCompletionError("");
    setCompletionSuccess("");

    setCompletionForm({
      distance_km: "",
      notes: "",
    });

    setShowCompletionFormForTripId(tripId);
  }

  function closeCompletionForm() {
    setShowCompletionFormForTripId(null);
    setCompletionError("");

    setCompletionForm({
      distance_km: "",
      notes: "",
    });
  }

  // ==========================================================
  // LOADING STATE
  // ==========================================================

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9]">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-slate-200 border-t-teal-600" />

          <p className="mt-4 text-sm font-medium text-slate-600">
            Loading delivery activity...
          </p>
        </div>
      </main>
    );
  }

  // ==========================================================
  // PAGE ERROR STATE
  // ==========================================================

  if (pageError || !business) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9] p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Delivery activity unavailable
          </h1>

          <p className="mt-3 text-sm text-slate-500">
            {pageError || "Business workspace could not be found."}
          </p>

          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={refreshPage}
              className="rounded-lg bg-[#101c2e] px-4 py-2.5 text-sm font-semibold text-white"
            >
              Try again
            </button>

            <Link
              href="/business"
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"
            >
              Workspaces
            </Link>
          </div>
        </div>
      </main>
    );
  }

  // ==========================================================
  // ANALYTICS AND SUMMARY VALUES
  // ==========================================================

  const summary = analytics?.summary || {};

  const totalTrips = summary.total_trips ?? trips.length;

  const completedTrips =
    summary.completed_trips ??
    trips.filter((trip) => trip.completed_at).length;

  const inProgressTrips =
    summary.in_progress_trips ??
    trips.filter((trip) => !trip.completed_at).length;

  const completionRate = Number(
    summary.completion_rate || 0
  );

  // ==========================================================
  // PAGE UI
  // ==========================================================

  return (
    <main className="min-h-screen bg-[#f1f5f9] text-slate-900">

      {/* ================================================== */}
      {/* BUSINESS HEADER */}
      {/* ================================================== */}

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
              {business.membership_role?.replaceAll("_", " ")}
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

        {/* ================================================== */}
        {/* SIDEBAR NAVIGATION */}
        {/* ================================================== */}

        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="mb-3 px-3 text-[10px] font-bold tracking-[0.18em] text-slate-400">
            WORKSPACE
          </p>

          <nav className="space-y-1 text-sm">
            <Link
              href={`/business/${businessId}/dashboard`}
              className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50"
            >
              Overview
            </Link>

            <Link
              href={`/business/${businessId}/deliveries`}
              className="block rounded-lg bg-teal-50 px-3 py-2.5 font-semibold text-teal-800"
            >
              Delivery activity
            </Link>

            {canViewManagementData && (
              <>
                <Link
                  href={`/business/${businessId}/team`}
                  className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50"
                >
                  Team
                </Link>

                <Link
                  href={`/business/${businessId}/areas`}
                  className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50"
                >
                  Operational areas
                </Link>
              </>
            )}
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

        {/* ================================================== */}
        {/* MAIN PAGE CONTENT */}
        {/* ================================================== */}

        <div className="min-w-0 space-y-6">

          {/* PAGE HEADING */}

          <section>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold tracking-wider text-teal-700">
                  BUSINESS OPERATIONS
                </p>

                <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Delivery activity
                </h2>

                <p className="mt-2 text-sm text-slate-500">
                  Track delivery trips, monitor completion and review delivery performance.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm((current) => !current);
                    setCreateTripError("");
                  }}
                  className="rounded-lg bg-[#101c2e] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                >
                  {showCreateForm
                    ? "Close form"
                    : "+ Record delivery trip"}
                </button>

                <button
                  type="button"
                  onClick={refreshPage}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Refresh data
                </button>
              </div>
            </div>
          </section>

          {/* ================================================== */}
          {/* CREATE DELIVERY TRIP */}
          {/* ================================================== */}

          {createTripSuccess && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800"
            >
              {createTripSuccess}
            </div>
          )}

          {showCreateForm && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">

              <div className="mb-5">
                <p className="text-xs font-bold tracking-wider text-teal-700">
                  NEW DELIVERY RECORD
                </p>

                <h3 className="mt-2 text-lg font-bold text-slate-900">
                  Record a delivery trip
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  Enter the delivery partner, journey locations and starting time.
                </p>
              </div>

              <form
                onSubmit={handleCreateTrip}
                className="space-y-6"
              >

                {/* DELIVERY PARTNER */}

                <div>
                  {canViewManagementData ? (
                    <>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                        Delivery partner
                      </label>

                      <select
                        name="delivery_partner_username"
                        value={createForm.delivery_partner_username}
                        onChange={handleTripFieldChange}
                        required
                        disabled={
                          creatingTrip ||
                          activePartners.length === 0
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-500 disabled:bg-slate-50"
                      >
                        <option value="">
                          Select delivery partner
                        </option>

                        {activePartners.map((partner) => (
                          <option
                            key={partner.id}
                            value={partner.username}
                          >
                            {partner.username}
                          </option>
                        ))}
                      </select>

                      {activePartners.length === 0 && (
                        <p className="mt-2 text-xs text-amber-700">
                          No active delivery partners are available in this workspace.
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                        Delivery partner
                      </label>

                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-700">
                        {currentUsername}

                        <span className="ml-2 text-xs text-slate-400">
                          (Your account)
                        </span>
                      </div>
                    </>
                  )}
                </div>

                {/* RECORDING MODE - MANAGEMENT ONLY */}
                {canViewManagementData && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                      Recording mode
                    </label>
                    <select
                      name="recording_mode"
                      value={createForm.recording_mode}
                      onChange={handleTripFieldChange}
                      disabled={creatingTrip}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-500 sm:max-w-md"
                    >
                      <option value="normal">
                        Normal delivery
                      </option>
                      <option value="historical">
                        Historical completed delivery
                      </option>
                    </select>
                    <p className="mt-1.5 text-xs text-slate-400">
                      {createForm.recording_mode === "historical"
                        ? "Record a delivery that has already been completed."
                        : "The trip will remain in progress until it is marked as completed."}
                    </p>
                  </div>
                )}

                {/* ORIGIN AND DESTINATION */}
                <div className="grid gap-6 lg:grid-cols-2">

                  {/* ORIGIN */}

                  <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Origin
                      </h4>

                      <p className="mt-1 text-xs text-slate-500">
                        Where did the delivery journey begin?
                      </p>
                    </div>

                    {canViewManagementData &&
                      activeAreas.length > 0 && (
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                            Operational area (optional)
                          </label>

                          <select
                            value={createForm.origin_area}
                            onChange={(event) =>
                              handleOperationalAreaChange(
                                "origin",
                                event.target.value
                              )
                            }
                            disabled={creatingTrip}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-500"
                          >
                            <option value="">
                              Choose an area or search manually
                            </option>

                            {activeAreas.map((area) => (
                              <option
                                key={area.id}
                                value={area.id}
                              >
                                {area.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                    <LocationAutocomplete
                      key={`origin-${originLocationInputKey}`}
                      inputId="delivery-trip-origin"
                      selectedLocation={selectedOriginLocation}
                      onLocationSelect={handleOriginLocationSelect}
                      disabled={creatingTrip}
                      label="Origin location"
                      placeholder="Search the starting location..."
                    />
                  </div>

                  {/* DESTINATION */}

                  <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Destination
                      </h4>

                      <p className="mt-1 text-xs text-slate-500">
                        Where was the delivery headed?
                      </p>
                    </div>

                    {canViewManagementData &&
                      activeAreas.length > 0 && (
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                            Operational area (optional)
                          </label>

                          <select
                            value={createForm.destination_area}
                            onChange={(event) =>
                              handleOperationalAreaChange(
                                "destination",
                                event.target.value
                              )
                            }
                            disabled={creatingTrip}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-500"
                          >
                            <option value="">
                              Choose an area or search manually
                            </option>

                            {activeAreas.map((area) => (
                              <option
                                key={area.id}
                                value={area.id}
                              >
                                {area.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                    <LocationAutocomplete
                      key={`destination-${destinationLocationInputKey}`}
                      inputId="delivery-trip-destination"
                      selectedLocation={selectedDestinationLocation}
                      onLocationSelect={handleDestinationLocationSelect}
                      disabled={creatingTrip}
                      label="Destination location"
                      placeholder="Search the destination..."
                    />
                  </div>
                </div>

                {/* TRIP START TIME */}

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Trip starting date and time
                  </label>

                  <input
                    type="datetime-local"
                    name="started_at"
                    value={createForm.started_at}
                    onChange={handleTripFieldChange}
                    max={getLocalDateTimeInputValue()}
                    required
                    disabled={creatingTrip}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-teal-500 sm:max-w-md"
                  />

                  <p className="mt-1.5 text-xs text-slate-400">
                    Future starting times are not allowed.
                  </p>
                </div>

                {/* HISTORICAL COMPLETION TIME */}
                {canViewManagementData && createForm.recording_mode === "historical" && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                      Trip completion date and time
                    </label>
                    <input
                      type="datetime-local"
                      name="completed_at"
                      value={createForm.completed_at}
                      onChange={handleTripFieldChange}
                      min={createForm.started_at}
                      max={getLocalDateTimeInputValue()}
                      required
                      disabled={creatingTrip}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-teal-500 sm:max-w-md"
                    />
                    <p className="mt-1.5 text-xs text-slate-400">
                      Completion must be later than the starting time and cannot be in the future.
                    </p>
                  </div>
                )}

                {/* HISTORICAL DELIVERY DISTANCE */}
                {canViewManagementData && createForm.recording_mode === "historical" && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                      Delivery distance (km)
                      <span className="ml-1 font-normal text-slate-400">
                        Optional
                      </span>
                    </label>
                    <input
                      type="number"
                      name="distance_km"
                      min="0.01"
                      max="99999.99"
                      step="0.01"
                      value={createForm.distance_km}
                      onChange={handleTripFieldChange}
                      disabled={creatingTrip}
                      placeholder="e.g. 5.50"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-teal-500 sm:max-w-md"
                    />
                    <p className="mt-1.5 text-xs text-slate-400">
                      Enter the actual journey distance, if available.
                    </p>
                  </div>
                )}

                {/* NOTES */}
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Notes (optional)
                  </label>

                  <textarea
                    name="notes"
                    value={createForm.notes}
                    onChange={handleTripFieldChange}
                    rows={3}
                    disabled={creatingTrip}
                    placeholder="Add delivery instructions or other relevant information..."
                    className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-teal-500"
                  />
                </div>

                {/* FORM ERROR */}

                {createTripError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                  >
                    {createTripError}
                  </div>
                )}

                {/* FORM ACTIONS */}

                <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(false)}
                    disabled={creatingTrip}
                    className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={
                      creatingTrip ||
                      (canViewManagementData &&
                        activePartners.length === 0)
                    }
                    className="rounded-lg bg-[#101c2e] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {creatingTrip
                      ? "Recording trip..."
                      : "Record trip"}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* ================================================== */}
          {/* SUMMARY METRICS */}
          {/* ================================================== */}

          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Total trips"
              value={totalTrips}
              description="Trips in the selected period"
              accent="bg-blue-500"
            />

            <MetricCard
              label="Completed"
              value={completedTrips}
              description="Successfully completed trips"
              accent="bg-emerald-500"
            />

            <MetricCard
              label="In progress"
              value={inProgressTrips}
              description="Trips awaiting completion"
              accent="bg-amber-500"
            />

            <MetricCard
              label="Completion rate"
              value={`${completionRate.toFixed(1)}%`}
              description="Completed trips as a share of total"
              accent="bg-teal-500"
            />
          </section>

          {/* ================================================== */}
          {/* FILTERS */}
          {/* ================================================== */}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4">
              <h3 className="text-base font-bold text-slate-900">
                Filter delivery trips
              </h3>

              <p className="mt-1 text-sm text-slate-500">
                Narrow activity by delivery partner or reporting dates.
              </p>
            </div>

            <form
              onSubmit={applyFilters}
              className="grid gap-4 md:grid-cols-2 xl:grid-cols-4"
            >
              {canViewManagementData && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Delivery partner
                  </label>

                  <select
                    value={filters.delivery_partner_username}
                    onChange={(event) =>
                      setFilters((current) => ({
                        ...current,
                        delivery_partner_username: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-500"
                  >
                    <option value="">All partners</option>

                    {activePartners.map((partner) => (
                      <option
                        key={partner.id}
                        value={partner.username}
                      >
                        {partner.username}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  From date
                </label>

                <input
                  type="date"
                  value={filters.date_from}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      date_from: event.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-teal-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  To date
                </label>

                <input
                  type="date"
                  value={filters.date_to}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      date_to: event.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-teal-500"
                />
              </div>

              <div className="flex items-end gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-[#101c2e] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                >
                  Apply filters
                </button>

                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Reset
                </button>
              </div>
            </form>
          </section>

          {/* ================================================== */}
          {/* DELIVERY TRIP DIRECTORY */}
          {/* ================================================== */}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Delivery trips
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  Detailed records of delivery journeys.
                </p>
              </div>

              <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                {trips.length} records
              </span>
            </div>

            {completionSuccess && (
                <div
                  role="status"
                  className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700"
                >
                    {completionSuccess}
                </div>
            )}

            {tripError ? (
              <ErrorState
                message={tripError}
                onRetry={refreshPage}
              />
            ) : trips.length === 0 ? (
              <EmptyState
                message="No delivery trips found for the selected filters."
              />
            ) : (
              <div className="space-y-3">
                {trips.map((trip) => {
                  const completed = Boolean(trip.completed_at);

                  return (
                    <article
                      key={trip.id}
                      className="rounded-xl border border-slate-200 p-4 transition hover:border-teal-200"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-bold tracking-wide text-slate-400">
                            TRIP #{trip.id}
                          </p>

                          <h4 className="mt-1 text-sm font-bold text-slate-900">
                            {trip.origin_location || "Origin not provided"}

                            <span className="mx-2 text-teal-600">
                              →
                            </span>

                            {trip.destination_location ||
                              "Destination not provided"}
                          </h4>
                        </div>

                        <span
                          className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                            completed
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {completed ? "Completed" : "In progress"}
                        </span>
                      </div>

                      <div className="mt-4 grid gap-3 text-xs text-slate-500 sm:grid-cols-2 xl:grid-cols-4">
                        <div>
                          <p className="font-semibold text-slate-400">
                            Delivery partner
                          </p>

                          <p className="mt-1 font-medium text-slate-700">
                            {trip.delivery_partner_username || "—"}
                          </p>
                        </div>

                        <div>
                          <p className="font-semibold text-slate-400">
                            Started
                          </p>

                          <p className="mt-1 font-medium text-slate-700">
                            {formatDateTime(trip.started_at)}
                          </p>
                        </div>

                        <div>
                          <p className="font-semibold text-slate-400">
                            Distance
                          </p>

                          <p className="mt-1 font-medium text-slate-700">
                            {formatDistance(trip.distance_km)}
                          </p>
                        </div>

                        <div>
                          <p className="font-semibold text-slate-400">
                            Completed at
                          </p>

                          <p className="mt-1 font-medium text-slate-700">
                            {formatDateTime(trip.completed_at)}
                          </p>
                        </div>
                      </div>

                      {trip.notes && (
                        <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                          {trip.notes}
                        </p>
                      )}

                      {/* TRIP COMPLETION ACTION */}
                      {!completed &&
                        (canViewManagementData || trip.delivery_partner_username === currentUsername) && (
                            <div className="mt-4 border-t border-slate-100 pt-4">
                                {showCompletionFormForTripId === trip.id ? (
                                    <form
                                      onSubmit={(event) => handleCompleteTrip(event, trip.id)}
                                      className="space-y-4 rounded-xl bg-slate-50 p-4"
                                    >
                                        <div>
                                            <h5 className="text-sm font-bold text-slate-900">
                                                Complete delivry trip #{trip.id}
                                            </h5>
                                            <p className="mt-1 text-xs text-slate-500">
                                                Record the final delivery details before completing this trip.
                                            </p>
                                        </div>
                                        {/* FINAL DISTANCE */}
                                        <div>
                                            <label
                                              htmlFor={`completion-distance-${trip.id}`}
                                              className="mb-1.5 block text-xs font-semibold text-slate-600"
                                            >
                                                Final distance (km)
                                                <span className="ml-1 font-normal text-slate-400">
                                                    Optional
                                                </span>
                                            </label>
                                            <input
                                              id={`completion-distance-${trip.id}`}
                                              type="number"
                                              name="distance_km"
                                              min="0.01"
                                              step="0.01"
                                              value={completionForm.distance_km}
                                              onChange={handleCompletionFieldChange}
                                              disabled={completingTripId === trip.id}
                                              placeholder="e.g. 4.75"
                                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-500 disabled:bg-slate-100 sm:max-w-xs"
                                            />
                                        </div>
                                        {/* COMPLETION NOTES */}
                                        <div>
                                            <label
                                              htmlFor={`completion-notes-${trip.id}`}
                                              className="mb-1.5 block text-xs font-semibold text-slate-600"
                                            >
                                                Update trip notes
                                                <span className="ml-1 font-normal text-slate-400">
                                                    Optional
                                                </span>
                                            </label>
                                            <textarea
                                              id={`completion-notes-${trip.id}`}
                                              name="notes"
                                              rows={3}
                                              value={completionForm.notes}
                                              onChange={handleCompletionFieldChange}
                                              disabled={completingTripId === trip.id}
                                              placeholder="Add final delivery remarks..."
                                              className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-500"
                                            />
                                            <p className="mt-1 text-xs text-slate-400">
                                                Leave blank to preserve the exisitng trip notes.
                                            </p>
                                        </div>
                                        {/* COMPLETION ERROR */}
                                        {completionError && (
                                            <div
                                              role="alert"
                                              className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
                                            >
                                                {completionError}
                                            </div>
                                        )}
                                        {/* FORM ACTIONS */}
                                        <div className="flex flex-wrap gap-2">
                                            <button
                                              type="submit"
                                              disabled={completingTripId === trip.id}
                                              className="rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                                            >
                                                {completingTripId === trip.id
                                                  ? "Completing..."
                                                  : "Confirm completion"
                                                }
                                            </button>
                                            <button
                                              type="button"
                                              onClick={closeCompletionForm}
                                              disabled={completingTripId === trip.id}
                                              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 disabled:opacity-60">
                                                Cancel
                                            </button>
                                        </div>
                                    </form>
                                ) : (
                                    <button
                                      type="button"
                                      onClick={() => openCompletionForm(trip.id)}
                                      disabled={completingTripId !== null}
                                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50">
                                        Mark as completed
                                    </button>
                                )}
                            </div>
                        )
                      }
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* ================================================== */}
          {/* DELIVERY ANALYTICS */}
          {/* ================================================== */}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-base font-bold text-slate-900">
              Delivery performance
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Performance information for the selected reporting period.
            </p>

            {analyticsError ? (
              <div className="mt-4">
                <ErrorState
                  message={analyticsError}
                  onRetry={refreshPage}
                />
              </div>
            ) : (
              <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">

                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs font-semibold text-slate-500">
                    Total recorded distance
                  </p>

                  <p className="mt-2 text-xl font-bold text-slate-900">
                    {formatDistance(
                      summary.total_recorded_distance_km
                    )}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs font-semibold text-slate-500">
                    Average distance per trip
                  </p>

                  <p className="mt-2 text-xl font-bold text-slate-900">
                    {formatDistance(
                      summary.average_recorded_distance_km
                    )}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs font-semibold text-slate-500">
                    Average completion time
                  </p>

                  <p className="mt-2 text-xl font-bold text-slate-900">
                    {summary.average_duration_seconds == null
                      ? "—"
                      : `${Math.round(
                          summary.average_duration_seconds / 60
                        )} min`}
                  </p>
                </div>

              </div>
            )}
          </section>

          {/* ================================================== */}
          {/* DELIVERY WORKFLOW */}
          {/* ================================================== */}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-bold tracking-wider text-teal-700">
              DELIVERY WORKFLOW
            </p>
            <h3 className="mt-2 text-base font-bold text-slate-900">
              From trip recording to performance tracking
            </h3>
            <p className="mt-1 text-sm text-slate-600">
                Manage delivery journeys throughout their lifecycle.
                Record trips, confirm completion, and monitor delivery performance.
            </p>
            <div className="mt-5 grid gap-3 md:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-bold text-teal-700">01</p>
                    <h4 className="mt-2 text-sm font-bold text-slate-900">
                        Record trips
                    </h4>
                    <p className="mt-1 text-xs leading-5 text-slate-600">
                        Capture delivery partners, routes, start times, and trip notes.
                    </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-bold text-teal-700">02</p>
                    <h4 className="mt-2 text-sm font-bold text-slate-900">
                        Complete trips
                    </h4>
                    <p className="mt-1 text-xs leading-5 text-slate-600">
                        Record completion and optionally provide distance and notes.
                    </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-bold text-teal-700">03</p>
                    <h4 className="mt-2 text-sm font-bold text-slate-900">
                        Review performance
                    </h4>
                    <p className="mt-1 text-xs leading-5 text-slate-600">
                        Monitor trip counts, completion rates, distances, and durations.
                    </p>
                </div>
            </div>
          </section>

        </div>
      </div>
    </main>
  );
}
