const API_BASE_URL = process.env.NEXT_PUBLIC_DJANGO_API_BASE_URL;

export function getApiBaseUrl() {
  if (!API_BASE_URL) {
    throw new Error("Django API URL is not configured.");
  }

  return API_BASE_URL.replace(/\/+$/, "");
}

async function readJsonResponse(response) {
  const contentType = response.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    return null;
  }

  return response.json();
}

// Obtain a fresh CSRF token from Django.
export async function getCsrfToken() {
  const response = await fetch(
    `${getApiBaseUrl()}/api/auth/csrf/`,
    {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    }
  );

  const data = await readJsonResponse(response);

  if (!response.ok || !data?.csrfToken) {
    throw new Error("Unable to obtain a CSRF token from Django.");
  }

  return data.csrfToken;
}

// Register a new TrafficSense account.
export async function signupUser({
  username,
  email,
  password,
  confirmPassword,
  accountPurpose,
}) {
  const csrfToken = await getCsrfToken();

  const response = await fetch(
    `${getApiBaseUrl()}/api/auth/signup/`,
    {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken,
      },
      body: JSON.stringify({
        username,
        email,
        password,
        confirmPassword,
        accountPurpose,
      }),
    }
  );

  const data = await readJsonResponse(response);

  if (!response.ok) {
    const error = new Error(
      data?.message || "Account registration failed."
    );

    error.status = response.status;
    error.data = data;

    throw error;
  }

  return data;
}

export async function loginUser({
  identity,
  password,
  rememberMe,
}) {
  const csrfToken = await getCsrfToken();

  const response = await fetch(
    `${getApiBaseUrl()}/api/auth/login/`,
    {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken,
      },
      body: JSON.stringify({
        identity,
        password,
        rememberMe,
      }),
    }
  );

  const data = await readJsonResponse(response);

  if (!response.ok) {
    const error = new Error(
      data?.message || "Login failed."
    );

    error.status = response.status;
    error.data = data;

    throw error;
  }

  return data;
}

export async function getCurrentUser() {
  const response = await fetch(
    `${getApiBaseUrl()}/api/auth/me/`,
    {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    }
  );

  const data = await readJsonResponse(response);

  if (response.status === 401) {
    return {
      authenticated: false,
      user: null,
    };
  }

  if (!response.ok || !data?.authenticated) {
    throw new Error(
      data?.message || "Unable to verify your session."
    );
  }

  return data;
}

// fetch()	Sends an HTTP request to Django.
// credentials: "include"	Includes browser cookies with cross-origin requests.
// getCsrfToken()	Obtains a fresh CSRF token before signup.
// X-CSRFToken	Sends the token in the expected HTTP header.
// JSON.stringify()	Converts JavaScript data into JSON for Django.
// error.status	Preserves the HTTP error status for frontend handling.
// @require_POST Only allows POST requests
// @csrf_protect Protects against cross-site request forgery
// @never_cache Prevents caching the logout response


export async function logoutUser() {
  const csrfToken = await getCsrfToken();
  const response = await fetch(
    `${getApiBaseUrl()}/api/auth/logout/`,
    {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: {
        "X-CSRFToken": csrfToken,
      },
    }
  );
  const data = await readJsonResponse(response);
  if (!response.ok) {
    const error = new Error(
      data?.message || "Unable to log out."
    );
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

// When the citizen clicks Logout:
// 1. getCsrfToken() obtains a fresh CSRF token.
// 2. fetch() sends a POST request to Django.
// 3. credentials: "include" sends the current session cookie.
// 4. X-CSRFToken allows Django to validate the request.
// 5. Django's auth_logout() terminates the session.
// 6. The frontend receives the success response.
