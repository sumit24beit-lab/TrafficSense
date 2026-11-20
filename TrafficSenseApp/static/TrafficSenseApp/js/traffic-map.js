
document.addEventListener("DOMContentLoaded", function () {
    const mapElement = document.getElementById("traffic-observation-map");
    const dataElement = document.getElementById("traffic-map-data");

    if (!mapElement || !dataElement || typeof L === "undefined") {
        return;
    }

    let observations;

    try {
        observations = JSON.parse(dataElement.textContent);
    } catch (error) {
        console.error("Unable to read geographic traffic data:", error);
        return;
    }

    if (!Array.isArray(observations) || observations.length === 0) {
        return;
    }

    const map = L.map("traffic-observation-map");

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
    }).addTo(map);

    // Group observations belonging to the same location.
    const locationGroups = new Map();

    observations.forEach(function (point) {
        const latitude = Number(point.latitude);
        const longitude = Number(point.longitude);

        if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < -90 ||
            latitude > 90 ||
            longitude < -180 ||
            longitude > 180
        ) {
            return;
        }

        const location = String(point.location || "Unknown location").trim();

        const key = [
            latitude.toFixed(6),
            longitude.toFixed(6),
            location.toLowerCase(),
        ].join("|");

        if (!locationGroups.has(key)) {
            locationGroups.set(key, {
                latitude,
                longitude,
                location,
                records: [],
            });
        }

        locationGroups.get(key).records.push(point);
    });

    const markers = [];

    // Create one marker for each unique location.
    locationGroups.forEach(function (group) {
        const volumes = group.records
            .map(point => Number(point.vehicle_count))
            .filter(Number.isFinite);

        const totalVehicles = volumes.reduce(
            (sum, value) => sum + value,
            0
        );

        const averageVehicles = volumes.length
            ? Math.round(totalVehicles / volumes.length)
            : "N/A";

        const maximumVehicles = volumes.length
            ? Math.max(...volumes)
            : "N/A";

        const congestionLevels = [
            ...new Set(
                group.records
                    .map(point => String(point.congestion_level || "").trim())
                    .filter(Boolean)
            ),
        ];

        const severityColors = {
            low: {
                rank: 1,
                color: "#16a34a",
            },
            medium: {
                rank: 2,
                color: "#eab308",
            },
            high: {
                rank: 3,
                color: "#f97316",
            },
            severe: {
                rank: 4,
                color: "#dc2626",
            },
        };

        const highestSeverity = congestionLevels
            .map(level => severityColors[level.toLowerCase()])
            .filter(Boolean)
            .sort((a, b) => b.rank - a.rank)[0];

        const markerColor = highestSeverity
            ? highestSeverity.color
            : "#64748b";

        const marker = L.circleMarker(
            [group.latitude, group.longitude],
            {
                radius: 9,
                color: markerColor,
                weight: 2,
                fillColor: markerColor,
                fillOpacity: 0.85,
            }
        ).addTo(map);


        const observationTimes = group.records
            .map(point => {
                if (!point.date || !point.time) {
                    return "";
                }

                return `${point.date} ${point.time}`;
            })
            .filter(Boolean)
            .sort();

        const observationPeriod = observationTimes.length
            ? observationTimes[0] === observationTimes[observationTimes.length - 1]
                ? observationTimes[0]
                : `${observationTimes[0]} – ${observationTimes[observationTimes.length - 1]}`
            : "Not available";

        const popupContent = `
            <strong>${escapeHTML(group.location)}</strong><br>
            Observations: ${group.records.length}<br>
            Observation period: ${escapeHTML(observationPeriod)}<br>
            Average vehicles: ${averageVehicles}<br>
            Maximum vehicles: ${maximumVehicles}<br>
            Congestion: ${escapeHTML(
                congestionLevels.join(", ") || "Not specified"
            )}
        `;

        marker.bindPopup(popupContent);

        markers.push(marker);
    });

    if (markers.length > 0) {
        const markerGroup = L.featureGroup(markers);

        map.fitBounds(markerGroup.getBounds(), {
            padding: [30, 30],
            maxZoom: 13,
        });
    } else {
        map.remove();
    }
});

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
        };

        return entities[character];
    });
}
