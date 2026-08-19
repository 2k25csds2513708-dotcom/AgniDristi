import React, { useMemo, useEffect } from "react";
import { MapContainer, TileLayer, GeoJSON, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { safeParseLocation } from "../../lib/geoparse";

interface BaseMapProps {
  center: [number, number];
  zoom?: number;
  hazardZones?: any[];
  assetMarkers?: any[];
  criticalInfrastructure?: any[];
  evacuationPoints?: any[];
  accessRoutes?: any[];
  assetConnections?: any[];
  children?: React.ReactNode;
}

function MapRecenter({ center, zoom }: { center: [number, number]; zoom?: number }) {
  const map = useMap();
  useEffect(() => {
    if (center && center[0] && center[1]) {
      map.setView(center, zoom ?? map.getZoom(), { animate: true });
    }
  }, [center, zoom, map]);
  return null;
}

// Custom DivIcons to avoid Vite Leaflet image loading issue
const getAssetIcon = (status: string) => {
  const color =
    status === "warning" ? "#D98A1F" :
    status === "critical" ? "#E5484D" :
    status === "offline" ? "#94a3b8" : "#22c55e";
  return L.divIcon({
    html: `<div class="relative w-4 h-4 flex items-center justify-center">
             <div class="absolute inset-0 w-full h-full bg-[${color}] rounded-full opacity-35 ${status === 'critical' ? 'animate-ping' : ''}"></div>
             <div class="w-2.5 h-2.5 rounded-full border border-white" style="background-color: ${color}; box-shadow: 0 0 8px ${color}"></div>
           </div>`,
    className: "custom-asset-icon",
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
};

const getInfraIcon = (type: string) => {
  const color = "#bec6e0";
  let symbol = "home";
  if (type === "fire_station") symbol = "local_fire_department";
  else if (type === "hospital") symbol = "local_hospital";
  else if (type === "police_station") symbol = "policy";
  else if (type === "school") symbol = "school";

  return L.divIcon({
    html: `<div class="bg-panel border border-border w-6 h-6 flex items-center justify-center rounded text-text-primary shadow-md">
             <span class="material-symbols-outlined text-[14px]" style="color: ${color}">${symbol}</span>
           </div>`,
    className: "custom-infra-icon",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
};

const getEvacIcon = () => {
  return L.divIcon({
    html: `<div class="bg-[#0f172a] border border-accent w-6 h-6 flex items-center justify-center rounded-full text-accent shadow-md">
             <span class="material-symbols-outlined text-[14px]">logout</span>
           </div>`,
    className: "custom-evac-icon",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
};

const SEVERITY_STYLE: Record<string, { color: string; fillColor: string; weight: number }> = {
  extreme: { color: "#E5484D", fillColor: "url(#hatch-extreme)", weight: 2.5 },
  high: { color: "#D98A1F", fillColor: "url(#hatch-high)", weight: 1.8 },
  moderate: { color: "#E8C547", fillColor: "url(#hatch-moderate)", weight: 1.2 },
  low: { color: "#4FA3D1", fillColor: "url(#hatch-low)", weight: 0.8 },
};

export function BaseMap({
  center,
  zoom = 15,
  hazardZones = [],
  assetMarkers = [],
  criticalInfrastructure = [],
  evacuationPoints = [],
  accessRoutes = [],
  assetConnections = [],
  children,
}: BaseMapProps) {
  // Use Stadia Alidade Smooth Dark tiles (or fallback openstreetmap)
  const tileUrl = import.meta.env.VITE_MAP_TILE_URL || "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";

  const zoneCollection = useMemo(() => {
    return {
      type: "FeatureCollection" as const,
      features: hazardZones.map((z) => ({
        type: "Feature" as const,
        properties: { id: z.id, severity: z.severity, label: z.label },
        geometry: safeParseLocation(z.geojson) || z.geojson,
      })),
    };
  }, [hazardZones]);

  return (
    <MapContainer center={center} zoom={zoom} className="h-full w-full bg-base" zoomControl={false}>
      <MapRecenter center={center} zoom={zoom} />
      <TileLayer
        url={tileUrl}
        attribution={import.meta.env.VITE_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://carto.com/">CARTO</a>'}
      />

      {/* Asset Connections / Pipelines */}
      {assetConnections.map((conn) => {
        // Resolve coordinates of A and B
        const assetA = assetMarkers.find((a) => a.id === conn.asset_id_a);
        const assetB = assetMarkers.find((a) => a.id === conn.asset_id_b);
        if (!assetA || !assetB) return null;
        
        const geoA = safeParseLocation(assetA.geojson);
        const geoB = safeParseLocation(assetB.geojson);
        const posA = geoA && geoA.type === "Point" ? [geoA.coordinates[1], geoA.coordinates[0]] as [number, number] : [assetA.lat, assetA.lng] as [number, number];
        const posB = geoB && geoB.type === "Point" ? [geoB.coordinates[1], geoB.coordinates[0]] as [number, number] : [assetB.lat, assetB.lng] as [number, number];
        return (
          <Polyline
            key={conn.id}
            positions={[posA, posB]}
            color="#45464d"
            weight={2}
            dashArray="4, 4"
            opacity={0.6}
          />
        );
      })}

      {/* Access Routes */}
      {accessRoutes.map((route) => {
        const geojson = safeParseLocation(route.geojson);
        if (!geojson || geojson.type !== "LineString") return null;
        
        const positions: [number, number][] = geojson.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
        return (
          <Polyline
            key={route.id}
            positions={positions}
            color={route.route_type === "primary_access" ? "#06b6d4" : "#94a3b8"}
            weight={route.route_type === "primary_access" ? 3 : 1.5}
            opacity={0.5}
          />
        );
      })}

      {/* Hazard Zones with diagonal hatch pattern support */}
      {hazardZones.length > 0 && (
        <GeoJSON
          key={JSON.stringify(hazardZones.map((z) => z.id))}
          data={zoneCollection}
          style={(feature) => {
            const sev = feature?.properties?.severity || "low";
            const s = SEVERITY_STYLE[sev] || SEVERITY_STYLE.low;
            return {
              color: s.color,
              fillColor: s.fillColor,
              fillOpacity: 0.5,
              weight: s.weight,
            } as any;
          }}
        />
      )}

      {/* Critical Infrastructure Markers */}
      {criticalInfrastructure.map((infra) => {
        const geojson = safeParseLocation(infra.geojson);
        if (!geojson || geojson.type !== "Point") return null;
        const [lng, lat] = geojson.coordinates;
        return (
          <Marker key={infra.id} position={[lat, lng]} icon={getInfraIcon(infra.infrastructure_type)}>
            <Popup className="dark-popup">
              <div className="text-xs p-1 font-body">
                <span className="font-semibold text-text-primary block">{infra.name}</span>
                <span className="text-text-secondary uppercase text-[10px] tracking-wider block font-mono">{infra.infrastructure_type.replace(/_/g, " ")}</span>
              </div>
            </Popup>
          </Marker>
        );
      })}

      {/* Evacuation Point Markers */}
      {evacuationPoints.map((evac) => {
        const geojson = safeParseLocation(evac.geojson);
        if (!geojson || geojson.type !== "Point") return null;
        const [lng, lat] = geojson.coordinates;
        return (
          <Marker key={evac.id} position={[lat, lng]} icon={getEvacIcon()}>
            <Popup className="dark-popup">
              <div className="text-xs p-1 font-body">
                <span className="font-semibold text-text-primary block">{evac.name}</span>
                <span className="text-text-secondary text-[10px] block font-mono">CAPACITY: {evac.capacity_people || "N/A"}</span>
              </div>
            </Popup>
          </Marker>
        );
      })}

      {/* Asset Markers */}
      {assetMarkers.map((asset) => {
        const geojson = safeParseLocation(asset.geojson);
        if (!geojson || geojson.type !== "Point") return null;
        const [lng, lat] = geojson.coordinates;
        return (
          <Marker key={asset.id} position={[lat, lng]} icon={getAssetIcon(asset.status)}>
            <Popup className="dark-popup">
              <div className="text-xs p-1 font-body">
                <span className="font-semibold text-text-primary block">{asset.name}</span>
                <span className="text-text-secondary uppercase text-[10px] tracking-wider block font-mono">{asset.asset_type.replace(/_/g, " ")}</span>
                <span className="text-text-secondary block mt-1">Status: <span className="font-semibold uppercase">{asset.status}</span></span>
              </div>
            </Popup>
          </Marker>
        );
      })}

      {children}
    </MapContainer>
  );
}
