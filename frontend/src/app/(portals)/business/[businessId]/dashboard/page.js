"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import BusinessLogoutButton from "@/components/business/BusinessLogoutButton";

import {
  getBusinessById,
  getBusinessMembers,
  getOperationalAreas,
  getBusinessTrafficDisruptions,
  getDeliveryTrips,
  getDeliveryTripAnalytics,
} from "@/lib/business";

const MANAGEMENT_ROLES = [
  "owner",
  "manager",
  "dispatcher",
];

function formatDateTime(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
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

function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) {
    return "—";
  }

  const minutes = Math.round(Number(seconds) / 60);

  if (minutes < 60) return `${minutes} min`;

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return `${hours}h ${remainingMinutes}m`;
}

function getSeverityStyle(severity) {
  switch (String(severity || "").toLowerCase()) {
    case "low":
      return "bg-slate-100 text-slate-700";

    case "medium":
      return "bg-amber-100 text-amber-800";

    case "high":
      return "bg-orange-100 text-orange-800";

    case "severe":
      return "bg-red-100 text-red-800";

    default:
      return "bg-slate-100 text-slate-700";
  }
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

function SectionCard({ title, description, children, id }) {
  return (
    <section
      id={id}
      className="scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="mb-5">
        <h2 className="text-base font-bold text-slate-900">
          {title}
        </h2>

        {description && (
          <p className="mt-1 text-sm text-slate-500">
            {description}
          </p>
        )}
      </div>

      {children}
    </section>
  );
}

function EmptyState({ message }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center">
      <p className="text-sm text-slate-500">
        {message}
      </p>
    </div>
  );
}

export default function BusinessDashboardPage() {
  const params = useParams();

  const businessId = Array.isArray(params?.businessId)
    ? params.businessId[0]
    : params?.businessId;

  const [business, setBusiness] = useState(null);
  const [trips, setTrips] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [members, setMembers] = useState([]);
  const [areas, setAreas] = useState([]);
  const [disruptionData, setDisruptionData] = useState(null);

  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [sectionErrors, setSectionErrors] = useState({});

  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!businessId) return;

    const controller = new AbortController();
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      setPageError("");
      setSectionErrors({});

      try {
        // First establish that this user belongs to this workspace.
        const workspace = await getBusinessById(
          businessId,
          { signal: controller.signal }
        );

        if (!active) return;

        setBusiness(workspace);

        const canViewManagementData =
          MANAGEMENT_ROLES.includes(
            workspace.membership_role
          );

        // Delivery data is retrieved for all permitted roles.
        const requests = [
          getDeliveryTrips(businessId, {
            signal: controller.signal,
          }),

          getDeliveryTripAnalytics(businessId, {
            signal: controller.signal,
          }),
        ];

        // Management-only endpoints.
        // Delivery Partners must not receive business-wide data.
        if (canViewManagementData) {
          requests.push(
            getBusinessMembers(businessId, {
              signal: controller.signal,
            }),

            getOperationalAreas(businessId, {
              signal: controller.signal,
            }),

            getBusinessTrafficDisruptions(businessId, {
              signal: controller.signal,
            })
          );
        }

        const results = await Promise.allSettled(requests);

        if (!active) return;

        const errors = {};

        // Delivery trips
        if (results[0].status === "fulfilled") {
          setTrips(results[0].value);
        } else {
          setTrips([]);
          errors.trips =
            results[0].reason?.message ||
            "Unable to load delivery trips.";
        }

        // Delivery analytics
        if (results[1].status === "fulfilled") {
          setAnalytics(results[1].value);
        } else {
          setAnalytics(null);
          errors.analytics =
            results[1].reason?.message ||
            "Unable to load delivery analytics.";
        }

        if (canViewManagementData) {
          // Business members
          if (results[2].status === "fulfilled") {
            setMembers(results[2].value);
          } else {
            setMembers([]);
            errors.members =
              results[2].reason?.message ||
              "Unable to load team members.";
          }

          // Operational areas
          if (results[3].status === "fulfilled") {
            setAreas(results[3].value);
          } else {
            setAreas([]);
            errors.areas =
              results[3].reason?.message ||
              "Unable to load operational areas.";
          }

          // Business traffic disruptions
          if (results[4].status === "fulfilled") {
            setDisruptionData(results[4].value);
          } else {
            setDisruptionData(null);
            errors.disruptions =
              results[4].reason?.message ||
              "Unable to load traffic disruptions.";
          }
        } else {
          setMembers([]);
          setAreas([]);
          setDisruptionData(null);
        }

        setSectionErrors(errors);
      } catch (error) {
        if (!active || error.name === "AbortError") return;

        setPageError(
          error.message ||
            "Unable to load this business workspace."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDashboard();

    return () => {
      active = false;
      controller.abort();
    };
  }, [businessId, retryCount]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9]">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-slate-200 border-t-teal-600" />

          <p className="mt-4 text-sm font-medium text-slate-600">
            Loading business workspace...
          </p>
        </div>
      </main>
    );
  }

  if (pageError || !business) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9] p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Workspace unavailable
          </h1>

          <p className="mt-3 text-sm text-slate-500">
            {pageError || "Business workspace could not be found."}
          </p>

          <div className="mt-6 flex justify-center gap-3">
            <button
              onClick={() => setRetryCount((count) => count + 1)}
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

  // Delivery analytics
  const summary = analytics?.summary || {};
  const trends = analytics?.daily_trends || [];
  const partnerPerformance =
    analytics?.partner_performance || [];

  // Role permissions
  const canViewManagementData =
    MANAGEMENT_ROLES.includes(business.membership_role);

  // Team and operational areas
  const activeMembers = members.filter(
    (member) => member.is_active
  );

  const activeAreas = areas.filter(
    (area) => area.is_active
  );

  // Delivery metrics
  const totalTrips =
    summary.total_trips ?? trips.length;

  const completedTrips =
    summary.completed_trips ??
    trips.filter((trip) => trip.completed_at).length;

  const inProgressTrips =
    summary.in_progress_trips ??
    trips.filter((trip) => !trip.completed_at).length;

  const completionRate =
    Number(summary.completion_rate || 0);

  const recentTrips = trips.slice(0, 6);
  const recentTrends = trends.slice(-7);

  const maxDailyTrips = Math.max(
    1,
    ...recentTrends.map((item) => item.total_trips || 0)
  );

  // Traffic disruption data
  const disruptionSummary = disruptionData?.summary || {};

  const disruptions = Array.isArray(disruptionData?.results)
    ? disruptionData.results
    : [];

  const activeDisruptionCount =
    disruptionSummary.active_disruption_count ??
    disruptionData?.count ??
    disruptions.length;

  const affectedAreaCount =
    disruptionSummary.affected_area_count ?? 0;

  const operationalAreaCount =
    disruptionSummary.operational_area_count ?? activeAreas.length;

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

          <div className="flex flex-wrap items-center gap-3">
            <span className="hidden rounded-full border border-teal-400/30 bg-teal-400/10 px-3 py-1.5 text-xs font-semibold capitalize text-teal-300 sm:block">
              {business.membership_role?.replaceAll("_", " ")}
            </span>

            <Link
              href="/citizen/dashboard"
              className="rounded-lg border border-teal-400/40 bg-teal-400/10 px-4 py-2 text-xs font-semibold text-teal-200 transition hover:bg-teal-400/20"
            >
              Citizen Dashboard
            </Link>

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

        {/* BUSINESS NAVIGATION */}
        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">

          <p className="mb-3 px-3 text-[10px] font-bold tracking-[0.18em] text-slate-400">
            WORKSPACE
          </p>

          <nav className="space-y-1 text-sm">

            <a
              href="#overview"
              className="block rounded-lg bg-teal-50 px-3 py-2.5 font-semibold text-teal-800"
            >
              Overview
            </a>

            <Link
              href={`/business/${businessId}/deliveries`}
              className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50"
            >
              Delivery activity
            </Link>

            <a
              href="#performance"
              className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50"
            >
              Performance
            </a>

            {canViewManagementData && (
              <>
                <a
                  href="#disruptions"
                  className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50"
                >
                  Traffic disruptions
                </a>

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

        {/* DASHBOARD CONTENT */}
        <div className="min-w-0 space-y-6">

          {/* OVERVIEW */}
          <section id="overview" className="scroll-mt-6">

            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold tracking-wider text-teal-700">
                  BUSINESS OVERVIEW
                </p>

                <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Workspace dashboard
                </h2>

                <p className="mt-2 text-sm text-slate-500">
                  Monitor your delivery operations and business activity.
                </p>
              </div>

              <button
                onClick={() => setRetryCount((count) => count + 1)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Refresh data
              </button>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

              <MetricCard
                label="Total deliveries"
                value={totalTrips}
                description="Recorded delivery trips"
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

            </div>
          </section>

          {/* PERFORMANCE */}
          <section
            id="performance"
            className="grid scroll-mt-6 gap-6 xl:grid-cols-[1.5fr_1fr]"
          >

            <SectionCard
              title="Delivery activity"
              description="Daily delivery volume over the available reporting period."
            >

              {sectionErrors.analytics ? (
                <EmptyState message={sectionErrors.analytics} />
              ) : recentTrends.length === 0 ? (
                <EmptyState message="No daily delivery activity is available yet." />
              ) : (
                <div className="pt-2">

                  <div className="flex h-36 items-end gap-3">
                    {recentTrends.map((item) => {
                      const height = Math.max(
                        5,
                        (item.total_trips / maxDailyTrips) * 100
                      );

                      return (
                        <div
                          key={item.date}
                          className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
                        >

                          <div className="text-xs font-semibold text-slate-500">
                            {item.total_trips}
                          </div>

                          <div
                            className="w-full max-w-10 rounded-t-md bg-teal-600 transition-all"
                            style={{ height: `${height}%` }}
                            title={`${item.total_trips} trips`}
                          />

                          <span className="text-[10px] text-slate-400">
                            {new Date(item.date).toLocaleDateString(
                              "en-IN",
                              { weekday: "short" }
                            )}
                          </span>

                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-5 flex flex-wrap gap-5 border-t border-slate-100 pt-4 text-xs text-slate-500">
                    <span>
                      <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-teal-600" />
                      Total daily trips
                    </span>
                  </div>

                </div>
              )}

            </SectionCard>

            <SectionCard
              title="Distance overview"
              description="Recorded delivery distance."
            >

              <div className="space-y-5">

                <div>
                  <p className="text-xs text-slate-500">
                    Total recorded distance
                  </p>

                  <p className="mt-2 text-3xl font-bold text-slate-900">
                    {formatDistance(
                      summary.total_recorded_distance_km
                    )}
                  </p>
                </div>

                <div className="border-t border-slate-100 pt-4">
                  <p className="text-xs text-slate-500">
                    Average distance per trip
                  </p>

                  <p className="mt-2 text-xl font-bold text-slate-800">
                    {formatDistance(
                      summary.average_recorded_distance_km
                    )}
                  </p>
                </div>

                <div className="border-t border-slate-100 pt-4">
                  <p className="text-xs text-slate-500">
                    Average completed trip duration
                  </p>

                  <p className="mt-2 text-xl font-bold text-slate-800">
                    {formatDuration(
                      summary.average_duration_seconds
                    )}
                  </p>
                </div>

              </div>

            </SectionCard>
          </section>

          {/* RECENT DELIVERIES */}
          <SectionCard
            id="deliveries"
            title="Recent delivery trips"
            description="Latest delivery records available to your account."
          >

            {sectionErrors.trips ? (
              <EmptyState message={sectionErrors.trips} />
            ) : recentTrips.length === 0 ? (
              <EmptyState message="No delivery trips have been recorded yet." />
            ) : (
              <div className="overflow-x-auto">

                <table className="w-full min-w-[650px] text-left text-sm">

                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-400">
                      <th className="pb-3 font-semibold">Delivery partner</th>
                      <th className="pb-3 font-semibold">Route</th>
                      <th className="pb-3 font-semibold">Date</th>
                      <th className="pb-3 font-semibold">Distance</th>
                      <th className="pb-3 font-semibold">Status</th>
                    </tr>
                  </thead>

                  <tbody>
                    {recentTrips.map((trip) => (
                      <tr
                        key={trip.id}
                        className="border-b border-slate-100 last:border-0"
                      >

                        <td className="py-4 font-semibold text-slate-800">
                          {trip.delivery_partner_username}
                        </td>

                        <td className="py-4 text-slate-600">
                          <div>{trip.origin_location}</div>

                          <div className="mt-1 text-xs text-slate-400">
                            ↓ {trip.destination_location}
                          </div>
                        </td>

                        <td className="py-4 text-slate-500">
                          {formatDateTime(trip.started_at)}
                        </td>

                        <td className="py-4 text-slate-600">
                          {formatDistance(trip.distance_km)}
                        </td>

                        <td className="py-4">
                          {trip.completed_at ? (
                            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                              Completed
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                              In progress
                            </span>
                          )}
                        </td>

                      </tr>
                    ))}
                  </tbody>

                </table>
              </div>
            )}

          </SectionCard>

          {/* BUSINESS TRAFFIC DISRUPTIONS */}
          {canViewManagementData && (
            <SectionCard
              id="disruptions"
              title="Traffic disruptions"
              description="Active community-reported traffic disruptions affecting your business operational areas."
            >

              {sectionErrors.disruptions ? (
                <EmptyState message={sectionErrors.disruptions} />
              ) : (
                <>

                  {/* DISRUPTION SUMMARY */}
                  <div className="mb-6 grid gap-4 sm:grid-cols-3">

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-xs font-medium text-slate-500">
                        Active disruptions
                      </p>

                      <p className="mt-2 text-3xl font-bold text-slate-900">
                        {activeDisruptionCount}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        Unique active traffic reports
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-xs font-medium text-slate-500">
                        Affected operational areas
                      </p>

                      <p className="mt-2 text-3xl font-bold text-orange-700">
                        {affectedAreaCount}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        Areas with reported disruptions
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-xs font-medium text-slate-500">
                        Active operational areas
                      </p>

                      <p className="mt-2 text-3xl font-bold text-teal-700">
                        {operationalAreaCount}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        Areas considered for monitoring
                      </p>
                    </div>

                  </div>

                  {/* DISRUPTION REPORTS */}
                  {disruptions.length === 0 ? (
                    <EmptyState message="No active community traffic disruptions are currently affecting your operational areas." />
                  ) : (
                    <div className="space-y-4">

                      {disruptions.map((item, index) => {
                        const report = item.report || {};

                        const affectedAreas = Array.isArray(
                          item.affected_areas
                        )
                          ? item.affected_areas
                          : [];

                        const severity =
                          report.severity_label ||
                          report.severity_display ||
                          report.severity ||
                          "Unknown";

                        const reportType =
                          report.report_type_label ||
                          report.report_type_display ||
                          report.report_type ||
                          "Traffic disruption";

                        return (
                          <article
                            key={report.id ?? index}
                            className="rounded-xl border border-slate-200 p-4 transition hover:border-slate-300"
                          >

                            {/* REPORT HEADER */}
                            <div className="flex flex-wrap items-start justify-between gap-3">

                              <div>
                                <h3 className="font-semibold text-slate-900">
                                  {reportType}
                                </h3>

                                <p className="mt-1 text-sm text-slate-500">
                                  {report.location_name || "Unknown location"}
                                </p>
                              </div>

                              <span
                                className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${getSeverityStyle(
                                  report.severity
                                )}`}
                              >
                                {severity}
                              </span>

                            </div>

                            {/* REPORT DESCRIPTION */}
                            {report.description && (
                              <p className="mt-4 text-sm leading-6 text-slate-600">
                                {report.description}
                              </p>
                            )}

                            {/* REPORT TIMESTAMPS */}
                            <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">

                              <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                  Reported at
                                </p>

                                <p className="mt-1 text-xs font-medium text-slate-700">
                                  {formatDateTime(report.reported_at)}
                                </p>
                              </div>

                              <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                  Expected expiry
                                </p>

                                <p className="mt-1 text-xs font-medium text-slate-700">
                                  {formatDateTime(report.expires_at)}
                                </p>
                              </div>

                            </div>

                            {/* AFFECTED OPERATIONAL AREAS */}
                            <div className="mt-4 border-t border-slate-100 pt-4">

                              <p className="mb-3 text-xs font-semibold text-slate-700">
                                Affected operational areas ({affectedAreas.length})
                              </p>

                              {affectedAreas.length === 0 ? (
                                <p className="text-xs text-slate-400">
                                  No affected-area details available.
                                </p>
                              ) : (
                                <div className="grid gap-3 sm:grid-cols-2">

                                  {affectedAreas.map((area) => (
                                    <div
                                      key={area.id}
                                      className="rounded-lg bg-slate-50 p-3"
                                    >

                                      <p className="text-sm font-semibold text-slate-800">
                                        {area.name}
                                      </p>

                                      <p className="mt-1 text-xs text-slate-500">
                                        {area.location_name || area.location || "Location unavailable"}
                                      </p>

                                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">

                                        <span>
                                          Distance: {formatDistance(area.distance_km)}
                                        </span>

                                        <span>
                                          Radius: {formatDistance(area.radius_km)}
                                        </span>

                                      </div>

                                    </div>
                                  ))}

                                </div>
                              )}

                            </div>

                          </article>
                        );
                      })}

                    </div>
                  )}

                </>
              )}

            </SectionCard>
          )}

          {/* DELIVERY PARTNER PERFORMANCE */}
          {canViewManagementData ? (
            <SectionCard
              title="Delivery partner performance"
              description="Performance based on recorded delivery trips."
            >

              {sectionErrors.analytics ? (
                <EmptyState message={sectionErrors.analytics} />
              ) : partnerPerformance.length === 0 ? (
                <EmptyState message="Partner performance will appear when delivery trips are recorded." />
              ) : (
                <div className="space-y-4">

                  {partnerPerformance.map((partner) => (
                    <div
                      key={partner.delivery_partner_id}
                      className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 last:border-0 last:pb-0"
                    >

                      <div>
                        <p className="font-semibold text-slate-800">
                          {partner.delivery_partner_username}
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          {partner.completed_trips} completed / {partner.total_trips} total trips
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="font-bold text-teal-700">
                          {Number(partner.completion_rate).toFixed(1)}%
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          {formatDistance(
                            partner.total_recorded_distance_km
                          )}
                        </p>
                      </div>

                    </div>
                  ))}

                </div>
              )}

            </SectionCard>
          ) : (
            <SectionCard
              title="My delivery performance"
              description="Your performance based on delivery trips assigned to your account."
            >

              {sectionErrors.analytics ? (
                <EmptyState message={sectionErrors.analytics} />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">

                  <MetricCard
                    label="Total assigned trips"
                    value={totalTrips}
                    description="Trips recorded under your account"
                    accent="bg-blue-500"
                  />

                  <MetricCard
                    label="Completed trips"
                    value={completedTrips}
                    description="Successfully completed deliveries"
                    accent="bg-emerald-500"
                  />

                  <MetricCard
                    label="Completion rate"
                    value={`${completionRate.toFixed(1)}%`}
                    description="Your completed trips as a share of total trips"
                    accent="bg-teal-500"
                  />

                  <MetricCard
                    label="Total recorded distance"
                    value={formatDistance(
                      summary.total_recorded_distance_km
                    )}
                    description="Across your trips with recorded distances"
                    accent="bg-indigo-500"
                  />

                  <MetricCard
                    label="Average distance"
                    value={formatDistance(
                      summary.average_recorded_distance_km
                    )}
                    description="Per trip with a recorded distance"
                    accent="bg-cyan-500"
                  />

                  <MetricCard
                    label="Average completion time"
                    value={formatDuration(
                      summary.average_duration_seconds
                    )}
                    description="Based on your completed trips"
                    accent="bg-amber-500"
                  />

                </div>
              )}

            </SectionCard>
          )}

          {/* TEAM */}
          {canViewManagementData && (
            <SectionCard
              id="team"
              title="Business team"
              description="People associated with this workspace."
            >

              {sectionErrors.members ? (
                <EmptyState message={sectionErrors.members} />
              ) : members.length === 0 ? (
                <EmptyState message="No team members are available." />
              ) : (
                <>

                  <div className="mb-5 flex gap-6">

                    <div>
                      <p className="text-2xl font-bold text-slate-900">
                        {members.length}
                      </p>

                      <p className="text-xs text-slate-500">
                        Total members
                      </p>
                    </div>

                    <div>
                      <p className="text-2xl font-bold text-emerald-700">
                        {activeMembers.length}
                      </p>

                      <p className="text-xs text-slate-500">
                        Active members
                      </p>
                    </div>

                  </div>

                  <div className="space-y-3">

                    {members.slice(0, 6).map((member) => (
                      <div
                        key={member.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"
                      >

                        <div>
                          <p className="text-sm font-semibold text-slate-800">
                            {member.username}
                          </p>

                          <p className="mt-1 text-xs text-slate-500">
                            {member.email}
                          </p>
                        </div>

                        <div className="text-right">
                          <p className="text-xs font-semibold capitalize text-slate-700">
                            {member.role_label}
                          </p>

                          <p
                            className={`mt-1 text-[10px] font-semibold ${
                              member.is_active
                                ? "text-emerald-700"
                                : "text-red-600"
                            }`}
                          >
                            {member.is_active ? "Active" : "Inactive"}
                          </p>
                        </div>

                      </div>
                    ))}

                  </div>

                  <p className="mt-4 text-xs text-slate-400">
                    Showing up to six team members.
                  </p>

                </>
              )}

            </SectionCard>
          )}

          {/* OPERATIONAL AREAS */}
          {canViewManagementData && (
            <SectionCard
              id="areas"
              title="Operational areas"
              description="Registered locations and business coverage."
            >

              {sectionErrors.areas ? (
                <EmptyState message={sectionErrors.areas} />
              ) : areas.length === 0 ? (
                <EmptyState message="No operational areas have been registered yet." />
              ) : (
                <>

                  <div className="mb-5 grid grid-cols-2 gap-4">

                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-2xl font-bold text-slate-900">
                        {areas.length}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        Total areas
                      </p>
                    </div>

                    <div className="rounded-xl bg-teal-50 p-4">
                      <p className="text-2xl font-bold text-teal-800">
                        {activeAreas.length}
                      </p>

                      <p className="mt-1 text-xs text-teal-700">
                        Active areas
                      </p>
                    </div>

                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">

                    {areas.slice(0, 6).map((area) => (
                      <div
                        key={area.id}
                        className="rounded-xl border border-slate-200 p-4"
                      >

                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-slate-800">
                            {area.name}
                          </p>

                          <span
                            className={`h-2 w-2 rounded-full ${
                              area.is_active
                                ? "bg-emerald-500"
                                : "bg-slate-400"
                            }`}
                          />
                        </div>

                        <p className="mt-2 text-xs text-slate-500">
                          {area.location_name}
                        </p>

                        <p className="mt-2 text-xs text-slate-400">
                          Radius: {area.radius_km} km
                        </p>

                      </div>
                    ))}

                  </div>

                </>
              )}

            </SectionCard>
          )}

          {/* DELIVERY PARTNER NOTICE */}
          {!canViewManagementData && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
              Your dashboard displays delivery activity and performance
              available to your account. Team, operational-area management,
              and business-wide traffic disruption monitoring are available
              to authorized management roles.
            </div>
          )}

          <footer className="border-t border-slate-200 py-5 text-center text-xs text-slate-400">
            TrafficSense Business Workspace · {business.name}
          </footer>

        </div>
      </div>
    </main>
  );
}