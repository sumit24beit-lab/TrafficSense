"use client";

import { useEffect, useState } from "react";

export default function LocationAutocomplete({
  selectedLocation,
  onLocationSelect,
  disabled = false,
  label = "Incident location",
  placeholder = "Search a road, landmark or area...",
  inputId = "traffic-location",
}) {
  const suggestionsId = `${inputId}-suggestions`;
  const [query, setQuery] = useState(
    selectedLocation?.formatted || ""
  );
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const searchText = query.trim();

    // Do not search until the user enters 3 characters.
    // State resets are handled by event handlers instead.
    if (
      searchText.length < 3 ||
      selectedLocation?.formatted === searchText
    ) {
      return;
    }

    const controller = new AbortController();

    const timer = setTimeout(async () => {
      if (controller.signal.aborted) return;

      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          `/api/locations/autocomplete/?text=${encodeURIComponent(searchText)}`,
          {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data?.detail || "Unable to search for locations."
          );
        }

        if (controller.signal.aborted) return;

        setSuggestions(data.results || []);
        setHasSearched(true);
        setIsOpen(true);
      } catch (err) {
        if (err.name !== "AbortError" && !controller.signal.aborted) {
          setError(err.message);
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, selectedLocation]);

  function handleChange(event) {
    setQuery(event.target.value);
    setSuggestions([]);
    setLoading(false);
    setError("");
    setHasSearched(false);
    setIsOpen(true);

    // Typing invalidates the previous coordinate selection.
    onLocationSelect(null);
  }

  function handleSelect(place) {
    setQuery(place.formatted);
    setSuggestions([]);
    setLoading(false);
    setError("");
    setHasSearched(false);
    setIsOpen(false);

    onLocationSelect(place);
  }

  return (
    <div className="relative space-y-2">
      <label
        htmlFor={inputId}
        className="block text-sm font-semibold text-foreground"
      >
        {label}
        <span className="ml-1 text-danger">*</span>
      </label>

      <input
        id={inputId}
        type="search"
        role="combobox"
        value={query}
        onChange={handleChange}
        onFocus={() => setIsOpen(true)}
        onBlur={() => {
          setTimeout(() => setIsOpen(false), 150);
        }}
        disabled={disabled}
        required
        autoComplete="off"
        placeholder={placeholder}
        className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted focus:border-accent disabled:cursor-not-allowed disabled:opacity-60"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-expanded={isOpen && suggestions.length > 0}
        aria-controls={suggestionsId}
      />

      {isOpen && query.trim().length >= 3 && (
        <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-xl border border-border bg-surface shadow-xl">
          {loading && (
            <p className="p-4 text-sm text-muted">
              Searching locations...
            </p>
          )}

          {!loading && suggestions.length > 0 && (
            <ul
              id={suggestionsId}
              role="listbox"
              className="max-h-64 overflow-y-auto py-1"
            >
              {suggestions.map((place) => (
                <li
                  key={place.place_id || `${place.lat}-${place.lon}`}
                  role="option"
                  aria-selected={false}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => handleSelect(place)}
                    className="w-full px-4 py-3 text-left transition hover:bg-background"
                  >
                    <span className="block text-sm font-semibold text-foreground">
                      {place.address_line1 || place.formatted}
                    </span>

                    <span className="mt-1 block text-xs leading-5 text-muted">
                      {place.address_line2 || place.formatted}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!loading &&
            hasSearched &&
            suggestions.length === 0 &&
            !error && (
              <p className="p-4 text-sm text-muted">
                No matching locations found. Try another search.
              </p>
            )}

          {error && (
            <p className="p-4 text-sm text-danger" role="alert">
              {error}
            </p>
          )}
        </div>
      )}

      {selectedLocation && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-sm font-semibold text-emerald-800">
            Location selected
          </p>

          <p className="mt-1 text-xs leading-5 text-emerald-700">
            {selectedLocation.formatted}
          </p>

          <p className="mt-2 text-xs text-emerald-700">
            Coordinates: {selectedLocation.lat},{" "}
            {selectedLocation.lon}
          </p>
        </div>
      )}

      {!selectedLocation && (
        <p className="text-xs text-muted">
          Select a suggested location to automatically capture its coordinates.
        </p>
      )}
    </div>
  );
}
