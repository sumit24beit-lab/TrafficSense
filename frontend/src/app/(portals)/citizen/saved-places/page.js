"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { getCurrentUser } from "@/lib/auth";
import {
  getSavedPlaces,
  createSavedPlace,
  updateSavedPlace,
  deleteSavedPlace,
} from "@/lib/traffic";

import LocationAutocomplete from "@/components/portal/LocationAutocomplete";
import NearbyReports from "@/components/portal/NearbyReports";

const CATEGORY_LABELS = {
  home: "Home",
  workplace: "Workplace",
  college: "College",
  market: "Market",
  other: "Other",
};

function normalizeSavedPlaces(data) {
  if (Array.isArray(data)) {
    return data;
  }

  if (Array.isArray(data?.results)) {
    return data.results;
  }

  return [];
}

export default function SavedPlacesPage() {
  const router = useRouter();

  const [authStatus, setAuthStatus] = useState("checking");
  const [places, setPlaces] = useState([]);
  const [error, setError] = useState("");

  // Add-place form state.
  const [showForm, setShowForm] = useState(false);
  const [placeName, setPlaceName] = useState("");
  const [category, setCategory] = useState("home");
  const [selectedLocation, setSelectedLocation] = useState(null);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");

  const [editingPlace, setEditingPlace] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [actionError, setActionError] = useState("");

  // Verify authentication and retrieve saved places.
  useEffect(() => {
    let active = true;

    async function loadSavedPlaces() {
      try {
        const userData = await getCurrentUser();

        if (!active) return;

        if (!userData.authenticated) {
          router.replace("/login");
          return;
        }

        setAuthStatus("loading");

        const data = await getSavedPlaces();

        if (!active) return;

        setPlaces(normalizeSavedPlaces(data));
        setAuthStatus("ready");
      } catch (err) {
        if (!active) return;

        setError(
          err.status === 403
            ? "Your session may have expired. Please sign in again."
            : err.message || "Unable to load saved places."
        );

        setAuthStatus("error");
      }
    }

    loadSavedPlaces();

    return () => {
      active = false;
    };
  }, [router]);

  // Reset the add-place form.
  function resetForm() {
    setPlaceName("");
    setCategory("home");
    setSelectedLocation(null);
    setFormError("");
    setEditingPlace(null);
  }

  // Submit a new saved place.
  async function handleCreatePlace(event) {
    event.preventDefault();

    setFormError("");
    setFormSuccess("");

    const trimmedName = placeName.trim();
    const formattedLocation = selectedLocation?.formatted?.trim();

    if (!trimmedName) {
      setFormError("Please enter a name for this place.");
      return;
    }

    if (!selectedLocation || !formattedLocation) {
      setFormError("Please select a suggested location.");
      return;
    }

    if (trimmedName.length > 80) {
      setFormError("The place name cannot exceed 80 characters.");
      return;
    }

    if (formattedLocation.length > 255) {
      setFormError("Please choose a shorter location address.");
      return;
    }

    const rawLatitude = selectedLocation.lat;
    const rawLongitude = selectedLocation.lon;

    if (
      rawLatitude === undefined ||
      rawLatitude === null ||
      String(rawLatitude).trim() === "" ||
      rawLongitude === undefined ||
      rawLongitude === null ||
      String(rawLongitude).trim() === ""
    ) {
      setFormError("The selected location has no valid coordinates.");
      return;
    }

    const latitude = Number(rawLatitude);
    const longitude = Number(rawLongitude);

    if (
      !Number.isFinite(latitude) ||
      latitude < -90 ||
      latitude > 90
    ) {
      setFormError("The selected location has invalid latitude.");
      return;
    }

    if (
      !Number.isFinite(longitude) ||
      longitude < -180 ||
      longitude > 180
    ) {
      setFormError("The selected location has invalid longitude.");
      return;
    }

    const payload = {
      name: trimmedName,
      category,
      location_name: formattedLocation,
      latitude: latitude.toFixed(6),
      longitude: longitude.toFixed(6),
      provider_place_id: selectedLocation.place_id || "",
    };

    setSaving(true);

    try {
      const savedPlace = editingPlace
        ? await updateSavedPlace(editingPlace.id, payload)
        : await createSavedPlace(payload);
      setPlaces((currentPlaces) =>
        editingPlace
            ? currentPlaces.map((place) =>
                place.id === savedPlace.id ? savedPlace : place
            )
            : [savedPlace, ...currentPlaces]
      );
      const wasEditing = Boolean(editingPlace);
      resetForm();
      setShowForm(false);
      setFormSuccess(
        wasEditing
            ? "Your saved place has been updated successfully."
            : "Your place has been saved successfully."
      );
    } catch (err) {
      setFormError(
        err.status === 401
          ? "Your login session has expired. Please sign in again."
          : err.status === 403
            ? "Your session or CSRF token could not be verified. Refresh the page and try again."
            : err.message || "Unable to save this place."
      );
    } finally {
      setSaving(false);
    }
  }

  function handleEditPlace(place) {
    setEditingPlace(place);
    setPlaceName(place.name);
    setCategory(place.category);
    setSelectedLocation({
        formatted: place.location_name,
        lat: place.latitude,
        lon: place.longitude,
        place_id: place.provider_place_id || "",
    });
    setFormError("");
    setFormSuccess("");
    setActionError("");
    setShowForm(true);
  }

  async function handleDeletePlace(place) {
    const confirmed = window.confirm(
        `Are you sure you want to delete "${place.name}"?`
    );
    if (!confirmed) return;
    setDeletingId(place.id);
    setActionError("");
    setFormSuccess("");
    try {
        await deleteSavedPlace(place.id);
        setPlaces((currentPlaces) =>
         currentPlaces.filter(
            (item) => item.id !== place.id
         )
        );
        if (editingPlace?.id === place.id) {
            resetForm();
            setShowForm(false);
        }
        setFormSuccess(`${place.name} was deleted successfully.`);
    } catch (err) {
        setActionError(
            err.message || "Unable to delete this saved place."
        );
    } finally {
        setDeletingId(null);
    }
  }

  // Authentication verification state.
  if (authStatus === "checking") {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <p className="text-sm text-muted">
          Verifying your citizen account...
        </p>
      </div>
    );
  }

  // Loading state.
  if (authStatus === "loading") {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <p className="text-sm text-muted">
          Loading your saved places...
        </p>
      </div>
    );
  }

  // Error state.
  if (authStatus === "error") {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-border bg-surface p-8 text-center">
        <h1 className="text-xl font-bold text-foreground">
          Unable to load saved places
        </h1>

        <p className="mt-2 text-sm text-muted">
          {error}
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

  return (
    <div className="mx-auto w-full max-w-5xl space-y-7">

      {/* Page heading */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-accent">
            Citizen Portal
          </p>

          <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground">
            Saved places
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Keep your frequently visited locations together.
            Your saved places are private to your account.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError("");
            setFormSuccess("");
            setActionError("");
            setShowForm(true);
          }}
          disabled={showForm}
          className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          + Add a place
        </button>
      </section>

      {/* Success message */}
      {formSuccess && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
        >
          {formSuccess}
        </div>
      )}

      {actionError && (
        <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
            {actionError}
        </div>
      )}

      {/* Add-place form */}
      {showForm && (
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-7">

          <div className="mb-6">
            <h2 className="text-lg font-semibold text-foreground">
              {editingPlace ? "Edit saved place" : "Add a saved place"}
            </h2>

            <p className="mt-1 text-sm text-muted">
              Save a frequently visited location for future use.
            </p>
          </div>

          <form
            onSubmit={handleCreatePlace}
            className="space-y-5"
          >

            {/* Place name */}
            <div>
              <label
                htmlFor="place-name"
                className="mb-2 block text-sm font-medium text-foreground"
              >
                Place name
                <span className="ml-1 text-danger">*</span>
              </label>

              <input
                id="place-name"
                type="text"
                value={placeName}
                onChange={(event) => setPlaceName(event.target.value)}
                maxLength={80}
                required
                disabled={saving}
                placeholder="Example: My Home"
                className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted focus:border-accent disabled:opacity-60"
              />
            </div>

            {/* Category */}
            <div>
              <label
                htmlFor="place-category"
                className="mb-2 block text-sm font-medium text-foreground"
              >
                Category
                <span className="ml-1 text-danger">*</span>
              </label>

              <select
                id="place-category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                disabled={saving}
                className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent disabled:opacity-60"
              >
                {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            {/* Location */}
            <LocationAutocomplete
              key={editingPlace?.id ?? "new-place"}
              selectedLocation={selectedLocation}
              onLocationSelect={setSelectedLocation}
              disabled={saving}
              label="Saved location"
              placeholder="Search a road, landmark, railway station or area..."
            />

            {/* Coordinate explanation */}
            <p className="text-xs leading-5 text-muted">
              Select a suggested location so TrafficSense can
              capture its geographical coordinates accurately.
            </p>

            {/* Form error */}
            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
              >
                {formError}
              </div>
            )}

            {/* Form actions */}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">

              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowForm(false);
                }}
                disabled={saving}
                className="rounded-xl border border-border px-6 py-3 text-sm font-semibold text-foreground transition hover:bg-background disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving || !selectedLocation}
                className="rounded-xl bg-accent px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? editingPlace ? "Updating place..." : "Saving place..." : editingPlace ? "Save changes" : "Save place"}
              </button>

            </div>
          </form>
        </section>
      )}

      {/* Saved places count */}
      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
        <p className="text-sm text-muted">
          Your saved locations
        </p>

        <p className="mt-1 text-3xl font-bold text-foreground">
          {places.length}
        </p>
      </section>

      {/* Saved places list */}
      <section className="space-y-4">

        <div>
          <h2 className="text-lg font-semibold text-foreground">
            Your places
          </h2>

          <p className="mt-1 text-sm text-muted">
            Locations associated with your citizen account.
          </p>
        </div>

        {places.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center">

            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-background text-muted">
              <span className="text-2xl">⌖</span>
            </div>

            <h3 className="mt-4 text-lg font-semibold text-foreground">
              No saved places yet
            </h3>

            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
              Save locations such as Home, Workplace, College
              and Market to keep your frequently visited places together.
            </p>

            {!showForm && (
              <button
                type="button"
                onClick={() => {
                  setFormError("");
                  setFormSuccess("");
                  setShowForm(true);
                }}
                className="mt-5 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
              >
                Add your first place
              </button>
            )}

          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {places.map((place) => (
              <article
                key={place.id}
                className="rounded-2xl border border-border bg-surface p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-foreground">
                      {place.name}
                    </h3>
                    <span className="mt-2 inline-block rounded-full bg-background px-3 py-1 text-xs font-medium text-muted">
                      {CATEGORY_LABELS[place.category] || "Other"}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs text-muted">
                    #{place.id}
                  </span>
                </div>
                <p className="mt-4 text-sm leading-6 text-muted">
                  {place.location_name}
                </p>
                <p className="mt-3 text-xs text-muted">
                  Coordinates: {place.latitude}, {place.longitude}
                </p>
                <NearbyReports placeId={place.id} />
                {/* Edit and Delete actions */}
                <div className="mt-5 flex gap-3">
                  <button
                    type="button"
                    onClick={() => handleEditPlace(place)}
                    disabled={saving || deletingId !== null}
                    className="flex-1 rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-background disabled:opacity-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePlace(place)}
                    disabled={saving || deletingId !== null}
                    className="flex-1 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                  >
                    {deletingId === place.id ? "Deleting..." : "Delete"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Back navigation */}
      <div className="border-t border-border pt-5">
        <Link
          href="/citizen/dashboard"
          className="text-sm font-medium text-muted transition hover:text-accent"
        >
          Back to dashboard
        </Link>
      </div>

    </div>
  );
}
