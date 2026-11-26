"use client";

import { useCallback, useEffect } from "react";
import L from "leaflet";

import {
    CircleMarker,
    MapContainer,
    Marker,
    Popup,
    TileLayer,
    useMap,
    useMapEvents,
} from "react-leaflet";

import MarkerClusterGroup from "react-leaflet-cluster";

const MARKER_CLASSES = {
    low: "traffic-map-dot--low",
    medium: "traffic-map-dot--medium",
    high: "traffic-map-dot--high",
    severe: "traffic-map-dot--severe",
};

function createReportIcon(severity) {
    const markerClass = MARKER_CLASSES[severity] || MARKER_CLASSES.medium;
    return L.divIcon({
        className: "traffic-marker-icon",
        html: `<span class="traffic-map-dot ${markerClass}"></span>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
    });
}

function MapBoundsReporter({ onBoundsChange }) {
    const map = useMap();
    const reportBounds = useCallback(() => {
        if (typeof onBoundsChange !== "function") return;
        const bounds = map.getBounds();
        onBoundsChange({
            north: Number(bounds.getNorth().toFixed(5)),
            south: Number(bounds.getSouth().toFixed(5)),
            east: Number(bounds.getEast().toFixed(5)),
            west: Number(bounds.getWest().toFixed(5)),
        });
    }, [map, onBoundsChange]);
    useMapEvents({
        moveend: reportBounds,
    });
    useEffect(() => {
        reportBounds();
    }, [reportBounds]);
    return null;
}

function formatReportedTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return "Time unavailable";
    }
    return new Intl.DateTimeFormat("en-In", {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(date);
}

export default function ReportsMap({
    reports = [],
    onBoundsChange,
    center = [20.5937, 78.9629],
    zoom = 5,
    centerMarker = null,
}) {
    const validReports = reports.filter((report) => {
        return (
            Number.isFinite(Number(report.latitude)) &&
            Number.isFinite(Number(report.longitude))
        );
    });

    return (
        <div className="h-[460px] w-full overflow-hidden rounded-2xl">
            <MapContainer
                center={center}
                zoom={zoom}
                minZoom={4}
                maxZoom={19}
                scrollWheelZoom
                className="h-full w-full"
            >
                <TileLayer
                    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                />

                <MapBoundsReporter
                    onBoundsChange={onBoundsChange}
                />

                {/* Selected saved-place marker */}
                {centerMarker && (
                    <CircleMarker
                        center={[
                            Number(centerMarker.latitude),
                            Number(centerMarker.longitude),
                        ]}
                        radius={10}
                        pathOptions={{
                            color: "#17283d",
                            fillColor: "#f26b38",
                            fillOpacity: 1,
                            weight: 3,
                        }}
                    >
                        <Popup>
                            <strong>
                                {centerMarker.name}
                            </strong>
                            <p>Selected saved place</p>
                        </Popup>
                    </CircleMarker>
                )}

                {/* Nearby traffic report markers */}
                <MarkerClusterGroup chunkedLoading>
                    {validReports.map((report) => (
                        <Marker
                            key={report.id}
                            position={[
                                Number(report.latitude),
                                Number(report.longitude),
                            ]}
                            icon={createReportIcon(report.severity)}
                        >
                            <Popup>
                                <div className="min-w-[170px] space-y-1">
                                    <strong className="block">
                                        {report.location_name}
                                    </strong>

                                    <p>{report.report_type_label}</p>

                                    <p>
                                        Severity: {report.severity_label}
                                    </p>

                                    {Number.isFinite(
                                        Number(report.distance_km)
                                    ) && (
                                        <p>
                                            Distance: {Number(report.distance_km).toFixed(2)} km
                                        </p>
                                    )}

                                    <p className="text-xs text-gray-500">
                                        {formatReportedTime(report.reported_at)}
                                    </p>
                                </div>
                            </Popup>
                        </Marker>
                    ))}
                </MarkerClusterGroup>
            </MapContainer>
        </div>
    );
}