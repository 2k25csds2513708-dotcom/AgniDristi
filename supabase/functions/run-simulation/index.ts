import { createClient } from "npm:@supabase/supabase-js@2";
import { runSimulation } from "../_shared/calc-engine/index.ts";
import { corsHeaders, json } from "../_shared/cors.ts";
import { isCompatible } from "../_shared/compatibility.ts";
import { lookupMaterial } from "../_shared/calc-engine/materials.ts";

function geoJsonToWkt(geom: any): string {
  if (!geom || !geom.coordinates) return "";
  const rings = geom.coordinates.map((ring: any) => `(${ring.map(([lng, lat]: any) => `${lng} ${lat}`).join(",")})`).join(",");
  return `SRID=4326;POLYGON(${rings})`;
}

// Haversine formula to compute distance in meters
function haversineDistance(coords1: [number, number], coords2: [number, number]): number {
  const [lon1, lat1] = coords1;
  const [lon2, lat2] = coords2;
  const R = 6371000; // Radius of Earth in meters
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Self-contained EWKB hex parser for Deno
function parseEwkb(hex: string): any {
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

  const isLittleEndian = readByte() === 1;
  const rawType = readInt32(isLittleEndian);
  const typeCode = rawType & 0xffff;
  const hasSrid = (rawType & 0x20000000) !== 0;

  if (hasSrid) {
    readInt32(isLittleEndian);
  }

  if (typeCode === 1) {
    const lng = readDouble(isLittleEndian);
    const lat = readDouble(isLittleEndian);
    return { type: "Point", coordinates: [lng, lat] };
  } else if (typeCode === 2) {
    const numPoints = readInt32(isLittleEndian);
    const coordinates: [number, number][] = [];
    for (let i = 0; i < numPoints; i++) {
      const lng = readDouble(isLittleEndian);
      const lat = readDouble(isLittleEndian);
      coordinates.push([lng, lat]);
    }
    return { type: "LineString", coordinates };
  } else if (typeCode === 3) {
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
    return { type: "Polygon", coordinates };
  }
  return null;
}

// Safe location parser supporting GeoJSON objects, JSON strings, and EWKB hex
function safeParseLocation(location: any): any {
  if (!location) return null;
  if (typeof location === "object" && location.type && location.coordinates) {
    return location;
  }
  if (typeof location === "string") {
    if (location.startsWith("{")) {
      try {
        const parsed = JSON.parse(location);
        if (parsed.type && parsed.coordinates) return parsed;
      } catch {
        // Fall through to EWKB
      }
    }
    return parseEwkb(location);
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return json({ error: "Invalid session" }, 401);

    const { scenarioId } = await req.json();
    if (!scenarioId) return json({ error: "scenarioId is required" }, 400);

    const { data: scenario, error: scenarioErr } = await supabase
      .from("scenarios").select("*, assets(*), weather_snapshots(*)").eq("id", scenarioId).single();
    if (scenarioErr || !scenario) return json({ error: "Scenario not found" }, 404);

    const asset = Array.isArray(scenario.assets) ? scenario.assets[0] : scenario.assets;
    if (!asset) return json({ error: "Source asset not found for scenario" }, 404);

    const weather = Array.isArray(scenario.weather_snapshots) ? scenario.weather_snapshots[0] : scenario.weather_snapshots;

    if (!isCompatible(scenario.scenario_type, asset.asset_type)) {
      return json({ error: `${scenario.scenario_type} is not modeled for asset type ${asset.asset_type}` }, 422);
    }

    // Retrieve asset location directly and parse it safely
    const parsedAssetGeo = safeParseLocation(asset.location);
    if (!parsedAssetGeo || parsedAssetGeo.type !== "Point" || !parsedAssetGeo.coordinates) {
      return json({ error: "Source asset location could not be parsed" }, 400);
    }
    const [lng, lat] = parsedAssetGeo.coordinates;

    const input = {
      scenarioType: scenario.scenario_type,
      assetType: asset.asset_type,
      material: lookupMaterial(scenario.material),
      inventoryKg: Number(scenario.inventory_kg),
      vesselPressureKpa: scenario.vessel_pressure_kpa ? Number(scenario.vessel_pressure_kpa) : undefined,
      vesselTemperatureC: scenario.vessel_temperature_c ? Number(scenario.vessel_temperature_c) : undefined,
      releaseDiameterMm: scenario.release_diameter_mm ? Number(scenario.release_diameter_mm) : undefined,
      weather: {
        windSpeedMs: Number(weather?.wind_speed_ms ?? 3.5),
        windDirectionDeg: Number(weather?.wind_direction_deg ?? 90),
        temperatureC: Number(weather?.temperature_c ?? 25),
        stability: weather?.atmospheric_stability ?? "D",
        pressureKpa: Number(weather?.pressure_kpa ?? 101.325),
      },
      sourceLocation: { lat, lng },
    };

    const output = runSimulation(input);

    const { data: simResult, error: simErr } = await supabase.from("simulation_results").insert({
      scenario_id: scenarioId,
      thermal_summary: output.thermal,
      blast_summary: output.blast,
      dispersion_summary: output.dispersion,
      overall_risk: output.overallRisk,
      disclaimer: output.disclaimer,
    }).select().single();
    if (simErr) return json({ error: simErr.message }, 500);

    const allZones = [...(output.thermal ?? []), ...(output.blast ?? []), ...(output.dispersion ?? [])];
    const { data: insertedZones, error: zoneErr } = await supabase.from("hazard_zones").insert(
      allZones.map((z) => ({
        simulation_result_id: simResult.id,
        zone_type: z.zoneType,
        severity: z.severity,
        threshold_value: z.thresholdValue,
        threshold_unit: z.thresholdUnit,
        distance_m: z.distanceM,
        area_m2: z.areaM2,
        geom: geoJsonToWkt(z.polygon),
        label: z.label,
      }))
    ).select();
    if (zoneErr) return json({ error: zoneErr.message }, 500);

    // Manual hazard exposure calculations
    const [
      { data: allAssets },
      { data: allCells }
    ] = await Promise.all([
      supabase.from("assets").select("*").eq("facility_id", scenario.facility_id),
      supabase.from("population_cells").select("*").eq("facility_id", scenario.facility_id),
    ]);

    const affectedAssetsToInsert = [];
    const maxRadius = Math.max(...allZones.map(z => z.distanceM), 0);

    for (const ast of (allAssets || [])) {
      if (ast.id === scenario.asset_id) continue;
      const parsedAstGeo = safeParseLocation(ast.location);
      if (parsedAstGeo && parsedAstGeo.type === "Point" && parsedAstGeo.coordinates) {
        const distM = haversineDistance([lng, lat], parsedAstGeo.coordinates as [number, number]);
        const sortedZones = [...(insertedZones || [])].sort((a, b) => Number(a.distance_m) - Number(b.distance_m));
        const matchingZone = sortedZones.find(z => distM <= Number(z.distance_m));
        if (matchingZone) {
          affectedAssetsToInsert.push({
            simulation_result_id: simResult.id,
            asset_id: ast.id,
            hazard_zone_id: matchingZone.id,
            exposure_category: matchingZone.severity,
            distance_from_source_m: distM,
            is_domino_candidate: matchingZone.severity === "extreme" || matchingZone.severity === "high",
            note: "Potentially exposed to modeled consequence.",
          });
        }
      }
    }

    if (affectedAssetsToInsert.length > 0) {
      await supabase.from("affected_assets").insert(affectedAssetsToInsert);
    }

    let totalPopulationExposed = 0;
    for (const cell of (allCells || [])) {
      const parsedCellGeo = safeParseLocation(cell.cell_geom);
      if (parsedCellGeo) {
        let cellCoords: [number, number] | null = null;
        if (parsedCellGeo.type === "Point" && parsedCellGeo.coordinates) {
          cellCoords = parsedCellGeo.coordinates as [number, number];
        } else if (parsedCellGeo.type === "Polygon" && parsedCellGeo.coordinates?.[0]) {
          const ring = parsedCellGeo.coordinates[0];
          let sumLng = 0, sumLat = 0;
          for (const [cLng, cLat] of ring) {
            sumLng += cLng;
            sumLat += cLat;
          }
          cellCoords = [sumLng / ring.length, sumLat / ring.length];
        }
        if (cellCoords) {
          const distM = haversineDistance([lng, lat], cellCoords);
          if (distM <= maxRadius) {
            totalPopulationExposed += Number(cell.estimated_population || 0);
          }
        }
      }
    }

    await supabase.from("simulation_results")
      .update({ estimated_population_exposed: totalPopulationExposed })
      .eq("id", simResult.id);

    await supabase.from("scenarios").update({ status: "completed" }).eq("id", scenarioId);
    
    try {
      await supabase.from("activity_events").insert({
        facility_id: scenario.facility_id,
        event_type: "simulation_completed",
        message: `${user.email ?? "Operator"} completed a ${scenario.scenario_type} simulation on ${asset.name}.`,
        actor_id: user.id,
        related_scenario_id: scenarioId,
      });
    } catch (actErr) {
      console.warn("Activity event insert warning:", actErr);
    }

    return json({
      simulationResultId: simResult.id,
      thermal: output.thermal,
      blast: output.blast,
      dispersion: output.dispersion,
      overallRisk: output.overallRisk,
      affectedAssets: affectedAssetsToInsert,
      estimatedPopulationExposed: totalPopulationExposed,
    });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "Internal error" }, 500);
  }
});
