"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { getCurrentUser } from "@/lib/auth";
import {
  getMyTrafficReports,
  getSavedPlaces,
} from "@/lib/traffic";

import { getBusinesses } from "@/lib/business";

const quickActions = [
  {
    number: "01",
    title: "Report a road situation",
    description:
      "Share an accident, road closure, construction or other traffic disruption.",
    href: "/citizen/reports/new",
    action: "Submit a report",
  },
  {
    number: "02",
    title: "Explore community reports",
    description:
      "Discover traffic observations shared by people in your community.",
    href: "/citizen/reports",
    action: "View reports",
  },
  {
    number: "03",
    title: "Manage saved places",
    description:
      "Organize important locations such as your home, workplace and college.",
    href: "/citizen/saved-places",
    action: "Manage places",
  },
];

const SEVERITY_STYLES = {
  low: "bg-emerald-50 text-emerald-700",
  medium: "bg-amber-50 text-amber-700",
  high: "bg-orange-50 text-orange-700",
  severe: "bg-red-50 text-red-700",
};

const BUSINESS_ROLE_LABELS = {
  owner: "Owner",
  manager: "Manager",
  dispatcher: "Dispatcher",
  delivery_partner: "Delivery Partner",
};

function normalizeSavedPlaces(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function normalizeBusinesses(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function formatReportedTime(value) {
  if (!value) return "Time unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Time unavailable";
  }

  return date.toLocaleString();
}

export default function CitizenDashboard() {
  const router = useRouter();

  const [dashboard, setDashboard] = useState({
    status: "loading",
    totalReports: null,
    activeReports: null,
    savedPlaces: null,
    recentReports: [],
    reportsError: "",
    placesError: "",
    error: "",
    businessWorkspaces: [],
    businessesError: "",
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadDashboard() {
      try {
        const userData = await getCurrentUser();

        if (!active) return;

        if (!userData.authenticated) {
          router.replace("/login");
          return;
        }

        const [reportsResult, placesResult, businessesResult] =
          await Promise.allSettled([
            getMyTrafficReports({
              page: 1,
              pageSize: 5,
              signal: controller.signal,
            }),
            getSavedPlaces({
              signal: controller.signal,
            }),
            getBusinesses({
              signal: controller.signal,
            }),
          ]);

        if (!active) return;

        const reportData =
          reportsResult.status === "fulfilled"
            ? reportsResult.value
            : null;

        const placeData =
          placesResult.status === "fulfilled"
            ? placesResult.value
            : null;

        const businessData =
          businessesResult.status === "fulfilled"
            ? businessesResult.value
            : null;

        const businessWorkspaces = normalizeBusinesses(businessData);

        const savedPlaces = normalizeSavedPlaces(placeData);

        setDashboard({
          status: "ready",

          businessWorkspaces,
          businessesError:
            businessesResult.status === "rejected"
              ? businessesResult.reason?.message ||
                "Unable to load your business workspaces."
              : "",

          totalReports: reportData?.count ?? null,

          activeReports:
            reportData?.total_active_count ?? null,

          savedPlaces:
            placeData !== null ? savedPlaces.length : null,

          recentReports: Array.isArray(reportData?.results)
            ? reportData.results
            : [],

          reportsError:
            reportsResult.status === "rejected"
              ? reportsResult.reason?.message ||
                "Unable to load your report history."
              : "",

          placesError:
            placesResult.status === "rejected"
              ? placesResult.reason?.message ||
                "Unable to load your saved places."
              : "",

          error: "",
        });

      } catch (err) {
        if (!active) return;

        setDashboard((current) => ({
          ...current,
          status: "error",
          error:
            err.message || "Unable to load your dashboard.",
        }));
      }
    }

    loadDashboard();

    return () => {
      active = false;
      controller.abort();
    };
  }, [router]);

  if (dashboard.status === "loading") {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <p className="text-sm text-muted">
          Loading your citizen dashboard...
        </p>
      </div>
    );
  }

  if (dashboard.status === "error") {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-border bg-surface p-8 text-center">
        <h1 className="text-xl font-bold text-primary">
          Unable to load dashboard
        </h1>

        <p className="mt-2 text-sm text-muted">
          {dashboard.error}
        </p>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white"
        >
          Try again
        </button>
      </div>
    );
  }

  const activeBusinessWorkspaces =
    dashboard.businessWorkspaces.filter(
      (business) => business.is_active
    );

  return (
    <div className="space-y-9">

      {/* WELCOME */}
      <section>
        <p className="text-xs font-bold tracking-[0.2em] text-accent">
          CITIZEN WORKSPACE
        </p>

        <h1 className="mt-3 text-3xl font-bold tracking-tight text-primary sm:text-4xl">
          Your city. Your journeys. Your awareness.
        </h1>

        <p className="mt-3 max-w-2xl text-sm leading-7 text-muted sm:text-base">
          Stay informed about community-reported road conditions,
          contribute useful observations and organize the places
          that matter to your everyday journeys.
        </p>
      </section>

      {/* PERSONAL OVERVIEW */}
      <section>
        <div className="mb-5">
          <h2 className="text-xl font-bold text-primary">
            Your overview
          </h2>

          <p className="mt-1 text-sm text-muted">
            A summary of your activity on TrafficSense.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">

          <article className="rounded-2xl border border-border bg-surface p-5">
            <p className="text-sm text-muted">
              Reports submitted
            </p>

            <p className="mt-3 text-3xl font-bold text-primary">
              {dashboard.totalReports ?? "—"}
            </p>

            <p className="mt-2 text-xs text-muted">
              {dashboard.reportsError
                ? "Report data unavailable"
                : "Your complete submission history"}
            </p>
          </article>

          <article className="rounded-2xl border border-border bg-surface p-5">
            <p className="text-sm text-muted">
              Active reports
            </p>

            <p className="mt-3 text-3xl font-bold text-primary">
              {dashboard.activeReports ?? "—"}
            </p>

            <p className="mt-2 text-xs text-muted">
              Not yet expired
            </p>
          </article>

          <article className="rounded-2xl border border-border bg-surface p-5">
            <p className="text-sm text-muted">
              Saved places
            </p>

            <p className="mt-3 text-3xl font-bold text-primary">
              {dashboard.savedPlaces ?? "—"}
            </p>

            <p className="mt-2 text-xs text-muted">
              {dashboard.placesError
                ? "Saved-place data unavailable"
                : "Your personal locations"}
            </p>
          </article>

        </div>
      </section>

      {/* BUSINESS WORKSPACES */}
      {dashboard.businessesError ? (
        <section
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5"
        >
          <h2 className="font-bold text-red-800">
            Unable to load business workspaces
          </h2>
          <p className="mt-2 text-sm text-red-700">
            {dashboard.businessesError}
          </p>
        </section>
      ) : activeBusinessWorkspaces.length > 0 ? (
        <section>
          <div className="mb-5">
            <p className="text-xs font-bold tracking-[0.2em] text-accent">
              BUSINESS ACCESS
            </p>
            <h2 className="mt-2 text-xl font-bold text-primary">
              Your business workspaces
            </h2>
            <p className="mt-1 text-sm text-muted">
              Switch to a business workspace where you have an active membership.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {activeBusinessWorkspaces.map((business) => (
              <article
                key={business.id}
                className="flex flex-col rounded-2xl border border-border bg-surface p-6 transition hover:-translate-y-1 hover:shadow-lg hover:shadow-primary/5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#17283d] text-white">
                    <span className="text-lg font-bold">
                      {business.name?.charAt(0)?.toUpperCase() || "B"}
                    </span>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                    Active
                  </span>
                </div>
                <h3 className="mt-5 text-lg font-bold text-primary">
                  {business.name}
                </h3>
                <p className="mt-1 text-sm text-muted">
                  {business.business_type_label || "Business workspace"}
                </p>
                <div className="mt-5 rounded-xl bg-background p-3">
                  <p className="text-xs text-muted">
                    Your role
                  </p>
                  <p className="mt-1 text-sm font-semibold text-primary">
                    {BUSINESS_ROLE_LABELS[business.membership_role] || "Business member"}
                  </p>
                </div>
                <Link
                  href={`/business/${business.id}/dashboard`}
                  className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#17283d] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#263d58]"
                >
                  Open Workspace
                  <span aria-hidden="true">&rarr;</span>
                </Link>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {/* PRIMARY ACTION */}
      <section className="relative overflow-hidden rounded-2xl bg-[#17283d] p-7 text-white sm:p-9">
        <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-orange-400/10 blur-3xl" />

        <div className="relative z-10 max-w-2xl">
          <span className="text-xs font-bold tracking-[0.2em] text-[#ff986f]">
            COMMUNITY CONTRIBUTION
          </span>

          <h2 className="mt-4 text-2xl font-bold sm:text-3xl">
            See something happening on the road?
          </h2>

          <p className="mt-3 text-sm leading-7 text-slate-300">
            Share what you actually observe. Your report can help
            other people become more aware of local road conditions.
          </p>

          <Link
            href="/citizen/reports/new"
            className="mt-6 inline-flex items-center gap-3 rounded-xl bg-accent px-6 py-3.5 text-sm font-bold text-white transition hover:-translate-y-0.5 hover:bg-[#e65b2b]"
          >
            Report traffic
            <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>
      </section>

      {/* QUICK ACTIONS */}
      <section>
        <div className="mb-5">
          <h2 className="text-xl font-bold text-primary">
            Your workspace
          </h2>

          <p className="mt-1 text-sm text-muted">
            Access the tools available in your Citizen Portal.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {quickActions.map((item) => (
            <article
              key={item.number}
              className="flex flex-col rounded-2xl border border-border bg-surface p-6 transition hover:-translate-y-1 hover:shadow-lg hover:shadow-primary/5"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-sm font-bold text-accent">
                {item.number}
              </span>

              <h3 className="mt-5 text-lg font-bold text-primary">
                {item.title}
              </h3>

              <p className="mt-3 flex-1 text-sm leading-7 text-muted">
                {item.description}
              </p>

              <Link
                href={item.href}
                className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-accent transition hover:gap-3"
              >
                {item.action}
                <span aria-hidden="true">&rarr;</span>
              </Link>
            </article>
          ))}
        </div>
      </section>

      {/* RECENT PERSONAL REPORTS */}
      <section className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
        <div>
          <h2 className="text-xl font-bold text-primary">
            Your recent reports
          </h2>

          <p className="mt-1 text-sm text-muted">
            Your latest traffic observations and their current status.
          </p>
        </div>

        {dashboard.reportsError ? (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {dashboard.reportsError}
          </div>
        ) : dashboard.recentReports.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-border bg-background px-5 py-10 text-center">
            <h3 className="font-semibold text-primary">
              No reports submitted yet
            </h3>

            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
              Your submitted traffic observations will appear here.
              Start contributing by reporting a road situation.
            </p>

            <Link
              href="/citizen/reports/new"
              className="mt-5 inline-flex rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
            >
              Submit your first report
            </Link>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {dashboard.recentReports.map((report) => (
              <article
                key={report.id}
                className="rounded-xl border border-border p-4"
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-primary">
                      {report.report_type_label || "Traffic report"}
                    </h3>

                    <p className="mt-1 text-sm text-muted">
                      {report.location_name}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        SEVERITY_STYLES[report.severity] ||
                        "bg-background text-muted"
                      }`}
                    >
                      {report.severity_label || "Severity unavailable"}
                    </span>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        report.is_active
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {report.is_active ? "Active" : "Expired"}
                    </span>
                  </div>
                </div>

                {report.description && (
                  <p className="mt-3 text-sm leading-6 text-muted">
                    {report.description}
                  </p>
                )}

                <p className="mt-3 text-xs text-muted">
                  Submitted: {formatReportedTime(report.reported_at)}
                </p>
              </article>
            ))}
          </div>
        )}

        {dashboard.totalReports > 5 && !dashboard.reportsError && (
          <p className="mt-4 text-xs text-muted">
            Showing your five most recent submissions.
          </p>
        )}
      </section>

      {/* INFORMATION NOTICE */}
      <section className="flex items-start gap-4 rounded-xl border border-orange-100 bg-orange-50/70 p-5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white font-bold text-accent">
          i
        </span>

        <div>
          <h3 className="text-sm font-bold text-primary">
            A note about community reports
          </h3>

          <p className="mt-1 text-xs leading-6 text-muted">
            TrafficSense reports are community observations.
            They are not independently verified live traffic
            information or an emergency response service.
          </p>
        </div>
      </section>

    </div>
  );
}
