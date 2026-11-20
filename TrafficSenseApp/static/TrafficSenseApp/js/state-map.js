
document.addEventListener("DOMContentLoaded", function () {

    const mapElement = document.getElementById("india-state-map");
    const resultElement = document.getElementById("state-selection-result");
    const coverageSummaryElement = document.getElementById(
        "dataset-coverage-summary"
    );

    // Read URLs configured in upload.html.
    const datasetsUrl = mapElement?.dataset.datasetsUrl;
    const availabilityUrl = mapElement?.dataset.availabilityUrl;
    const demoUrl = mapElement?.dataset.demoUrl;
    const uploadUrl = mapElement?.dataset.uploadUrl;

    if (!mapElement || !resultElement) {
        return;
    }

    if (!datasetsUrl || !availabilityUrl) {
        resultElement.textContent =
            "Dataset availability API is not configured.";
        return;
    }

    if (typeof L === "undefined") {
        resultElement.textContent =
            "Unable to load the Leaflet map library.";
        return;
    }

    // Initialize the India map.
    const map = L.map("india-state-map", {
        zoomControl: true,
        scrollWheelZoom: false,
        preferCanvas: true,
        minZoom: 3,
        maxZoom: 8
    });

    map.attributionControl.setPrefix(false);

    let statesLayer = null;
    let selectedLayer = null;

    // Tracks the latest state-selection request.
    let latestSelectionRequest = 0;

    // Stores states with geographically verified datasets.
    const availableStates = new Set();
    const availableLgdCodes = new Set();

    // Normalize identifiers for reliable comparison.
    function normalizeIdentifier(value) {
        return String(value ?? "")
            .trim()
            .toLowerCase();
    }

    // ----------------------------------------------
    // STATE APPEARANCE
    // ----------------------------------------------

    // Default appearance: no mapped dataset.
    const defaultStyle = {
        color: "#ffffff",
        weight: 1.2,
        fillColor: "#cbdbea",
        fillOpacity: 0.9
    };

    // State with at least one available dataset.
    const availableStyle = {
        color: "#ffffff",
        weight: 1.2,
        fillColor: "#2878b9",
        fillOpacity: 0.95
    };

    // Hover appearance.
    const hoverStyle = {
        color: "#17365d",
        weight: 2,
        fillColor: "#91b4d1",
        fillOpacity: 1
    };

    // Selected state appearance.
    const selectedStyle = {
        color: "#17365d",
        weight: 2,
        fillColor: "#e97832",
        fillOpacity: 1
    };

    // Format state names for display.
    function formatStateName(name) {
        return String(name || "Unknown State")
            .toLowerCase()
            .replace(/\b\w/g, character =>
                character.toUpperCase()
            );
    }

    // ----------------------------------------------
    // CHECK STATE DATASET AVAILABILITY
    // ----------------------------------------------

    function isStateAvailable(feature) {

        const properties = feature.properties || {};

        const rawName =
            properties.STNAME ||
            properties.STNAME_SH ||
            properties.Remarks;

        const stateName = normalizeIdentifier(rawName);

        const lgdCode = normalizeIdentifier(
            properties.State_LGD
        );

        return (
            availableStates.has(stateName) ||
            availableLgdCodes.has(lgdCode)
        );
    }

    // Apply the correct default style to each state.
    function getStateStyle(feature) {

        return isStateAvailable(feature)
            ? availableStyle
            : defaultStyle;
    }

    // ----------------------------------------------
    // LOAD ALL STATE AVAILABILITY INFORMATION
    // ----------------------------------------------

    async function loadAvailabilityData() {

        try {

            const response = await fetch(availabilityUrl);

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error ||
                    "Unable to retrieve state availability."
                );
            }

            if (
                !Array.isArray(data.available_states) ||
                !Array.isArray(data.available_lgd_codes)
            ) {
                throw new Error(
                    "Invalid state availability response."
                );
            }

            // Clear previous availability information.
            availableStates.clear();
            availableLgdCodes.clear();

            // Store available state names.
            data.available_states.forEach(function (state) {

                if (typeof state === "string" && state.trim()) {
                    availableStates.add(
                        normalizeIdentifier(state)
                    );
                }
            });

            // Store available LGD codes.
            data.available_lgd_codes.forEach(function (code) {

                if (
                    code !== null &&
                    code !== undefined &&
                    String(code).trim()
                ) {
                    availableLgdCodes.add(
                        normalizeIdentifier(code)
                    );
                }
            });

            console.log("State availability loaded:", {
                availableStates: [...availableStates],
                availableLgdCodes: [...availableLgdCodes]
            });

            return true;

        } catch (error) {

            console.error(
                "State availability error:",
                error
            );

            // Keep the map usable even if this API fails.
            return false;
        }
    }

    // ----------------------------------------------
    // FETCH SELECTED STATE DATASETS
    // ----------------------------------------------

    async function loadStateDatasets(stateName, lgdCode) {

        const requestId = ++latestSelectionRequest;

        const requestUrl = new URL(
            datasetsUrl,
            window.location.origin
        );

        requestUrl.searchParams.set("state", stateName);

        if (
            lgdCode !== undefined &&
            lgdCode !== null &&
            lgdCode !== ""
        ) {
            requestUrl.searchParams.set(
                "state_lgd_code",
                lgdCode
            );
        }

        resultElement.textContent =
            `Checking dataset availability for ${stateName}...`;

        try {

            const response = await fetch(requestUrl);

            const data = await response.json();

            // Ignore responses from older selections.
            if (requestId !== latestSelectionRequest) {
                return;
            }

            if (!response.ok) {
                throw new Error(
                    data.error || "Unable to retrieve datasets."
                );
            }

            const datasets = Array.isArray(data.datasets)
                ? data.datasets
                : [];

            // No geographically mapped datasets found.
            if (datasets.length === 0) {

                resultElement.replaceChildren();

                const message = document.createElement("p");

                message.textContent =
                    `${stateName} selected. No published traffic ` +
                    "datasets are currently geographically mapped to " +
                    "this state.";

                resultElement.appendChild(message);

                // Create action links.
                const actions = document.createElement("div");

                actions.className = "state-result-actions";

                // Historical demo link.
                if (demoUrl) {

                    const demoLink =
                        document.createElement("a");

                    demoLink.href = demoUrl;
                    demoLink.className = "btn btn-accent";
                    demoLink.textContent =
                        "Explore Historical Demo";

                    actions.appendChild(demoLink);
                }

                // CSV upload link.
                if (uploadUrl) {

                    const uploadLink =
                        document.createElement("a");

                    uploadLink.href = uploadUrl;
                    uploadLink.className = "btn btn-primary";
                    uploadLink.textContent =
                        "Upload Your Dataset";

                    actions.appendChild(uploadLink);
                }

                if (actions.children.length > 0) {
                    resultElement.appendChild(actions);
                }

                return;
            }

            // Display matching dataset information.
            resultElement.replaceChildren();

            const heading = document.createElement("p");

            heading.textContent =
                `${stateName} selected. Found ${datasets.length} dataset(s):`;

            resultElement.appendChild(heading);

            const datasetList = document.createElement("ul");

            datasets.forEach(function (dataset) {

                const listItem = document.createElement("li");

                const datasetName =
                    dataset.name || dataset.id || "Untitled dataset";

                const source =
                    dataset.source || "Source not specified";

                const dateRange =
                    dataset.date_range || {};

                const startDate =
                    dateRange.start || "Unknown";

                const endDate =
                    dateRange.end || "Unknown";

                listItem.textContent =
                    `${datasetName} | Source: ${source} | ` +
                    `Period: ${startDate} to ${endDate}`;

                datasetList.appendChild(listItem);
            });

            resultElement.appendChild(datasetList);

        } catch (error) {

            // Ignore errors from older selections.
            if (requestId !== latestSelectionRequest) {
                return;
            }

            console.error(
                "Dataset availability error:",
                error
            );

            resultElement.textContent =
                `Unable to retrieve dataset information for ${stateName}. ` +
                "Please try again.";
        }
    }

    // ----------------------------------------------
    // CONFIGURE EACH STATE OR UT FEATURE
    // ----------------------------------------------

    function configureState(feature, layer) {

        const properties = feature.properties || {};

        const rawName =
            properties.STNAME ||
            properties.STNAME_SH ||
            properties.Remarks;

        const stateName = formatStateName(rawName);
        const lgdCode = properties.State_LGD;

        layer.bindTooltip(stateName, {
            sticky: true
        });

        // Hover interaction.
        layer.on("mouseover", function () {

            if (selectedLayer !== layer) {
                layer.setStyle(hoverStyle);
            }
        });

        layer.on("mouseout", function () {

            if (selectedLayer === layer) {
                layer.setStyle(selectedStyle);
            } else {
                statesLayer.resetStyle(layer);
            }
        });

        // State selection.
        layer.on("click", function () {

            if (selectedLayer) {
                statesLayer.resetStyle(selectedLayer);
            }

            selectedLayer = layer;
            layer.setStyle(selectedStyle);

            // Focus selected state.
            map.fitBounds(layer.getBounds(), {
                padding: [15, 15],
                maxZoom: 5
            });

            // Retrieve dataset information from Django.
            loadStateDatasets(stateName, lgdCode);

            console.log("Selected state:", {
                name: stateName,
                lgdCode: lgdCode,
                datasetAvailable: isStateAvailable(feature)
            });
        });
    }

    // ----------------------------------------------
    // INITIALIZE MAP
    // ----------------------------------------------

    async function initializeMap() {

        // Load dataset availability before styling GeoJSON.
        const availabilityLoaded =
            await loadAvailabilityData();

        const geojsonUrl = mapElement.dataset.geojsonUrl;

        try {

            const response = await fetch(geojsonUrl);

            if (!response.ok) {
                throw new Error(
                    "GeoJSON request failed: " + response.status
                );
            }

            const geojson = await response.json();

            if (
                geojson.type !== "FeatureCollection" ||
                !Array.isArray(geojson.features) ||
                geojson.features.length !== 36
            ) {
                throw new Error(
                    "Unexpected GeoJSON structure or feature count."
                );
            }

            // Validate required properties.
            const firstFeature = geojson.features[0];

            if (
                !firstFeature.properties ||
                !(
                    "STNAME" in firstFeature.properties ||
                    "STNAME_SH" in firstFeature.properties ||
                    "Remarks" in firstFeature.properties
                ) ||
                !("State_LGD" in firstFeature.properties)
            ) {
                throw new Error(
                    "Required LGD state properties are missing."
                );
            }

            // Add all states and UTs to the map.
            statesLayer = L.geoJSON(geojson, {
                style: getStateStyle,
                onEachFeature: configureState
            }).addTo(map);

            // Calculate geographic dataset coverage.
            if (coverageSummaryElement) {

                if (availabilityLoaded) {

                    const totalAreas = geojson.features.length;

                    const availableAreas = geojson.features.filter(
                        feature => isStateAvailable(feature)
                    ).length;

                    coverageSummaryElement.textContent =
                        `${availableAreas} of ${totalAreas} states and ` +
                        "union territories have published, geographically " +
                        "mapped traffic datasets.";

                } else {

                    coverageSummaryElement.textContent =
                        "Dataset coverage information is currently unavailable.";
                }
            }

            // Display all Indian states and UTs.
            map.fitBounds(statesLayer.getBounds(), {
                padding: [12, 12]
            });

            if (availabilityLoaded) {

                resultElement.textContent =
                    "Select a state on the map to explore its geography " +
                    "and check TrafficSense dataset availability.";

            } else {

                resultElement.textContent =
                    "The India map is available, but the dataset " +
                    "availability summary could not be loaded. " +
                    "You can still select a state to check its datasets.";
            }

            console.log(
                "TrafficSense map loaded successfully.",
                geojson.features.length,
                "state/UT features."
            );

        } catch (error) {

            console.error("TrafficSense map error:", error);

            resultElement.textContent =
                "Unable to load the India map. Please verify the " +
                "GeoJSON file and static file configuration.";
        }
    }

    // Start map initialization.
    initializeMap();

});
