/**
 * Safe GeoJSON coordinate extractor — handles BOTH PostGIS EWKB hex strings
 * and pre-parsed GeoJSON objects transparently.
 *
 * Use this everywhere a geographic `location` column is consumed on the client.
 */
import { parseEwkb, type GeoJsonGeometry } from "./ewkb";

/**
 * Given a PostGIS location value (EWKB hex string OR already-parsed GeoJSON),
 * returns a GeoJSON geometry object, or null if unparseable.
 */
export function safeParseLocation(location: any): GeoJsonGeometry | null {
  if (!location) return null;

  // Case 1: Already a GeoJSON object
  if (typeof location === "object" && location.type && location.coordinates) {
    return location as GeoJsonGeometry;
  }

  // Case 2: JSON string containing GeoJSON
  if (typeof location === "string") {
    // Try JSON.parse first for standard GeoJSON strings
    if (location.startsWith("{")) {
      try {
        const parsed = JSON.parse(location);
        if (parsed.type && parsed.coordinates) return parsed;
      } catch {
        // Not JSON — fall through to EWKB
      }
    }

    // Try EWKB hex string (PostGIS default format via supabase-js)
    return parseEwkb(location);
  }

  return null;
}

/**
 * Extract [lat, lng] center from any location value.
 * Returns the provided default if parsing fails.
 */
export function extractCenter(
  location: any,
  defaultCenter: [number, number] = [26.8467, 80.9462]
): [number, number] {
  const geo = safeParseLocation(location);
  if (geo && geo.type === "Point" && geo.coordinates) {
    const [lng, lat] = geo.coordinates;
    return [lat, lng];
  }
  return defaultCenter;
}
