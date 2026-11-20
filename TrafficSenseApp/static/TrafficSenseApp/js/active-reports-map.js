
document.addEventListener("DOMContentLoaded", function () {

    const mapElement = document.getElementById("active-reports-map");
    const dataElement = document.getElementById("active-traffic-map-data");

    if (
        !mapElement ||
        !dataElement ||
        typeof L === "undefined" ||
        typeof L.markerClusterGroup !== "function"
    ) {
        console.error("Leaflet or MarkerCluster is unavailable.");
        return;
    }

    let reports;

    try {
        reports = JSON.parse(dataElement.textContent);
    } catch (error) {
        console.error("Unable to read active traffic reports:", error);
        return;
    }

    if (!Array.isArray(reports) || reports.length === 0) {
        return;
    }

    const map = L.map("active-reports-map");

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
    }).addTo(map);

    // Create a marker cluster group.
    const markerClusterGroup = L.markerClusterGroup({
        maxClusterRadius: 55,
        showCoverageOnHover: false,
        zoomToBoundsOnClick: true,
        spiderfyOnMaxZoom: true,
    });

    const severityColors = {
        low: "#16a34a",
        medium: "#eab308",
        high: "#f97316",
        severe: "#dc2626",
    };

    const markers = [];

    reports.forEach(function (report) {

        const latitude = Number(report.latitude);
        const longitude = Number(report.longitude);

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

        const severity = String(report.severity || "")
            .toLowerCase();

        const markerColor = severityColors[severity] || "#64748b";

        // Create a severity-coloured circular marker.
        const markerIcon = L.divIcon({
            className: "active-report-marker-icon",

            html: `
                <span style="
                    display: block;
                    width: 20px;
                    height: 20px;
                    box-sizing: border-box;
                    border: 3px solid #ffffff;
                    border-radius: 50%;
                    background-color: ${markerColor};
                    box-shadow: 0 2px 7px rgba(15, 23, 42, 0.35);
                "></span>
            `,

            iconSize: [20, 20],
            iconAnchor: [10, 10],
        });

        const marker = L.marker(
            [latitude, longitude],
            { icon: markerIcon }
        );

        const popupContent = `
            <div class="active-report-popup">

                <strong>${escapeHTML(report.location)}</strong>

                <hr>

                <div>
                    <strong>Situation:</strong>
                    ${escapeHTML(report.report_type)}
                </div>

                <div>
                    <strong>Severity:</strong>
                    ${escapeHTML(report.severity)}
                </div>

                <div>
                    <strong>Description:</strong>
                    ${escapeHTML(report.description || "Not provided")}
                </div>

                <div>
                    <strong>Reported:</strong>
                    ${escapeHTML(report.reported_at)}
                </div>

            </div>
        `;

        marker.bindPopup(popupContent);

        // Add marker to the cluster instead of directly to the map.
        markerClusterGroup.addLayer(marker);

        markers.push(marker);
    });

    if (markers.length > 0) {

        map.addLayer(markerClusterGroup);

        if (markers.length === 1) {

            map.setView(markers[0].getLatLng(), 13);

        } else {

            map.fitBounds(markerClusterGroup.getBounds(), {
                padding: [35, 35],
                maxZoom: 13,
            });

        }

        map.invalidateSize();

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
