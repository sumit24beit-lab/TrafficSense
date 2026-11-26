"use client";

import { useEffect, useState } from "react";
import { getNearbyReports } from "@/lib/traffic";

const RADIUS_OPTIONS = [1, 2, 5, 10];

const SEVERITY_STYLES = {
  low: "bg-emerald-50 text-emerald-700",
  medium: "bg-amber-50 text-amber-700",
  high: "bg-orange-50 text-orange-700",
  severe: "bg-red-50 text-red-700",
};

function formatReportedTime(value) {
  if (!value) return "Time unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Time unavailable";
  }

  return date.toLocaleString();
}

export default function NearbyReports({ placeId }) {
  const [radiusKm, setRadiusKm] = useState(2);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadNearbyReports() {
      setLoading(true);
      setError("");

      try {
        const response = await getNearbyReports(placeId, {
          radiusKm,
          signal: controller.signal,
        });

        setData(response);
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(
            err.message || "Unable to load nearby traffic reports."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadNearbyReports();

    return () => {
      controller.abort();
    };
  }, [placeId, radiusKm]);

  return (
    <section className="mt-5 border-t border-border pt-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h4 className="font-semibold text-foreground">
            Nearby traffic activity
          </h4>

          <p className="mt-1 text-xs text-muted">
            Active community reports around this location.
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-muted">
          Search radius

          <select
            value={radiusKm}
            onChange={(event) => setRadiusKm(Number(event.target.value))}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent"
          >
            {RADIUS_OPTIONS.map((radius) => (
              <option key={radius} value={radius}>
                {radius} km
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading && (
        <p className="mt-4 text-sm text-muted">
          Checking nearby traffic reports...
        </p>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {!loading && !error && data && (
        <>
          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-foreground">
              {data.count} {data.count === 1 ? "report" : "reports"} found
            </p>

            <span className="text-xs text-muted">
              Within {data.radius_km} km
            </span>
          </div>

          {data.results.length === 0 ? (
            <div className="mt-3 rounded-xl bg-background p-4 text-center">
              <p className="text-sm font-medium text-foreground">
                No active reports nearby
              </p>

              <p className="mt-1 text-xs text-muted">
                There are currently no geolocated community reports
                within this search radius.
              </p>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {data.results.map((report) => (
                <article
                  key={report.id}
                  className="rounded-xl border border-border p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h5 className="text-sm font-semibold text-foreground">
                        {report.report_type_label || "Traffic report"}
                      </h5>

                      <p className="mt-1 text-xs text-muted">
                        {report.location_name}
                      </p>
                    </div>

                    <span className="rounded-full bg-background px-3 py-1 text-xs font-medium text-foreground">
                      {report.distance_km} km away
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        SEVERITY_STYLES[report.severity] ||
                        "bg-background text-muted"
                      }`}
                    >
                      {report.severity_label || "Severity unavailable"}
                    </span>

                    <span className="text-xs text-muted">
                      Reported: {formatReportedTime(report.reported_at)}
                    </span>
                  </div>

                  {report.description && (
                    <p className="mt-3 text-sm leading-6 text-muted">
                      {report.description}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}

          {data.truncated && (
            <p className="mt-3 text-xs text-muted">
              Showing the nearest {data.returned} reports out of{" "}
              {data.count} found. Reduce the search radius to narrow
              the results.
            </p>
          )}
        </>
      )}
    </section>
  );
}
