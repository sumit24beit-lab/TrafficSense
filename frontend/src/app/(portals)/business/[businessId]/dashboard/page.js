
"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

import {
  getBusinessById,
  getBusinessMembers,
  getOperationalAreas,
  getDeliveryTrips,
  getDeliveryTripAnalytics,
} from "@/lib/business";

const MANAGEMENT_ROLES = [
  "owner",
  "manager",
  "dispatcher",
];

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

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
      <p className="text-sm text-slate-500">{message}</p>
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

        // Team and operational-area endpoints have stricter
        // role permissions, so Delivery Partners are excluded.
        if (canViewManagementData) {
          requests.push(
            getBusinessMembers(businessId, {
              signal: controller.signal,
            }),
            getOperationalAreas(businessId, {
              signal: controller.signal,
            })
          );
        }

        const results = await Promise.allSettled(requests);

        if (!active) return;

        const errors = {};

        if (results[0].status === "fulfilled") {
          setTrips(results[0].value);
        } else {
          setTrips([]);
          errors.trips =
            results[0].reason?.message ||
            "Unable to load delivery trips.";
        }

        if (results[1].status === "fulfilled") {
          setAnalytics(results[1].value);
        } else {
          setAnalytics(null);
          errors.analytics =
            results[1].reason?.message ||
            "Unable to load delivery analytics.";
        }

        if (canViewManagementData) {
          if (results[2].status === "fulfilled") {
            setMembers(results[2].value);
          } else {
            setMembers([]);
            errors.members =
              results[2].reason?.message ||
              "Unable to load team members.";
          }

          if (results[3].status === "fulfilled") {
            setAreas(results[3].value);
          } else {
            setAreas([]);
            errors.areas =
              results[3].reason?.message ||
              "Unable to load operational areas.";
          }
        } else {
          setMembers([]);
          setAreas([]);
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

  const summary = analytics?.summary || {};
  const trends = analytics?.daily_trends || [];
  const partnerPerformance =
    analytics?.partner_performance || [];

  const canViewManagementData =
    MANAGEMENT_ROLES.includes(business.membership_role);

  const activeMembers = members.filter(
    (member) => member.is_active
  );

  const activeAreas = areas.filter(
    (area) => area.is_active
  );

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
              {business.membership_role?.replaceAll("_", " ")}
            </span>

            <Link
              href="/business"
              className="rounded-lg border border-slate-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-700"
            >
              All workspaces
            </Link>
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

            <a
              href="#deliveries"
              className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50"
            >
              Delivery activity
            </a>

            <a
              href="#performance"
              className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50"
            >
              Performance
            </a>

            {canViewManagementData && (
              <>
                <a
                  href="#team"
                  className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50"
                >
                  Team
                </a>

                <a
                  href="#areas"
                  className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50"
                >
                  Operational areas
                </a>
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

          {/* DELIVERY PARTNER PERFORMANCE */}
          {canViewManagementData && (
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

                          <p className={`mt-1 text-[10px] font-semibold ${
                            member.is_active
                              ? "text-emerald-700"
                              : "text-red-600"
                          }`}>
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

                          <span className={`h-2 w-2 rounded-full ${
                            area.is_active
                              ? "bg-emerald-500"
                              : "bg-slate-400"
                          }`} />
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
              available to your account. Team and operational-area
              management are available to authorized management roles.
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
