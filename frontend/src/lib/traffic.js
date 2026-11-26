import {
    getApiBaseUrl,
    getCsrfToken,
} from "@/lib/auth";

const REPORTS_ENDPOINT = "/api/traffic/reports/";
const SAVED_PLACES_ENDPOINT = "/api/traffic/saved-places/";

function buildQueryString(params) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") {
            searchParams.set(key, String(value));
        }
    });
    return searchParams.toString();
}

async function readApiResponse(response) {
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
        return null;
    }
    return response.json();
}

async function requestTrafficApi(url, signal) {
    const response = await fetch(url, {
        method: "GET",
        credentials: "omit",
        cache: "no-store",
        signal,
    });
    const data = await readApiResponse(response);
    if(!response.ok) {
        const error = new Error(
            data?.detail ||
            data?.message ||
            "Unable to retrieve traffic reports."
        );
        error.status = response.status;
        error.data = data;
        throw error;
    }
    return data;
}

// Fetch paginated community reports.
export async function getCommunityReports({
    location = "",
    type = "",
    severity = "",
    page = 1,
    signal,
} = {}) {
    const query = buildQueryString({
        location,
        type,
        severity,
        page,
    });
    const url = `${getApiBaseUrl()}${REPORTS_ENDPOINT}?${query}`;
    return requestTrafficApi(url, signal);
}

// Fetch map reports inside the currently visible map boundaries.
export async function getMapReports({
    north,
    south,
    east,
    west,
    location = "",
    type = "",
    severity = "",
    limit = 500,
    signal,
}) {
    const query = buildQueryString({
        north,
        south,
        east,
        west,
        location,
        type,
        severity,
        limit,
    });
    const url = `${getApiBaseUrl()}${REPORTS_ENDPOINT}map/?${query}`;
    return requestTrafficApi(url, signal);
}


export async function createCommunityReport(payload) {
  const csrfToken = await getCsrfToken();
  const response = await fetch(
    `${getApiBaseUrl()}/api/traffic/reports/create/`,
    {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken,
      },
      body: JSON.stringify(payload),
    }
  );
  const data = await readApiResponse(response);
  if (!response.ok) {
    const validationMessages = data
      ? Object.entries(data)
          .map(([field, errors]) => {
            const message = Array.isArray(errors)
              ? errors.join(", ")
              : String(errors);

            return `${field}: ${message}`;
          })
          .join("; ")
      : "";
    const error = new Error(
      data?.detail ||
      validationMessages ||
      "Unable to submit the traffic report."
    );
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

// Handle authenticated Saved Places API requests.
async function requestSavedPlacesApi(
  path,
  {
    method = "GET",
    payload,
    signal,
  } = {}
) {
  const headers = {};
  const options = {
    method,
    credentials: "include",
    cache: "no-store",
    headers,
    signal,
  };

  // State-changing requests require Django CSRF protection.
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    headers["X-CSRFToken"] = await getCsrfToken();
  }

  // Attach JSON data when a payload is provided.
  if (payload !== undefined) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(payload);
  }

  const response = await fetch(
    `${getApiBaseUrl()}${path}`,
    options
  );

  const data = await readApiResponse(response);

  if (!response.ok) {
    const validationMessages = data
      ? Object.entries(data)
          .map(([field, errors]) => {
            const message = Array.isArray(errors)
              ? errors.join(", ")
              : String(errors);

            return `${field}: ${message}`;
          })
          .join("; ")
      : "";

    const error = new Error(
      data?.detail ||
      data?.message ||
      validationMessages ||
      "Unable to process the saved place request."
    );

    error.status = response.status;
    error.data = data;

    throw error;
  }

  return data;
}


// Retrieve the current citizen's saved places.
export async function getSavedPlaces({ signal } = {}) {
  return requestSavedPlacesApi(
    SAVED_PLACES_ENDPOINT,
    { signal }
  );
}


// Create a new saved place.
export async function createSavedPlace(payload) {
  return requestSavedPlacesApi(
    SAVED_PLACES_ENDPOINT,
    {
      method: "POST",
      payload,
    }
  );
}


// Update an existing saved place.
export async function updateSavedPlace(id, payload) {
  return requestSavedPlacesApi(
    `${SAVED_PLACES_ENDPOINT}${id}/`,
    {
      method: "PATCH",
      payload,
    }
  );
}


// Delete an existing saved place.
export async function deleteSavedPlace(id) {
  return requestSavedPlacesApi(
    `${SAVED_PLACES_ENDPOINT}${id}/`,
    {
      method: "DELETE",
    }
  );
}

// Retrieve active traffic reports near a saved place.
export async function getNearbyReports(
  placeId,
  {
    radiusKm = 2,
    signal,
  } = {}
) {
  const query = new URLSearchParams({
    radius_km: String(radiusKm),
  });

  return requestSavedPlacesApi(
    `${SAVED_PLACES_ENDPOINT}${placeId}/nearby-reports/?${query}`,
    {
      signal,
    }
  );
}

// Retrieve the authenticated citizen's own traffic report history.
export async function getMyTrafficReports({
  page = 1,
  pageSize,
  signal,
} = {}) {
  const query = buildQueryString({
    page,
    page_size: pageSize,
  });

  return requestSavedPlacesApi(
    `${REPORTS_ENDPOINT}mine/?${query}`,
    {
      signal,
    }
  );
}