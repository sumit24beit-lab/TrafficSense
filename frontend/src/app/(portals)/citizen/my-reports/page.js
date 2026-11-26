"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { getCurrentUser } from "@/lib/auth";
import { getMyTrafficReports } from "@/lib/traffic";

const PAGE_SIZE = 10;

const EMPTY_REPORTS = {
  count: 0,
  total_active_count: 0,
  results: [],
};

const SEVERITY_STYLES = {
  low: "bg-emerald-50 text-emerald-700",
  medium: "bg-amber-50 text-amber-700",
  high: "bg-orange-50 text-orange-700",
  severe: "bg-red-50 text-red-700",
};

function formatReportedAt(value) {
  if (!value) return "Time unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Time unavailable";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getReportStatus(report) {
  if (report.is_active) {
    return {
      label: "Active",
      style: "bg-emerald-50 text-emerald-700",
    };
  }

  if (report.expires_at) {
    const expiryTime = new Date(report.expires_at).getTime();

    if (Number.isFinite(expiryTime) && expiryTime <= Date.now()) {
      return {
        label: "Expired",
        style: "bg-slate-100 text-slate-600",
      };
    }
  }

  return {
    label: "Inactive",
    style: "bg-slate-100 text-slate-600",
  };
}

function PersonalReportCard({ report }) {
  const severityStyle =
    SEVERITY_STYLES[report.severity] ||
    "bg-slate-100 text-slate-700";

  const reportStatus = getReportStatus(report);

  return (
    <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            {report.report_type_label || "Traffic report"}
          </p>

          <h3 className="mt-1 text-lg font-semibold text-foreground">
            {report.location_name}
          </h3>
        </div>

        <div className="flex flex-wrap gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${severityStyle}`}
          >
            {report.severity_label || report.severity}
          </span>

          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${reportStatus.style}`}
          >
            {reportStatus.label}
          </span>
        </div>
      </div>

      <p className="mt-3 text-sm leading-6 text-muted">
        {report.description || "No additional details supplied."}
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted">
        <span>Report ID: #{report.id}</span>

        <time dateTime={report.reported_at}>
          {formatReportedAt(report.reported_at)}
        </time>
      </div>
    </article>
  );
}

export default function MyReportsPage() {
  const router = useRouter();

  const [authStatus, setAuthStatus] = useState("checking");
  const [authError, setAuthError] = useState("");

  const [page, setPage] = useState(1);

  const [reportState, setReportState] = useState({
    key: null,
    data: EMPTY_REPORTS,
    error: "",
  });

  // Verify the citizen's authentication.
  useEffect(() => {
    let active = true;

    async function verifyAuthentication() {
      try {
        const userData = await getCurrentUser();

        if (!active) return;

        if (!userData.authenticated) {
          router.replace("/login");
          return;
        }

        setAuthStatus("ready");
      } catch (error) {
        if (!active) return;

        setAuthError(
          error.message || "Unable to verify your account."
        );

        setAuthStatus("error");
      }
    }

    verifyAuthentication();

    return () => {
      active = false;
    };
  }, [router]);

  // Fetch the citizen's personal report history.
  useEffect(() => {
    if (authStatus !== "ready") return;

    const controller = new AbortController();

    getMyTrafficReports({
      page,
      pageSize: PAGE_SIZE,
      signal: controller.signal,
    })
      .then((data) => {
        setReportState({
          key: page,
          data,
          error: "",
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setReportState({
            key: page,
            data: EMPTY_REPORTS,
            error: error.message || "Unable to load your reports.",
          });
        }
      });

    return () => {
      controller.abort();
    };
  }, [authStatus, page]);

  // Only display data belonging to the currently requested page.
  const loading =
    authStatus === "ready" && reportState.key !== page;

  const reportData =
    reportState.key === page
      ? reportState.data
      : EMPTY_REPORTS;

  const reportError =
    reportState.key === page
      ? reportState.error
      : "";

  const totalPages = Math.max(
    1,
    Math.ceil(reportData.count / PAGE_SIZE)
  );

  if (authStatus === "checking") {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <p className="text-sm text-muted">
          Verifying your citizen account...
        </p>
      </div>
    );
  }

  if (authStatus === "error") {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-border bg-surface p-8 text-center">
        <h1 className="text-xl font-bold text-foreground">
          Unable to verify your account
        </h1>

        <p className="mt-2 text-sm text-muted">
          {authError}
        </p>

        <Link
          href="/login"
          className="mt-5 inline-flex rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-8">

      {/* Page heading */}
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-accent">
            Citizen Portal
          </p>

          <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground">
            My Reports
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Review your submitted traffic observations,
            including active and expired reports.
          </p>
        </div>

        <Link
          href="/citizen/reports/new"
          className="inline-flex items-center justify-center rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
        >
          + Submit a report
        </Link>
      </section>

      {/* Personal report statistics */}
      <section className="grid gap-4 sm:grid-cols-2">

        <article className="rounded-2xl border border-border bg-surface p-5">
          <p className="text-sm text-muted">
            Total submissions
          </p>

          <p className="mt-3 text-3xl font-bold text-foreground">
            {loading || reportError ? "—" : reportData.count}
          </p>

          <p className="mt-2 text-xs text-muted">
            Your complete report history
          </p>
        </article>

        <article className="rounded-2xl border border-border bg-surface p-5">
          <p className="text-sm text-muted">
            Active submissions
          </p>

          <p className="mt-3 text-3xl font-bold text-foreground">
            {loading || reportError
              ? "—"
              : reportData.total_active_count}
          </p>

          <p className="mt-2 text-xs text-muted">
            Reports that have not expired
          </p>
        </article>

      </section>

      {/* Report history */}
      <section className="space-y-4">

        <div>
          <h2 className="text-xl font-bold text-foreground">
            Your report history
          </h2>

          <p className="mt-1 text-sm text-muted">
            {loading
              ? "Retrieving your submissions..."
              : `${reportData.count} total submissions`}
          </p>
        </div>

        {loading && (
          <div
            role="status"
            className="rounded-2xl border border-border bg-surface p-8 text-center text-sm text-muted"
          >
            Loading your reports...
          </div>
        )}

        {!loading && reportError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
          >
            Unable to load your report history: {reportError}
          </div>
        )}

        {!loading &&
          !reportError &&
          reportData.results.length === 0 && (
            <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center">
              <h3 className="text-lg font-semibold text-foreground">
                You haven&apos;t submitted any reports yet
              </h3>

              <p className="mt-2 text-sm text-muted">
                Once you report a road situation, your submission
                history will appear here.
              </p>

              <Link
                href="/citizen/reports/new"
                className="mt-5 inline-flex rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
              >
                Submit your first report
              </Link>
            </div>
          )}

        {!loading &&
          !reportError &&
          reportData.results.length > 0 && (
            <>
              <div className="space-y-4">
                {reportData.results.map((report) => (
                  <PersonalReportCard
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
                    onClick={() =>
                      setPage((current) => current - 1)
                    }
                    className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Previous
                  </button>

                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() =>
                      setPage((current) => current + 1)
                    }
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
        This page displays only reports associated with your
        citizen account. Expired submissions remain in your
        history but are no longer counted as active.
      </p>

    </div>
  );
}
