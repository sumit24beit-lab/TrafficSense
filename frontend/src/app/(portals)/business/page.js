"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import BusinessLogoutButton from "@/components/business/BusinessLogoutButton";

import {
  getBusinesses,
  createBusiness,
} from "@/lib/business";

const BUSINESS_TYPES = [
  { value: "food_delivery", label: "Food Delivery" },
  { value: "retail", label: "Retail" },
  { value: "e_commerce", label: "E-commerce" },
  { value: "logistics", label: "Logistics" },
  { value: "other", label: "Other" },
];

const INITIAL_FORM = {
  name: "",
  business_type: "food_delivery",
  description: "",
};

function normalizeBusinesses(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function getRoleLabel(role) {
  const labels = {
    owner: "Owner",
    manager: "Manager",
    dispatcher: "Dispatcher",
    delivery_partner: "Delivery Partner",
  };

  return labels[role] || role || "Member";
}

function formatDate(value) {
  if (!value) return "Recently created";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Recently created";
  }

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function BusinessWorkspacePage() {
  const router = useRouter();

  const [businesses, setBusinesses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Retrieve the authenticated user's business workspaces.
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadBusinesses() {
      try {
        const data = await getBusinesses({
          signal: controller.signal,
        });

        if (!active) return;

        setBusinesses(normalizeBusinesses(data));
        setLoadError("");
      } catch (error) {
        if (!active || error.name === "AbortError") return;

        setLoadError(
          error.message ||
            "Unable to load your business workspaces."
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadBusinesses();

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  function handleFieldChange(event) {
    const { name, value } = event.target;

    setForm((current) => ({
      ...current,
      [name]: value,
    }));

    setCreateError("");
  }

  // Create a business and receive the initial Owner membership.
  async function handleCreateBusiness(event) {
    event.preventDefault();

    const businessName = form.name.trim();

    if (!businessName) {
      setCreateError("Enter a business name.");
      return;
    }

    setCreating(true);
    setCreateError("");
    setSuccessMessage("");

    try {
      const newBusiness = await createBusiness({
        name: businessName,
        business_type: form.business_type,
        description: form.description.trim(),
      });

      setBusinesses((current) => [
        ...current,
        newBusiness,
      ]);

      setForm(INITIAL_FORM);
      setShowForm(false);

      setSuccessMessage(
        `${newBusiness.name} was created successfully. You are its Owner.`
      );
    } catch (error) {
      setCreateError(
        error.message ||
          "Unable to create the business. Please try again."
      );
    } finally {
      setCreating(false);
    }
  }

  function openBusiness(businessId) {
    router.push(
      `/business/${businessId}/dashboard`
    );
  }

  return (
    <main className="min-h-screen bg-[#f1f5f9] text-slate-900">

      {/* BUSINESS HEADER */}
      <header className="bg-[#101c2e] text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-6 sm:px-8 lg:px-10">
          <div>
            <p className="text-xs font-bold tracking-[0.2em] text-teal-400">
              TRAFFICSENSE / BUSINESS
            </p>

            <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
              Business workspaces
            </h1>

            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">
              Manage your business operations, teams and
              delivery activities from one workspace.
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden h-12 w-12 items-center justify-center rounded-2xl border border-slate-700 bg-slate-800 text-lg font-bold text-teal-400 sm:flex">
              TS
            </div>
            <BusinessLogoutButton />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-9 sm:px-8 lg:px-10">

        {/* PAGE INTRODUCTION */}
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Workspace management
            </p>

            <h2 className="mt-2 text-xl font-bold text-slate-900">
              Your businesses
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              Select a workspace or create a new one.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowForm((current) => !current);
              setCreateError("");
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0f766e] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#115e59]"
          >
            <span className="text-lg">+</span>
            Create business
          </button>
        </div>

        {/* SUCCESS MESSAGE */}
        {successMessage && (
          <div
            role="status"
            className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            {successMessage}
          </div>
        )}

        {/* CREATE BUSINESS FORM */}
        {showForm && (
          <section className="mt-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Create a business workspace
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  You will automatically become its Owner.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close business form"
                className="rounded-lg px-3 py-1 text-xl text-slate-400 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={handleCreateBusiness}
              className="mt-7 space-y-5"
            >
              <div>
                <label
                  htmlFor="business-name"
                  className="mb-2 block text-sm font-semibold text-slate-700"
                >
                  Business name
                </label>

                <input
                  id="business-name"
                  name="name"
                  value={form.name}
                  onChange={handleFieldChange}
                  required
                  maxLength={150}
                  placeholder="e.g. Panvel Delivery Services"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/10"
                />
              </div>

              <div>
                <label
                  htmlFor="business-type"
                  className="mb-2 block text-sm font-semibold text-slate-700"
                >
                  Business category
                </label>

                <select
                  id="business-type"
                  name="business_type"
                  value={form.business_type}
                  onChange={handleFieldChange}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/10"
                >
                  {BUSINESS_TYPES.map((type) => (
                    <option
                      key={type.value}
                      value={type.value}
                    >
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="business-description"
                  className="mb-2 block text-sm font-semibold text-slate-700"
                >
                  Description
                  <span className="ml-2 font-normal text-slate-400">
                    (Optional)
                  </span>
                </label>

                <textarea
                  id="business-description"
                  name="description"
                  rows={3}
                  value={form.description}
                  onChange={handleFieldChange}
                  placeholder="Briefly describe your business operations."
                  className="w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/10"
                />
              </div>

              {createError && (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {createError}
                </p>
              )}

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-[#0f766e] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#115e59] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {creating
                    ? "Creating workspace..."
                    : "Create workspace"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setCreateError("");
                  }}
                  disabled={creating}
                  className="rounded-xl border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        {/* BUSINESS LIST */}
        <section className="mt-8">

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
              <p className="text-sm font-medium text-slate-500">
                Loading your business workspaces...
              </p>
            </div>
          ) : loadError ? (
            <div className="rounded-2xl border border-red-200 bg-white p-7">
              <p
                role="alert"
                className="text-sm text-red-700"
              >
                {loadError}
              </p>

              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-4 text-sm font-semibold text-teal-700 underline"
              >
                Try again
              </button>
            </div>
          ) : businesses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-2xl text-teal-700">
                +
              </div>

              <h3 className="mt-5 text-lg font-bold text-slate-900">
                No business workspaces yet
              </h3>

              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                Create your first business workspace to
                start managing operational areas, teams
                and delivery activities.
              </p>

              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="mt-6 rounded-xl bg-[#0f766e] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#115e59]"
              >
                Create your first business
              </button>
            </div>
          ) : (
            <>
              <div className="mb-5 flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-600">
                  Available workspaces
                </p>

                <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-bold text-slate-700">
                  {businesses.length}{" "}
                  {businesses.length === 1
                    ? "Business"
                    : "Businesses"}
                </span>
              </div>

              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {businesses.map((business) => (
                  <article
                    key={business.id}
                    className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:border-teal-300 hover:shadow-lg"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#e6f4f2] text-lg font-bold text-teal-800">
                        {business.name?.charAt(0).toUpperCase() || "B"}
                      </div>

                      <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">
                        {getRoleLabel(business.membership_role)}
                      </span>
                    </div>

                    <h3 className="mt-5 text-lg font-bold text-slate-900">
                      {business.name}
                    </h3>

                    <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      {business.business_type_label ||
                        business.business_type}
                    </p>

                    <p className="mt-3 min-h-12 text-sm leading-6 text-slate-500">
                      {business.description ||
                        "No business description provided."}
                    </p>

                    <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Created
                        </p>

                        <p className="mt-1 text-xs font-medium text-slate-600">
                          {formatDate(business.created_at)}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={!business.is_active}
                        onClick={() => openBusiness(business.id)}
                        className="rounded-lg bg-[#101c2e] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Open workspace →
                      </button>
                    </div>

                    {!business.is_active && (
                      <p className="mt-3 text-xs text-red-600">
                        This business workspace is inactive.
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
