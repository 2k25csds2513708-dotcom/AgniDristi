import * as turf from "@turf/turf";
import type { HazardZoneResult } from "./types";

export function circleZone(center: { lat: number; lng: number }, distanceM: number): GeoJSON.Polygon {
  return turf.circle([center.lng, center.lat], distanceM / 1000, { steps: 64, units: "kilometers" }).geometry as GeoJSON.Polygon;
}

export function directionalZone(
  center: { lat: number; lng: number },
  maxDistanceM: number,
  windDirectionFromDeg: number,
  crosswindHalfWidthFn: (xM: number) => number,
  steps = 12
): GeoJSON.Polygon {
  const bearing = (windDirectionFromDeg + 180) % 360;
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 1; i <= steps; i++) {
    const x = (maxDistanceM * i) / steps;
    const halfWidth = crosswindHalfWidthFn(x);
    const downwindPt = turf.destination([center.lng, center.lat], x / 1000, bearing, { units: "kilometers" });
    const leftPt = turf.destination(downwindPt, halfWidth / 1000, (bearing - 90 + 360) % 360, { units: "kilometers" });
    const rightPt = turf.destination(downwindPt, halfWidth / 1000, (bearing + 90) % 360, { units: "kilometers" });
    left.push(leftPt.geometry.coordinates as [number, number]);
    right.push(rightPt.geometry.coordinates as [number, number]);
  }
  const ring = [[center.lng, center.lat], ...left, ...right.reverse(), [center.lng, center.lat]];
  return turf.polygon([ring]).geometry as GeoJSON.Polygon;
}

export function attachGeometry(zone: HazardZoneResult, center: { lat: number; lng: number }, windDirectionDeg?: number): HazardZoneResult {
  if (zone.zoneType === "dispersion" && windDirectionDeg !== undefined) {
    return { ...zone, polygon: directionalZone(center, zone.distanceM, windDirectionDeg, (x) => 0.15 * x) };
  }
  return { ...zone, polygon: circleZone(center, zone.distanceM) };
}
