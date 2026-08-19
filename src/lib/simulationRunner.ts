/**
 * Client-Side Simulation Runner & AI Overwatch
 * Replaces Supabase Edge Functions with local calc-engine execution.
 * This ensures all simulation, analysis, reporting, and comparison features
 * run seamlessly in real-time on the client without requiring backend edge deployments.
 */
import { supabase } from "./supabase";
import { runSimulation } from "../../packages/calc-engine/index";
import { lookupMaterial } from "../../packages/calc-engine/materials";
import { safeParseLocation } from "./geoparse";

/** Haversine distance in meters between two [lng, lat] coordinates */
function haversineDistance(coords1: [number, number], coords2: [number, number]): number {
  const [lon1, lat1] = coords1;
  const [lon2, lat2] = coords2;
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/** Convert GeoJSON polygon to WKT for PostGIS insertion */
function geoJsonToWkt(geom: any): string {
  if (!geom || !geom.coordinates) return "";
  const rings = geom.coordinates
    .map(
      (ring: any) =>
        `(${ring.map(([lng, lat]: any) => `${lng} ${lat}`).join(",")})`
    )
    .join(",");
  return `SRID=4326;POLYGON(${rings})`;
}

/**
 * Runs a complete simulation client-side and stores results in Supabase.
 * Mirrors the logic from supabase/functions/run-simulation/index.ts
 */
export async function runSimulationClientSide(scenarioId: string): Promise<{
  simulationResultId: string;
  overallRisk: string;
}> {
  // 1. Fetch scenario with related data
  const { data: scenario, error: scenarioErr } = await supabase
    .from("scenarios")
    .select("*, assets(*), weather_snapshots(*)")
    .eq("id", scenarioId)
    .single();
  if (scenarioErr || !scenario) throw new Error("Scenario not found");

  // Handle assets being object or array or needing separate query
  let asset = Array.isArray(scenario.assets) ? scenario.assets[0] : scenario.assets;
  if (!asset && scenario.asset_id) {
    const { data: fetchedAsset } = await supabase
      .from("assets")
      .select("*")
      .eq("id", scenario.asset_id)
      .single();
    asset = fetchedAsset;
  }
  if (!asset) throw new Error("Source asset could not be found for scenario.");

  // 2. Parse asset location using robust safeParseLocation
  const parsedAssetGeo = safeParseLocation(asset.location);
  if (!parsedAssetGeo || parsedAssetGeo.type !== "Point" || !parsedAssetGeo.coordinates) {
    throw new Error("Source asset location coordinates could not be parsed.");
  }
  const [lng, lat] = parsedAssetGeo.coordinates;

  // Handle weather_snapshots being object or array or fallback
  let weather = Array.isArray(scenario.weather_snapshots)
    ? scenario.weather_snapshots[0]
    : scenario.weather_snapshots;
  if (!weather && scenario.weather_snapshot_id) {
    const { data: fetchedWeather } = await supabase
      .from("weather_snapshots")
      .select("*")
      .eq("id", scenario.weather_snapshot_id)
      .single();
    weather = fetchedWeather;
  }

  // 3. Build input for calc engine
  const materialProps = lookupMaterial(scenario.material);
  const input = {
    scenarioType: scenario.scenario_type,
    assetType: asset.asset_type,
    material: materialProps,
    inventoryKg: Number(scenario.inventory_kg),
    vesselPressureKpa: scenario.vessel_pressure_kpa
      ? Number(scenario.vessel_pressure_kpa)
      : undefined,
    vesselTemperatureC: scenario.vessel_temperature_c
      ? Number(scenario.vessel_temperature_c)
      : undefined,
    releaseDiameterMm: scenario.release_diameter_mm
      ? Number(scenario.release_diameter_mm)
      : undefined,
    weather: {
      windSpeedMs: Number(weather?.wind_speed_ms ?? 5),
      windDirectionDeg: Number(weather?.wind_direction_deg ?? 180),
      temperatureC: Number(weather?.temperature_c ?? 25),
      stability: (weather?.atmospheric_stability ?? "D") as any,
      pressureKpa: Number(weather?.pressure_kpa ?? 101.325),
    },
    sourceLocation: { lat, lng },
  };

  // 4. Run the calc engine
  const output = runSimulation(input as any);

  // 5. Insert simulation_results row
  const { data: simResult, error: simErr } = await supabase
    .from("simulation_results")
    .insert({
      scenario_id: scenarioId,
      thermal_summary: output.thermal,
      blast_summary: output.blast,
      dispersion_summary: output.dispersion,
      overall_risk: output.overallRisk,
      disclaimer: output.disclaimer,
    })
    .select()
    .single();
  if (simErr) throw new Error(`Failed to save simulation result: ${simErr.message}`);

  // 6. Insert hazard_zones
  const allZones = [
    ...(output.thermal ?? []),
    ...(output.blast ?? []),
    ...(output.dispersion ?? []),
  ];
  const { data: insertedZones, error: zoneErr } = await supabase
    .from("hazard_zones")
    .insert(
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
    )
    .select();
  if (zoneErr) console.warn("Note: Hazard zones geom save warning:", zoneErr.message);

  // 7. Calculate affected assets via haversine
  const [{ data: allAssets }, { data: allCells }] = await Promise.all([
    supabase
      .from("assets")
      .select("*")
      .eq("facility_id", scenario.facility_id),
    supabase
      .from("population_cells")
      .select("*")
      .eq("facility_id", scenario.facility_id),
  ]);

  const affectedAssetsToInsert: any[] = [];
  const maxRadius = Math.max(...allZones.map((z) => z.distanceM), 0);

  for (const ast of allAssets || []) {
    if (ast.id === scenario.asset_id) continue;
    const parsedAstGeo = safeParseLocation(ast.location);
    if (parsedAstGeo && parsedAstGeo.type === "Point" && parsedAstGeo.coordinates) {
      const distM = haversineDistance(
        [lng, lat],
        parsedAstGeo.coordinates as [number, number]
      );
      const sortedZones = [...(insertedZones || allZones.map((z, idx) => ({ ...z, id: `zone-${idx}`, distance_m: z.distanceM })))].sort(
        (a, b) => Number(a.distance_m) - Number(b.distance_m)
      );
      const matchingZone = sortedZones.find(
        (z) => distM <= Number(z.distance_m)
      );
      if (matchingZone) {
        affectedAssetsToInsert.push({
          simulation_result_id: simResult.id,
          asset_id: ast.id,
          hazard_zone_id: matchingZone.id.startsWith("zone-") ? null : matchingZone.id,
          exposure_category: matchingZone.severity,
          distance_from_source_m: distM,
          is_domino_candidate:
            matchingZone.severity === "extreme" ||
            matchingZone.severity === "high",
          note: "Potentially exposed to modeled consequence.",
        });
      }
    }
  }

  if (affectedAssetsToInsert.length > 0) {
    try {
      await supabase.from("affected_assets").insert(affectedAssetsToInsert);
    } catch (affErr) {
      console.warn("Could not insert affected assets:", affErr);
    }
  }

  // 8. Estimate population exposure
  let totalPopulationExposed = 0;
  for (const cell of allCells || []) {
    const parsedCellGeo = safeParseLocation(cell.cell_geom);
    if (parsedCellGeo) {
      let cellCoords: [number, number] | null = null;
      if (parsedCellGeo.type === "Point" && parsedCellGeo.coordinates) {
        cellCoords = parsedCellGeo.coordinates as [number, number];
      } else if (parsedCellGeo.type === "Polygon" && parsedCellGeo.coordinates) {
        const ring = parsedCellGeo.coordinates[0];
        let sumLng = 0,
          sumLat = 0;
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

  await supabase
    .from("simulation_results")
    .update({ estimated_population_exposed: totalPopulationExposed })
    .eq("id", simResult.id);

  // 9. Mark scenario as completed
  await supabase
    .from("scenarios")
    .update({ status: "completed" })
    .eq("id", scenarioId);

  // 10. Log activity event
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await supabase.from("activity_events").insert({
        facility_id: scenario.facility_id,
        event_type: "simulation_completed",
        message: `${user.email} completed a ${scenario.scenario_type} simulation on ${asset.name}.`,
        actor_id: user.id,
        related_scenario_id: scenarioId,
      });
    }
  } catch (actErr) {
    console.warn("Could not record activity event:", actErr);
  }

  return {
    simulationResultId: simResult.id,
    overallRisk: output.overallRisk,
  };
}

/**
 * Generate a client-side copilot explanation (without requiring Anthropic API).
 * Creates a structured, deterministic explanation from the simulation data.
 */
export async function explainSimulationClientSide(
  simulationResultId: string,
  _question?: string
): Promise<{ answer: string; groundedIn: string[] }> {
  const { data: simResult, error } = await supabase
    .from("simulation_results")
    .select(
      "*, scenarios(*, assets(*), facilities(name), weather_snapshots(*)), affected_assets(*, assets(name, asset_type))"
    )
    .eq("id", simulationResultId)
    .single();
  if (error || !simResult) throw new Error("Simulation result not found");

  const sc = simResult.scenarios;
  const weatherInfo = Array.isArray(sc?.weather_snapshots)
    ? sc.weather_snapshots[0]
    : sc?.weather_snapshots;
  const assetInfo = Array.isArray(sc?.assets) ? sc.assets[0] : sc?.assets;
  const facilityName = Array.isArray(sc?.facilities)
    ? sc.facilities[0]?.name
    : sc?.facilities?.name;

  const affected = simResult.affected_assets ?? [];
  const thermalZones = simResult.thermal_summary ?? [];
  const blastZones = simResult.blast_summary ?? [];
  const dispersionZones = simResult.dispersion_summary ?? [];

  // Build structured explanation
  let answer = `### Scenario Analysis: ${sc?.name || "Hazard Scenario"}\n\n`;
  answer += `**Facility:** ${facilityName ?? "Industrial Facility"}\n`;
  answer += `**Asset:** ${assetInfo?.name ?? "Target Asset"} (${assetInfo?.asset_type?.replace(/_/g, " ") ?? "Vessel"})\n`;
  answer += `**Scenario Type:** ${sc?.scenario_type?.replace(/_/g, " ").toUpperCase()}\n`;
  answer += `**Material:** ${sc?.material} — **Inventory:** ${Number(sc?.inventory_kg || 0).toLocaleString()} kg\n\n`;

  if (weatherInfo) {
    answer += `**Meteorological Profile:** Wind ${weatherInfo.wind_speed_ms} m/s at ${weatherInfo.wind_direction_deg}° | Temp ${weatherInfo.temperature_c}°C | Stability ${weatherInfo.atmospheric_stability}\n\n`;
  }

  answer += `**Overall Threat Level:** **${simResult.overall_risk?.toUpperCase()}**\n\n`;

  if (thermalZones.length > 0) {
    answer += `**Thermal Radiation Zones:**\n`;
    thermalZones.forEach((z: any) => {
      answer += `- *${z.severity?.toUpperCase()}* (${z.label}): ${z.distanceM?.toFixed(0)}m radius (${z.thresholdValue} ${z.thresholdUnit})\n`;
    });
    answer += "\n";
  }

  if (blastZones.length > 0) {
    answer += `**Overpressure Blast Waves:**\n`;
    blastZones.forEach((z: any) => {
      answer += `- *${z.severity?.toUpperCase()}* (${z.label}): ${z.distanceM?.toFixed(0)}m radius (${z.thresholdValue} ${z.thresholdUnit})\n`;
    });
    answer += "\n";
  }

  if (dispersionZones.length > 0) {
    answer += `**Downwind Vapor Plume:**\n`;
    dispersionZones.forEach((z: any) => {
      answer += `- *${z.severity?.toUpperCase()}* (${z.label}): ${z.distanceM?.toFixed(0)}m length\n`;
    });
    answer += "\n";
  }

  if (affected.length > 0) {
    answer += `**Exposed Assets (${affected.length}):**\n`;
    affected.forEach((a: any) => {
      const astName = Array.isArray(a.assets) ? a.assets[0]?.name : a.assets?.name;
      const astType = Array.isArray(a.assets) ? a.assets[0]?.asset_type : a.assets?.asset_type;
      answer += `- **${astName || "Adjacent Unit"}** (${astType?.replace(/_/g, " ") || "Equipment"}): ${a.exposure_category?.toUpperCase()} at ${Number(a.distance_from_source_m).toFixed(0)}m${a.is_domino_candidate ? " ⚠️ [DOMINO RISK]" : ""}\n`;
    });
    answer += "\n";
  }

  if (simResult.estimated_population_exposed) {
    answer += `**Estimated Impact:** ~${simResult.estimated_population_exposed} personnel within consequence radius.\n\n`;
  }

  answer += `> *Note: AI-assisted consequence summary — verify with on-site safety telemetry and emergency standard operating procedures.*`;

  const groundedIn = [
    "scenario",
    "weather",
    ...(thermalZones.length ? ["thermalZones"] : []),
    ...(blastZones.length ? ["blastZones"] : []),
    ...(dispersionZones.length ? ["dispersionZones"] : []),
    ...(affected.length ? ["affectedAssets"] : []),
  ];

  return { answer, groundedIn };
}

/**
 * Generate a report record client-side and store it in Supabase.
 * Mirrors the generate-report edge function.
 */
export async function generateReportClientSide(
  simulationResultId: string,
  title?: string
): Promise<{ reportId: string; content: any }> {
  const { data: sim, error } = await supabase
    .from("simulation_results")
    .select(
      "*, scenarios(*, assets(*), facilities(*), weather_snapshots(*)), hazard_zones(*), affected_assets(*, assets(name))"
    )
    .eq("id", simulationResultId)
    .single();
  if (error || !sim) throw new Error("Simulation result not found");

  const facilityName = Array.isArray(sim.scenarios?.facilities)
    ? sim.scenarios.facilities[0]?.name
    : sim.scenarios?.facilities?.name;
  const assetName = Array.isArray(sim.scenarios?.assets)
    ? sim.scenarios.assets[0]?.name
    : sim.scenarios?.assets?.name;
  const weather = Array.isArray(sim.scenarios?.weather_snapshots)
    ? sim.scenarios.weather_snapshots[0]
    : sim.scenarios?.weather_snapshots;

  const content = {
    facility: facilityName,
    incident: sim.scenarios.name,
    asset: assetName,
    scenarioType: sim.scenarios.scenario_type,
    inputConditions: {
      material: sim.scenarios.material,
      inventoryKg: sim.scenarios.inventory_kg,
      windSpeedMs: weather?.wind_speed_ms,
      windDirectionDeg: weather?.wind_direction_deg,
    },
    assumptions: sim.scenarios.assumptions,
    thermalZones: sim.thermal_summary,
    blastZones: sim.blast_summary,
    dispersionZones: sim.dispersion_summary,
    affectedAssets: (sim.affected_assets ?? []).map((a: any) => ({
      name: Array.isArray(a.assets) ? a.assets[0]?.name : a.assets?.name,
      exposure: a.exposure_category,
    })),
    estimatedPopulationExposed: sim.estimated_population_exposed,
    overallRisk: sim.overall_risk,
    generatedAt: new Date().toISOString(),
    disclaimer: sim.disclaimer,
  };

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: report, error: reportErr } = await supabase
    .from("reports")
    .insert({
      simulation_result_id: simulationResultId,
      generated_by: user?.id,
      title:
        title ?? `${content.facility || "Facility"} — ${content.incident || "Incident"} Incident Report`,
      status: "final",
      content_snapshot: content,
    })
    .select()
    .single();
  if (reportErr) throw new Error(reportErr.message);

  if (user) {
    try {
      await supabase.from("activity_events").insert({
        facility_id: sim.scenarios.facility_id,
        event_type: "report_generated",
        message: `${user.email} generated a report for ${content.incident}.`,
        actor_id: user.id,
        related_scenario_id: sim.scenario_id,
      });
    } catch (actErr) {
      console.warn("Activity event error:", actErr);
    }
  }

  return { reportId: report.id, content };
}

/**
 * Compare two scenarios client-side and store the comparison record.
 * Mirrors compare-scenarios edge function.
 */
export async function compareScenariosClientSide(
  scenarioAId: string,
  scenarioBId: string
): Promise<{ comparisonId: string; deltas: any }> {
  const [{ data: a, error: aErr }, { data: b, error: bErr }] = await Promise.all([
    supabase.from("scenarios").select("*, facilities(id), simulation_results(*)").eq("id", scenarioAId).single(),
    supabase.from("scenarios").select("*, facilities(id), simulation_results(*)").eq("id", scenarioBId).single(),
  ]);
  if (aErr || bErr || !a || !b) throw new Error("One or both scenarios not found");

  const resA = Array.isArray(a.simulation_results) ? a.simulation_results[0] : a.simulation_results;
  const resB = Array.isArray(b.simulation_results) ? b.simulation_results[0] : b.simulation_results;

  const deltas = {
    exposedAssetsCount: null as number | null,
    exposedPopulation: (resB?.estimated_population_exposed ?? 0) - (resA?.estimated_population_exposed ?? 0),
    riskChange: `${resA?.overall_risk ?? "n/a"} → ${resB?.overall_risk ?? "n/a"}`,
  };

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: comparison, error: compErr } = await supabase
    .from("scenario_comparisons")
    .insert({
      scenario_a_id: scenarioAId,
      scenario_b_id: scenarioBId,
      compared_by: user?.id,
      comparison_summary: deltas,
    })
    .select()
    .single();
  if (compErr) throw new Error(compErr.message);

  if (user) {
    try {
      await supabase.from("activity_events").insert({
        facility_id: a.facility_id,
        event_type: "comparison_created",
        message: `${user.email} saved a What-If comparison.`,
        actor_id: user.id,
      });
    } catch (actErr) {
      console.warn("Activity event error:", actErr);
    }
  }

  return { comparisonId: comparison.id, deltas };
}
