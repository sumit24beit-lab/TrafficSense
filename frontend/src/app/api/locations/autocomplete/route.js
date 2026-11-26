const GEOAPIFY_ENDPOINT =
  "https://api.geoapify.com/v1/geocode/autocomplete";
export async function GET(request) {
  const apiKey = process.env.GEOAPIFY_API_KEY;
  if (!apiKey) {
    return Response.json(
      { detail: "Location search is not configured." },
      { status: 500 }
    );
  }
  const { searchParams } = new URL(request.url);
  const text = (searchParams.get("text") || "").trim();
  if (text.length < 3) {
    return Response.json(
      { detail: "Enter at least 3 characters to search." },
      { status: 400 }
    );
  }
  if (text.length > 120) {
    return Response.json(
      { detail: "Search text cannot exceed 120 characters." },
      { status: 400 }
    );
  }
  const url = new URL(GEOAPIFY_ENDPOINT);
  url.searchParams.set("text", text);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "5");
  url.searchParams.set("lang", "en");
  url.searchParams.set("filter", "countrycode:in");
  url.searchParams.set("apiKey", apiKey);
  try {
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      console.error(
        "Geoapify autocomplete failed:",
        response.status
      );
      return Response.json(
        { detail: "The location provider could not complete your search." },
        { status: 502 }
      );
    }
    const data = await response.json();
    const results = (data.results || [])
      .filter((place) => (
        place.formatted &&
        Number.isFinite(Number(place.lat)) &&
        Number.isFinite(Number(place.lon))
      ))
      .map((place) => ({
        place_id: place.place_id || null,
        formatted: place.formatted,
        address_line1: place.address_line1 || place.name || "",
        address_line2: place.address_line2 || "",
        lat: Number(place.lat),
        lon: Number(place.lon),
        city: place.city || "",
        state: place.state || "",
        postcode: place.postcode || "",
        country: place.country || "",
        result_type: place.result_type || "",
      }));
    return Response.json(
      { results },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (error.name === "TimeoutError") {
      return Response.json(
        { detail: "Location search timed out. Please try again." },
        { status: 504 }
      );
    }
    console.error(
      "Location autocomplete error:",
      error.message
    );
    return Response.json(
      { detail: "Unable to retrieve location suggestions." },
      { status: 502 }
    );
  }
}
