"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  getCommunityReports,
  getMapReports,
} from "@/lib/traffic";

const ReportsMap = dynamic(
  () => import("@/components/portal/ReportsMap"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[460px] items-center justify-center rounded-2xl bg-slate-100 text-sm text-slate-500">
        Loading traffic map...
      </div>
    ),
  }
);

const EMPTY_FEED = {
  count: 0,
  total_active_count: 0,
  results: [],
};

const EMPTY_MAP = {
  count: 0,
  returned: 0,
  truncated: false,
  results: [],
};

const REPORT_TYPES = [
  { value: "accident", label: "Accident" },
  { value: "construction", label: "Road construction" },
  { value: "heavy_traffic", label: "Heavy traffic" },
  { value: "road_closure", label: "Road closure" },
  { value: "waterlogging", label: "Waterlogging" },
  { value: "other", label: "Other" },
];

const SEVERITIES = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "severe", label: "Severe" },
];

const SEVERITY_STYLES = {
  low: "bg-emerald-50 text-emerald-700",
  medium: "bg-amber-50 text-amber-700",
  high: "bg-orange-50 text-orange-700",
  severe: "bg-red-50 text-red-700",
};


function formatReportedAt(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Time unavailable";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function CommunityReportCard({ report }) {
  const severityStyle =
    SEVERITY_STYLES[report.severity] ||
    "bg-slate-100 text-slate-700";

  return (
    <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            {report.report_type_label || "Traffic report"}
          </p>

          <h3 className="mt-1 text-lg font-semibold text-foreground">
            {report.location_name}
          </h3>
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${severityStyle}`}
        >
          {report.severity_label || report.severity}
        </span>
      </div>

      <p className="mt-3 text-sm leading-6 text-muted">
        {report.description || "No additional details supplied."}
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted">
        <span>
          Community report
        </span>

        <time dateTime={report.reported_at}>
          {formatReportedAt(report.reported_at)}
        </time>
      </div>
    </article>
  );
}

export default function CommunityReportsPage() {
  // Filter inputs currently being edited.
  const [locationInput, setLocationInput] = useState("");
  const [typeInput, setTypeInput] = useState("");
  const [severityInput, setSeverityInput] = useState("");
  const router = useRouter();

  // Filters applied to both API requests.
  const [filters, setFilters] = useState({
    location: "",
    type: "",
    severity: "",
  });

  const [page, setPage] = useState(1);

  // Store request results with their keys.
  // This prevents old responses from appearing under new filters.
  const [feedState, setFeedState] = useState({
    key: null,
    data: EMPTY_FEED,
    error: "",
  });

  const [mapState, setMapState] = useState({
    key: null,
    data: EMPTY_MAP,
    error: "",
  });

  const [mapBounds, setMapBounds] = useState(null);

  const onMapBoundsChange = useCallback((bounds) => {
    setMapBounds(bounds);
  }, []);

  // -------------------------------
  // Community report feed
  // -------------------------------

  const feedRequestKey = JSON.stringify({
    filters,
    page,
  });

  useEffect(() => {
    const controller = new AbortController();

    getCommunityReports({
      ...filters,
      page,
      signal: controller.signal,
    })
      .then((data) => {
        setFeedState({
          key: feedRequestKey,
          data,
          error: "",
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setFeedState({
            key: feedRequestKey,
            data: EMPTY_FEED,
            error: error.message,
          });
        }
      });

    return () => controller.abort();
  }, [filters, page, feedRequestKey]);

  // -------------------------------
  // Geographic map data
  // -------------------------------

  const mapRequestKey = mapBounds
    ? JSON.stringify({ mapBounds, filters })
    : null;

  useEffect(() => {
    if (!mapBounds) {
      return;
    }

    const controller = new AbortController();

    getMapReports({
      ...mapBounds,
      ...filters,
      limit: 500,
      signal: controller.signal,
    })
      .then((data) => {
        setMapState({
          key: mapRequestKey,
          data,
          error: "",
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setMapState({
            key: mapRequestKey,
            data: EMPTY_MAP,
            error: error.message,
          });
        }
      });

    return () => controller.abort();
  }, [mapBounds, filters, mapRequestKey]);


  // Display only results belonging to the current request.
  const feedLoading = feedState.key !== feedRequestKey;
  const feedData = feedLoading ? EMPTY_FEED : feedState.data;
  const feedError = feedLoading ? "" : feedState.error;

  const mapLoading =
    Boolean(mapRequestKey) && mapState.key !== mapRequestKey;

  const mapData =
    mapRequestKey && mapState.key === mapRequestKey
      ? mapState.data
      : EMPTY_MAP;

  const mapError =
    mapLoading ? "" : mapState.error;


  const totalPages = Math.max(
    1,
    Math.ceil(feedData.count / 10)
  );

  // -------------------------------
  // Filter actions
  // -------------------------------

  function applyFilters(event) {
    event.preventDefault();

    setPage(1);

    setFilters({
      location: locationInput.trim(),
      type: typeInput,
      severity: severityInput,
    });
  }

  function clearFilters() {
    setLocationInput("");
    setTypeInput("");
    setSeverityInput("");

    setFilters({
      location: "",
      type: "",
      severity: "",
    });

    setPage(1);
  }

  const hasActiveFilters = Boolean(
    filters.location || filters.type || filters.severity
  );

  return (
    <div className="mx-auto w-full max-w-7xl space-y-8">

      {/* Page heading */}

      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-accent">
            Citizen Portal
          </p>

          <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground">
            Community Reports
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Explore road incidents and traffic disruptions
            reported by the community around different locations.
          </p>

          <p className="mt-3 text-sm font-medium text-foreground">
            {feedData.total_active_count} active reports across TrafficSense
          </p>
        </div>

        <Link
          href="/citizen/reports/new"
          className="inline-flex items-center justify-center rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
        >
          + Report traffic
        </Link>
      </section>


      {/* Search and filters */}

      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-foreground">
            Find reports
          </h2>

          <p className="mt-1 text-sm text-muted">
            Narrow down reports by location, incident type or severity.
          </p>
        </div>

        <form
          onSubmit={applyFilters}
          className="grid gap-4 md:grid-cols-2 xl:grid-cols-4"
        >
          <div>
            <label
              htmlFor="report-location"
              className="mb-2 block text-sm font-medium text-foreground"
            >
              Location
            </label>

            <input
              id="report-location"
              type="search"
              value={locationInput}
              onChange={(event) => setLocationInput(event.target.value)}
              placeholder="Search a road or area"
              maxLength={200}
              className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none transition focus:border-accent"
            />
          </div>

          <div>
            <label
              htmlFor="report-type"
              className="mb-2 block text-sm font-medium text-foreground"
            >
              Incident type
            </label>

            <select
              id="report-type"
              value={typeInput}
              onChange={(event) => setTypeInput(event.target.value)}
              className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-accent"
            >
              <option value="">All incident types</option>

              {REPORT_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="report-severity"
              className="mb-2 block text-sm font-medium text-foreground"
            >
              Severity
            </label>

            <select
              id="report-severity"
              value={severityInput}
              onChange={(event) => setSeverityInput(event.target.value)}
              className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-accent"
            >
              <option value="">All severity levels</option>

              {SEVERITIES.map((severity) => (
                <option
                  key={severity.value}
                  value={severity.value}
                >
                  {severity.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="flex-1 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90"
            >
              Apply filters
            </button>

            <button
              type="button"
              onClick={clearFilters}
              className="rounded-xl border border-border px-4 py-3 text-sm font-medium text-foreground transition hover:bg-background"
            >
              Clear
            </button>
          </div>
        </form>
      </section>

      {/* Geographic map */}

      <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        <div className="flex flex-col justify-between gap-2 p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Traffic activity map
            </h2>

            <p className="mt-1 text-sm text-muted">
              Move or zoom the map to explore reports in that area.
            </p>
          </div>

          <span className="text-sm font-medium text-foreground">
            {mapLoading
              ? "Updating map..."
              : `${mapData.returned} reports in this view`}
          </span>
        </div>

        <div className="relative">
            <Fragment key={router.bfcacheId}>
                <ReportsMap
                    reports={mapData.results}
                    onBoundsChange={onMapBoundsChange}
                />
            </Fragment>
        </div>

        <div className="space-y-2 p-5">
          {mapError && (
            <p role="alert" className="text-sm text-danger">
              Map data could not be loaded: {mapError}
            </p>
          )}

          {mapData.truncated && (
            <p className="text-sm text-warning">
              This area contains more reports than the map can display
              at once. Zoom in to view a smaller area.
            </p>
          )}

          {!mapLoading &&
            !mapError &&
            mapData.returned === 0 && (
              <p className="text-sm text-muted">
                No geolocated active reports were found in this map area.
              </p>
            )}

          <div className="flex flex-wrap gap-4 text-xs text-muted">
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
              Low
            </span>

            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-600" />
              Medium
            </span>

            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-orange-600" />
              High
            </span>

            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
              Severe
            </span>
          </div>
        </div>
      </section>

      {/* Community report feed */}

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-foreground">
              Report feed
            </h2>

            <p className="mt-1 text-sm text-muted">
              {feedData.count} matching reports
              {hasActiveFilters ? " for your selected filters" : ""}
            </p>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-sm font-semibold text-accent hover:underline"
            >
              Remove filters
            </button>
          )}
        </div>


        {feedLoading && (
          <div
            role="status"
            className="rounded-2xl border border-border bg-surface p-8 text-center text-sm text-muted"
          >
            Loading community reports...
          </div>
        )}

        {!feedLoading && feedError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
          >
            Unable to load community reports: {feedError}
          </div>
        )}

        {!feedLoading &&
          !feedError &&
          feedData.results.length === 0 && (
            <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center">
              <h3 className="text-lg font-semibold text-foreground">
                No matching reports
              </h3>

              <p className="mt-2 text-sm text-muted">
                There are currently no active reports matching
                your search.
              </p>

              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 text-sm font-semibold text-accent hover:underline"
              >
                Clear filters
              </button>
            </div>
          )}

        {!feedLoading &&
          !feedError &&
          feedData.results.length > 0 && (
            <>
              <div className="grid gap-4 lg:grid-cols-2">
                {feedData.results.map((report) => (
                  <CommunityReportCard
                    key={report.id}
                    report={report}
                  />
                ))}
              </div>

              {/* Pagination */}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
                <p className="text-sm text-muted">
                  Page {page} of {totalPages}
                </p>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => current - 1)}
                    className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Previous
                  </button>

                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((current) => current + 1)}
                    className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
      </section>

      {/* Data transparency */}

      <p className="text-xs leading-5 text-muted">
        TrafficSense community reports are observations submitted by
        users. They are not verified live traffic measurements.
        Report availability depends on location data and report expiry.
      </p>

    </div>
  );
}
