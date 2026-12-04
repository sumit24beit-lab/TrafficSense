import {
  getApiBaseUrl,
  getCsrfToken,
} from "@/lib/auth";

const BUSINESSES_ENDPOINT = "/api/traffic/businesses/";

async function readApiResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    return null;
  }
  return response.json();
}

function getErrorMessage(data, fallback) {
  if (data?.detail) return data.detail;
  if (data?.message) return data.message;
  if (data && typeof data === "object") {
    return Object.entries(data)
      .map(([field, errors]) => {
        const message = Array.isArray(errors)
          ? errors.join(", ")
          : String(errors);
        return `${field}: ${message}`;
      })
      .join("; ") || fallback;
  }
  return fallback;
}

async function requestBusinessApi(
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
  // Obtain CSRF protection for state-changing requests.
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    headers["X-CSRFToken"] = await getCsrfToken();
  }
  // Attach JSON data when a payload is supplied.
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
    const error = new Error(
      getErrorMessage(
        data,
        "Unable to process the business request."
      )
    );
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

// Retrieve businesses belonging to the authenticated user.
export async function getBusinesses({ signal } = {}) {
  return requestBusinessApi(
    BUSINESSES_ENDPOINT,
    { signal }
  );
}
// Create a new business workspace.
export async function createBusiness(payload) {
  return requestBusinessApi(
    BUSINESSES_ENDPOINT,
    {
      method: "POST",
      payload,
    }
  );
}


// Normalize both regular arrays and DRF paginated responses.
function normalizeCollection(data) {
  if (Array.isArray(data)) {
    return data;
  }

  if (Array.isArray(data?.results)) {
    return data.results;
  }

  return [];
}

// Construct a resource URL for a specific business.
function getBusinessResourcePath(businessId, resource) {
  const id = Number(businessId);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Invalid business workspace ID.");
  }

  return `${BUSINESSES_ENDPOINT}${id}/${resource}/`;
}

// Retrieve one business from the authenticated user's workspaces.
export async function getBusinessById(
  businessId,
  { signal } = {}
) {
  const businesses = normalizeCollection(
    await getBusinesses({ signal })
  );

  const business = businesses.find(
    (item) => Number(item.id) === Number(businessId)
  );

  if (!business) {
    throw new Error(
      "Business workspace was not found or you do not have access."
    );
  }

  return business;
}

// Retrieve business team members.
export async function getBusinessMembers(
  businessId,
  { signal } = {}
) {
  const data = await requestBusinessApi(
    getBusinessResourcePath(businessId, "members"),
    { signal }
  );
  return normalizeCollection(data);
}
// Add an existing TrafficSense user to a business.
export async function addBusinessMember(
  businessId,
  payload
) {
  return requestBusinessApi(
    getBusinessResourcePath(businessId, "members"),
    {
      method: "POST",
      payload,
    }
  );
}

// Update a member's role or active status.
export async function updateBusinessMember(
  businessId,
  membershipId,
  payload
) {
  const id  = Number(membershipId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Invalid membership ID.");
  }
  return requestBusinessApi(
    getBusinessResourcePath(
      businessId,
      `members/${id}`
    ),
    {
      method: "PATCH",
      payload,
    }
  );
}

// Retrieve operational areas.
export async function getOperationalAreas(
  businessId,
  { signal } = {}
) {
  const data = await requestBusinessApi(
    getBusinessResourcePath(businessId, "areas"),
    { signal }
  );

  return normalizeCollection(data);
}

// Retrieve delivery trip records.
export async function getDeliveryTrips(
  businessId,
  { signal } = {}
) {
  const data = await requestBusinessApi(
    getBusinessResourcePath(
      businessId,
      "delivery-trips"
    ),
    { signal }
  );

  return normalizeCollection(data);
}

// Retrieve delivery trip analytics.
export async function getDeliveryTripAnalytics(
  businessId,
  { signal } = {}
) {
  return requestBusinessApi(
    getBusinessResourcePath(
      businessId,
      "delivery-trips/analytics"
    ),
    { signal }
  );
}
// Create an operational area for a business.
export async function createOperationalArea(
  businessId,
  payload
) {
  return requestBusinessApi(
    getBusinessResourcePath(businessId, "areas"),
    {
      method: "POST",
      payload,
    }
  );
}

// Update an operational area's details or active status.
export async function updateOperationalArea(
  businessId,
  areaId,
  payload
) {
  const id = Number(areaId);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Invalid operational area ID.");
  }

  return requestBusinessApi(
    getBusinessResourcePath(
      businessId,
      `areas/${id}`
    ),
    {
      method: "PATCH",
      payload,
    }
  );
}
