import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { BaseMap } from "../components/map/BaseMap";
import { formatNumber } from "../lib/utils";
import { safeParseLocation, extractCenter } from "../lib/geoparse";
import { runSimulation } from "../../packages/calc-engine";
import { lookupMaterial } from "../../packages/calc-engine/materials";
import { RefreshCw, ShieldAlert, Save } from "lucide-react";
import { runSimulationClientSide, compareScenariosClientSide } from "../lib/simulationRunner";

export default function WhatIfSimulatorPage() {
  const [scenarioAId, setScenarioAId] = useState("");
  const [saving, setSaving] = useState(false);
  const [comparisonDeltas, setComparisonDeltas] = useState<any>(null);

  // Scenario B interactive state
  const [inventoryKg, setInventoryKg] = useState<number>(1000);
  const [windSpeedMs, setWindSpeedMs] = useState<number>(3);
  const [windDirectionDeg, setWindDirectionDeg] = useState<number>(270);

  // Queries
  const { data: scenarios } = useQuery({
    queryKey: ["scenarios", "completed-list"],
    queryFn: async () => {
      const { data } = await supabase
        .from("scenarios")
        .select("*, facilities(name), assets(*), weather_snapshots(*), simulation_results(*)")
        .eq("status", "completed");
      return data || [];
    },
  });

  const selectedA = scenarios?.find((s) => s.id === scenarioAId);

  // Initialize Scenario B parameters when Scenario A changes
  useEffect(() => {
    if (selectedA) {
      setInventoryKg(selectedA.inventory_kg);
      setWindSpeedMs(selectedA.weather_snapshots?.wind_speed_ms || 3);
      setWindDirectionDeg(selectedA.weather_snapshots?.wind_direction_deg || 270);
      setComparisonDeltas(null);
    }
  }, [scenarioAId, selectedA]);

  const { data: zonesA } = useQuery({
    queryKey: ["zones", "a", scenarioAId],
    queryFn: async () => {
      const simId = selectedA?.simulation_results?.[0]?.id;
      if (!simId) return [];
      const { data } = await supabase.from("hazard_zones").select("*").eq("simulation_result_id", simId);
      return data || [];
    },
    enabled: !!selectedA,
  });

  // Calculate Scenario B in-memory in real-time
  const outputB = useMemo(() => {
    if (!selectedA) return null;
    try {
      const assetGeojson = safeParseLocation(selectedA.assets?.location);
      if (!assetGeojson || assetGeojson.type !== "Point") return null;
      const [lng, lat] = assetGeojson.coordinates;

      const input = {
        scenarioType: selectedA.scenario_type,
        assetType: selectedA.assets?.asset_type,
        material: lookupMaterial(selectedA.material),
        inventoryKg: inventoryKg,
        vesselPressureKpa: selectedA.vessel_pressure_kpa || undefined,
        vesselTemperatureC: selectedA.vessel_temperature_c || undefined,
        releaseDiameterMm: selectedA.release_diameter_mm || undefined,
        weather: {
          windSpeedMs: windSpeedMs,
          windDirectionDeg: windDirectionDeg,
          temperatureC: selectedA.weather_snapshots?.temperature_c || 25,
          stability: selectedA.weather_snapshots?.atmospheric_stability || "D",
          pressureKpa: selectedA.weather_snapshots?.pressure_kpa || 101.3,
        },
        sourceLocation: { lat, lng },
      };
      return runSimulation(input);
    } catch (e) {
      console.error("In-memory simulation calculation failed:", e);
      return null;
    }
  }, [selectedA, inventoryKg, windSpeedMs, windDirectionDeg]);

  // Map outputB zones to the format expected by BaseMap
  const zonesB = useMemo(() => {
    if (!outputB) return [];
    const all = [...(outputB.thermal ?? []), ...(outputB.blast ?? []), ...(outputB.dispersion ?? [])];
    return all.map((z, idx) => ({
      id: `temp-zone-${idx}`,
      severity: z.severity,
      label: z.label,
      geojson: z.polygon,
      distance_m: z.distanceM,
    }));
  }, [outputB]);

  // Compute live comparison deltas
  const liveDeltas = useMemo(() => {
    if (!selectedA || !outputB) return null;
    const resA = selectedA.simulation_results?.[0];
    const maxA = zonesA?.[0]?.distance_m || 0;
    const maxB = zonesB?.[0]?.distance_m || 0;

    return {
      distanceDelta: maxB - maxA,
      riskChange: `${resA?.overall_risk || "n/a"} → ${outputB.overallRisk}`,
      activeStatus: "COMPUTED SUCCESS",
    };
  }, [selectedA, zonesA, zonesB, outputB]);

  async function handleSaveComparison() {
    if (!scenarioAId || !selectedA) return;
    setSaving(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("No active user session.");

      // 1. Create Scenario B row in database
      const { data: weatherSnap, error: weatherErr } = await supabase.from("weather_snapshots").insert({
        facility_id: selectedA.facility_id,
        wind_speed_ms: windSpeedMs,
        wind_direction_deg: windDirectionDeg,
        temperature_c: selectedA.weather_snapshots?.temperature_c || 25,
        atmospheric_stability: selectedA.weather_snapshots?.atmospheric_stability || "D",
        pressure_kpa: selectedA.weather_snapshots?.pressure_kpa || 101.3,
        created_by: user.id,
      }).select().single();
      if (weatherErr) throw weatherErr;

      const { data: scenarioB, error: scenarioErr } = await supabase.from("scenarios").insert({
        facility_id: selectedA.facility_id,
        asset_id: selectedA.asset_id,
        weather_snapshot_id: weatherSnap.id,
        name: `${selectedA.name} (Alternate)`,
        scenario_type: selectedA.scenario_type,
        material: selectedA.material,
        inventory_kg: inventoryKg,
        vessel_pressure_kpa: selectedA.vessel_pressure_kpa,
        vessel_temperature_c: selectedA.vessel_temperature_c,
        release_diameter_mm: selectedA.release_diameter_mm,
        assumptions: selectedA.assumptions,
        status: "completed",
        duplicated_from: selectedA.id,
        created_by: user.id,
      }).select().single();
      if (scenarioErr) throw scenarioErr;

      // 2. Trigger run-simulation to store Scenario B results in database
      try {
        await supabase.functions.invoke("run-simulation", {
          body: { scenarioId: scenarioB.id },
        });
      } catch {
        await runSimulationClientSide(scenarioB.id);
      }

      // 3. Compare Scenario A and Scenario B
      let deltasResult: any = null;
      try {
        const { data, error } = await supabase.functions.invoke("compare-scenarios", {
          body: { scenarioAId: selectedA.id, scenarioBId: scenarioB.id },
        });
        if (error || !data) throw error || new Error("Edge function unavailable");
        deltasResult = data.deltas;
      } catch {
        const res = await compareScenariosClientSide(selectedA.id, scenarioB.id);
        deltasResult = res.deltas;
      }

      setComparisonDeltas(deltasResult);
      alert("What-If comparison saved successfully to Scenario History!");
    } catch (err: any) {
      console.error(err);
      alert("Error saving What-If comparison.");
    } finally {
      setSaving(false);
    }
  }

  // Parse locations for maps
  const assetGeojsonA = selectedA?.assets ? safeParseLocation(selectedA.assets.location) : null;
  const assetCenterA: [number, number] = extractCenter(selectedA?.assets?.location);

  return (
    <div className="px-8 py-6 w-full flex flex-col gap-6">
      {/* Header bar */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-wider text-text-primary m-0">What-If Simulation HUD</h1>
          <p className="text-text-secondary text-xs mt-1">Dynamically scale release parameters and compare consequence boundaries in real-time</p>
        </div>
      </div>

      {/* Selectors & Sliders Panel */}
      <section className="bg-surface border border-border rounded-md p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-4 space-y-4">
          <div>
            <label className="block text-[10px] text-text-secondary uppercase mb-1.5 font-semibold tracking-wider font-mono">Scenario A (Baseline)</label>
            <select
              value={scenarioAId}
              onChange={(e) => setScenarioAId(e.target.value)}
              className="w-full bg-base border border-border rounded px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent font-mono"
            >
              <option value="">-- Select Completed Simulation --</option>
              {scenarios?.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.facilities?.name})</option>
              ))}
            </select>
          </div>

          {selectedA && (
            <div className="space-y-3">
              <button
                onClick={handleSaveComparison}
                disabled={saving || !scenarioAId}
                className="w-full bg-accent hover:bg-accent/80 text-base-bg font-semibold uppercase tracking-wider py-2 rounded text-xs transition-colors flex items-center justify-center gap-2"
              >
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4 text-base" />}
                <span>Save alternate comparison</span>
              </button>
              {comparisonDeltas && (
                <div className="bg-[#121c27] border border-operational/30 text-operational text-[10px] p-2.5 rounded font-mono uppercase tracking-wider text-center">
                  Saved Comparison Row Created!
                </div>
              )}
            </div>
          )}
        </div>

        {selectedA ? (
          <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Slider 1: Inventory Mass */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-text-secondary">Alternate Inventory:</span>
                <span className="text-accent font-bold">{formatNumber(inventoryKg, 0)} kg</span>
              </div>
              <input
                type="range"
                min={100}
                max={50000}
                step={100}
                value={inventoryKg}
                onChange={(e) => setInventoryKg(Number(e.target.value))}
                className="w-full accent-accent bg-base h-1 rounded-lg cursor-pointer"
              />
              <span className="text-[10px] text-text-secondary block font-mono text-right">Min: 100 / Max: 50,000</span>
            </div>

            {/* Slider 2: Wind Speed */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-text-secondary">Alternate Wind Speed:</span>
                <span className="text-accent font-bold">{formatNumber(windSpeedMs, 1)} m/s</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={25}
                step={0.5}
                value={windSpeedMs}
                onChange={(e) => setWindSpeedMs(Number(e.target.value))}
                className="w-full accent-accent bg-base h-1 rounded-lg cursor-pointer"
              />
              <span className="text-[10px] text-text-secondary block font-mono text-right">Min: 0.5 / Max: 25</span>
            </div>

            {/* Slider 3: Wind Direction */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-text-secondary">Alternate Direction:</span>
                <span className="text-accent font-bold">{windDirectionDeg}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={5}
                value={windDirectionDeg}
                onChange={(e) => setWindDirectionDeg(Number(e.target.value))}
                className="w-full accent-accent bg-base h-1 rounded-lg cursor-pointer"
              />
              <span className="text-[10px] text-text-secondary block font-mono text-right">Min: 0 / Max: 360</span>
            </div>
          </div>
        ) : (
          <div className="lg:col-span-8 flex items-center justify-center text-text-secondary text-xs italic">
            Select a baseline scenario to activate interactive parameter sliders.
          </div>
        )}
      </section>

      {/* Main Side-by-side Map Split HUD */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-[400px]">
        {/* Map A */}
        <div className="bg-surface border border-border rounded-md overflow-hidden relative flex flex-col h-full">
          <div className="bg-base border-b border-border px-6 py-2.5 flex justify-between items-center z-10">
            <span className="font-display text-xs font-semibold text-text-primary uppercase tracking-wider">Scenario A (Baseline)</span>
            {selectedA && <span className="font-mono text-[10px] text-accent font-semibold">{selectedA.scenario_type.replace(/_/g, " ").toUpperCase()}</span>}
          </div>
          <div className="flex-grow relative">
            <BaseMap
              center={assetCenterA}
              zoom={15}
              hazardZones={zonesA || []}
              assetMarkers={selectedA?.assets ? [{ ...selectedA.assets, geojson: assetGeojsonA }] : []}
            />
          </div>
        </div>

        {/* Map B */}
        <div className="bg-surface border border-border rounded-md overflow-hidden relative flex flex-col h-full">
          <div className="bg-base border-b border-border px-6 py-2.5 flex justify-between items-center z-10">
            <span className="font-display text-xs font-semibold text-text-primary uppercase tracking-wider">Scenario B (Alternate Case)</span>
            {selectedA && <span className="font-mono text-[10px] text-accent font-semibold">{selectedA.scenario_type.replace(/_/g, " ").toUpperCase()}</span>}
          </div>
          <div className="flex-grow relative">
            <BaseMap
              center={assetCenterA}
              zoom={15}
              hazardZones={zonesB}
              assetMarkers={selectedA?.assets ? [{ ...selectedA.assets, geojson: assetGeojsonA }] : []}
            />
          </div>
        </div>
      </section>

      {/* Comparative deltas details */}
      {liveDeltas && (
        <section className="bg-surface border border-border rounded-md p-6 mb-6">
          <div className="flex items-center gap-2 mb-4">
            <ShieldAlert className="text-accent w-5 h-5" />
            <h3 className="font-display text-sm font-bold text-text-primary uppercase tracking-wider">Impact Delta Comparison (Real-Time)</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-base border border-border rounded p-4">
              <span className="text-[10px] text-text-secondary uppercase tracking-wider font-mono">Overall Risk Change</span>
              <span className="block text-lg font-bold text-text-primary mt-2 font-mono">{liveDeltas.riskChange}</span>
            </div>
            <div className="bg-base border border-border rounded p-4">
              <span className="text-[10px] text-text-secondary uppercase tracking-wider font-mono">Hazard Radius Delta</span>
              <span className="block text-lg font-bold text-text-primary mt-2 font-mono">
                {liveDeltas.distanceDelta > 0 ? "+" : ""}
                {formatNumber(liveDeltas.distanceDelta, 1)} m
              </span>
            </div>
            <div className="bg-base border border-border rounded p-4">
              <span className="text-[10px] text-text-secondary uppercase tracking-wider font-mono">Calculations Delta status</span>
              <span className="block text-lg font-bold text-operational mt-2 font-mono uppercase">{liveDeltas.activeStatus}</span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
