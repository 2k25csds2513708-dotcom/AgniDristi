/**
 * EWKB (Extended Well-Known Binary) parser for Leaflet client-side maps.
 * Converts PostGIS EWKB hex strings into GeoJSON geometry objects.
 */

export interface GeoJsonPoint {
  type: "Point";
  coordinates: [number, number];
}

export interface GeoJsonLineString {
  type: "LineString";
  coordinates: [number, number][];
}

export interface GeoJsonPolygon {
  type: "Polygon";
  coordinates: [number, number][][];
}

export type GeoJsonGeometry = GeoJsonPoint | GeoJsonLineString | GeoJsonPolygon;

export function parseEwkb(hex: string): GeoJsonGeometry | null {
  if (!hex || typeof hex !== "string" || hex.length < 10) return null;

  let offset = 0;

  function readByte(): number {
    const val = parseInt(hex.substr(offset, 2), 16);
    offset += 2;
    return val;
  }

  function readInt32(littleEndian: boolean): number {
    const bytes = [readByte(), readByte(), readByte(), readByte()];
    if (littleEndian) {
      return bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24);
    } else {
      return (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3];
    }
  }

  function readDouble(littleEndian: boolean): number {
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    for (let i = 0; i < 8; i++) {
      view.setUint8(i, readByte());
    }
    return view.getFloat64(0, littleEndian);
  }

  // 1. Read byte order (01 = little endian, 00 = big endian)
  const isLittleEndian = readByte() === 1;

  // 2. Read type & flags
  const rawType = readInt32(isLittleEndian);
  const typeCode = rawType & 0xffff;
  const hasSrid = (rawType & 0x20000000) !== 0;

  // 3. Read SRID if present
  if (hasSrid) {
    readInt32(isLittleEndian); // Skip SRID
  }

  if (typeCode === 1) {
    // POINT
    const lng = readDouble(isLittleEndian);
    const lat = readDouble(isLittleEndian);
    return {
      type: "Point",
      coordinates: [lng, lat],
    };
  } else if (typeCode === 2) {
    // LINESTRING
    const numPoints = readInt32(isLittleEndian);
    const coordinates: [number, number][] = [];
    for (let i = 0; i < numPoints; i++) {
      const lng = readDouble(isLittleEndian);
      const lat = readDouble(isLittleEndian);
      coordinates.push([lng, lat]);
    }
    return {
      type: "LineString",
      coordinates,
    };
  } else if (typeCode === 3) {
    // POLYGON
    const numRings = readInt32(isLittleEndian);
    const coordinates: [number, number][][] = [];
    for (let r = 0; r < numRings; r++) {
      const numPoints = readInt32(isLittleEndian);
      const ring: [number, number][] = [];
      for (let i = 0; i < numPoints; i++) {
        const lng = readDouble(isLittleEndian);
        const lat = readDouble(isLittleEndian);
        ring.push([lng, lat]);
      }
      coordinates.push(ring);
    }
    return {
      type: "Polygon",
      coordinates,
    };
  }

  return null;
}
