"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { getCurrentUser } from "@/lib/auth";
import { createCommunityReport } from "@/lib/traffic";
import LocationAutocomplete from "@/components/portal/LocationAutocomplete";

const REPORT_TYPES = [
  { value: "accident", label: "Accident" },
  { value: "construction", label: "Road construction" },
  { value: "heavy_traffic", label: "Heavy traffic" },
  { value: "road_closure", label: "Road closure" },
  { value: "waterlogging", label: "Waterlogging" },
  { value: "other", label: "Other" },
];

const SEVERITIES = [
  {
    value: "low",
    label: "Low",
    description: "Minor disruption",
  },
  {
    value: "medium",
    label: "Medium",
    description: "Noticeable delay",
  },
  {
    value: "high",
    label: "High",
    description: "Significant disruption",
  },
  {
    value: "severe",
    label: "Severe",
    description: "Major road disruption",
  },
];

export default function NewTrafficReportPage() {
  const router = useRouter();

  const [authStatus, setAuthStatus] = useState("checking");
  const [authError, setAuthError] = useState("");

  const [selectedLocation, setSelectedLocation] = useState(null);

  const [reportType, setReportType] = useState("");
  const [severity, setSeverity] = useState("medium");
  const [description, setDescription] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [successReport, setSuccessReport] = useState(null);

  // Verify the citizen's Django session before allowing submission.
  useEffect(() => {
    let active = true;

    getCurrentUser()
      .then((data) => {
        if (!active) return;

        if (!data.authenticated) {
          router.replace("/login");
          return;
        }

        setAuthStatus("authenticated");
      })
      .catch((error) => {
        if (!active) return;

        setAuthError(error.message);
        setAuthStatus("error");
      });

    return () => {
      active = false;
    };
  }, [router]);

  function resetForm() {
    setSelectedLocation(null);
    setReportType("");
    setSeverity("medium");
    setDescription("");
    setSubmitError("");
    setSuccessReport(null);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitError("");

    if (!selectedLocation) {
      setSubmitError(
        "Please select a suggested location before submitting."
      );
      return;
    }

    if (selectedLocation.formatted.length > 200) {
      setSubmitError(
        "The selected address is too long. Choose a more specific location."
      );
      return;
    }

    if (!reportType) {
      setSubmitError("Please select an incident type.");
      return;
    }

    if (
      !Number.isFinite(Number(selectedLocation.lat)) ||
      !Number.isFinite(Number(selectedLocation.lon))
    ) {
      setSubmitError("The selected location has invalid coordinates.");
      return;
    }

    const payload = {
      location_name: selectedLocation.formatted,
      latitude: Number(selectedLocation.lat).toFixed(6),
      longitude: Number(selectedLocation.lon).toFixed(6),
      report_type: reportType,
      severity,
      description: description.trim(),
    };

    setSubmitting(true);

    try {
      const createdReport = await createCommunityReport(payload);

      setSuccessReport(createdReport);
    } catch (error) {
      setSubmitError(
        error.status === 401
          ? "Your login session has expired. Please sign in again."
          : error.message
      );
    } finally {
      setSubmitting(false);
    }
  }

  // Authentication verification state.
  if (authStatus === "checking") {
    return (
      <div className="mx-auto flex min-h-[55vh] max-w-xl items-center justify-center">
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

  if (authStatus !== "authenticated") {
    return null;
  }

  // Successful submission screen.
  if (successReport) {
    return (
      <div className="mx-auto max-w-2xl py-10">
        <div className="rounded-2xl border border-emerald-200 bg-surface p-8 text-center shadow-sm">

          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-700">
            ✓
          </div>

          <h1 className="mt-5 text-2xl font-bold text-foreground">
            Report submitted successfully
          </h1>

          <p className="mt-2 text-sm leading-6 text-muted">
            Thank you for contributing to community traffic awareness.
            Your report has been saved.
          </p>

          <div className="mt-6 rounded-xl bg-background p-5 text-left">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Report reference
            </p>

            <p className="mt-1 font-semibold text-foreground">
              #{successReport.id}
            </p>

            <p className="mt-4 text-sm font-medium text-foreground">
              {successReport.location_name}
            </p>

            <p className="mt-2 text-xs text-muted">
              {successReport.report_type_label} · {successReport.severity_label}
            </p>

            <p className="mt-3 text-xs text-muted">
              Your report is currently active and has a default
              validity of two hours.
            </p>
          </div>

          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              href="/citizen/reports"
              className="rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
            >
              View community reports
            </Link>

            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-border px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-background"
            >
              Submit another report
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-7">

      {/* Page heading */}

      <section>
        <Link
          href="/citizen/reports"
          className="text-sm font-medium text-muted transition hover:text-accent"
        >
          ← Back to community reports
        </Link>

        <p className="mt-6 text-sm font-semibold uppercase tracking-wider text-accent">
          Citizen Portal
        </p>

        <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground">
          Report a traffic incident
        </h1>

        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          Help other citizens make better travel decisions by
          sharing traffic disruptions in your area.
        </p>
      </section>

      {/* Submission form */}

      <form
        onSubmit={handleSubmit}
        className="space-y-7 rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-7"
      >

        {/* Location */}

        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Where is the incident?
            </h2>

            <p className="mt-1 text-sm text-muted">
              Search for a road, landmark, railway station or area.
            </p>
          </div>

          <LocationAutocomplete
            selectedLocation={selectedLocation}
            onLocationSelect={setSelectedLocation}
            disabled={submitting}
          />
        </section>

        <div className="border-t border-border" />

        {/* Incident type */}

        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              What happened?
            </h2>

            <p className="mt-1 text-sm text-muted">
              Choose the type of traffic disruption.
            </p>
          </div>

          <div>
            <label
              htmlFor="report-type"
              className="mb-2 block text-sm font-medium text-foreground"
            >
              Incident type
              <span className="ml-1 text-danger">*</span>
            </label>

            <select
              id="report-type"
              value={reportType}
              onChange={(event) => setReportType(event.target.value)}
              required
              disabled={submitting}
              className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none focus:border-accent disabled:opacity-60"
            >
              <option value="" disabled>
                Select an incident type
              </option>

              {REPORT_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>
        </section>

        <div className="border-t border-border" />

        {/* Severity */}

        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              How serious is it?
            </h2>

            <p className="mt-1 text-sm text-muted">
              Choose the severity based on the disruption you observed.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {SEVERITIES.map((item) => (
              <label
                key={item.value}
                className={`cursor-pointer rounded-xl border p-4 transition ${
                  severity === item.value
                    ? "border-accent bg-orange-50"
                    : "border-border hover:bg-background"
                }`}
              >
                <input
                  type="radio"
                  name="severity"
                  value={item.value}
                  checked={severity === item.value}
                  onChange={(event) => setSeverity(event.target.value)}
                  disabled={submitting}
                  className="sr-only"
                />

                <span className="block text-sm font-semibold text-foreground">
                  {item.label}
                </span>

                <span className="mt-1 block text-xs text-muted">
                  {item.description}
                </span>
              </label>
            ))}
          </div>
        </section>

        <div className="border-t border-border" />

        {/* Description */}

        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Additional details
            </h2>

            <p className="mt-1 text-sm text-muted">
              Describe what you observed. This is optional.
            </p>
          </div>

          <div>
            <label
              htmlFor="report-description"
              className="mb-2 block text-sm font-medium text-foreground"
            >
              Description
            </label>

            <textarea
              id="report-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={submitting}
              maxLength={1000}
              rows={5}
              placeholder="Example: Heavy congestion near the entrance. Vehicles are moving very slowly."
              className="w-full resize-y rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted focus:border-accent disabled:opacity-60"
            />

            <p className="mt-1 text-right text-xs text-muted">
              {description.length}/1000 characters
            </p>
          </div>
        </section>

        {/* Important information */}

        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h3 className="text-sm font-semibold text-amber-900">
            Before submitting
          </h3>

          <ul className="mt-2 space-y-1 text-xs leading-5 text-amber-800">
            <li>• Report only conditions you have actually observed.</li>
            <li>• Select the correct location and incident type.</li>
            <li>• Your report will automatically expire after two hours.</li>
            <li>• Community reports are observations, not verified live traffic measurements.</li>
          </ul>
        </section>

        {/* Submission errors */}

        {submitError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {submitError}

            {submitError.includes("session") && (
              <span>
                {" "}
                <Link
                  href="/login"
                  className="font-semibold underline"
                >
                  Sign in again
                </Link>
              </span>
            )}
          </div>
        )}

        {/* Submit */}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link
            href="/citizen/reports"
            className="rounded-xl border border-border px-6 py-3 text-center text-sm font-semibold text-foreground transition hover:bg-background"
          >
            Cancel
          </Link>

          <button
            type="submit"
            disabled={submitting || !selectedLocation}
            className="rounded-xl bg-accent px-7 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Submitting report..." : "Submit traffic report"}
          </button>
        </div>

      </form>

      <p className="text-center text-xs leading-5 text-muted">
        TrafficSense uses the account currently signed in to
        associate your report with its actual submitter.
      </p>

    </div>
  );
}
