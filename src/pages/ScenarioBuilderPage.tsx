import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { useScenarioWizardStore } from "../store/scenarioWizardStore";
import { lookupMaterial, materials } from "../../packages/calc-engine/materials";
import { referenceThresholds } from "../../packages/calc-engine/thresholds";
import { isCompatible } from "../../supabase/functions/_shared/compatibility";
import { formatNumber } from "../lib/utils";
import { AlertCircle, ArrowLeft, ArrowRight, RefreshCw } from "lucide-react";
import { parseEwkb } from "../lib/ewkb";

const STEPS = [
  "Select Facility",
  "Select Asset",
  "Scenario Type",
  "Material Selection",
  "Inventory (kg)",
  "Vessel Details",
  "Meteo Parameters",
  "Calculations Review",
  "Run Modeling",
];

export default function ScenarioBuilderPage() {
  const store = useScenarioWizardStore();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState("");
  const lastSyncedAssetIdRef = useRef<string | null>(null);

  const handleFetchWeather = async () => {
    if (!store.facilityId) return;
    const selectedFacility = facilities?.find(f => f.id === store.facilityId);
    if (!selectedFacility) return;
    
    setWeatherLoading(true);
    setWeatherError("");
    try {
      const parsedGeo = parseEwkb(selectedFacility.location);
      if (!parsedGeo || parsedGeo.type !== "Point") {
        throw new Error("Could not parse facility location coordinates.");
      }
      const [lng, lat] = parsedGeo.coordinates;
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,wind_speed_10m,wind_direction_10m`);
      if (!res.ok) throw new Error("Weather API request failed.");
      
      const weatherData = await res.json();
      if (weatherData.current) {
        // Convert wind speed from km/h to m/s
        const speedMs = Number((weatherData.current.wind_speed_10m / 3.6).toFixed(1));
        const dirDeg = Math.round(weatherData.current.wind_direction_10m);
        const tempC = Math.round(weatherData.current.temperature_2m);
        
        store.setWeatherField("windSpeedMs", speedMs);
        store.setWeatherField("windDirectionDeg", dirDeg);
        store.setWeatherField("temperatureC", tempC);
        alert("Real-time weather updated successfully from Open-Meteo!");
      } else {
        throw new Error("Weather data format invalid.");
      }
    } catch (err: any) {
      console.error(err);
      setWeatherError(err.message || "Weather pull failed. Using default values.");
    } finally {
      setWeatherLoading(false);
    }
  };

  // Queries
  const { data: facilities } = useQuery({
    queryKey: ["facilities"],
    queryFn: async () => {
      const { data } = await supabase.from("facilities").select("*");
      return data || [];
    },
  });

  const { data: assets } = useQuery({
    queryKey: ["assets", "by-facility", store.facilityId],
    queryFn: async () => {
      if (!store.facilityId) return [];
      const { data } = await supabase.from("assets").select("*").eq("facility_id", store.facilityId);
      return data || [];
    },
    enabled: !!store.facilityId,
  });

  // Keep assetType in store synced with selected asset
  const selectedAsset = assets?.find((a) => a.id === store.assetId);
  const { assetType, materialName, setField } = store;

  useEffect(() => {
    if (selectedAsset && lastSyncedAssetIdRef.current !== selectedAsset.id) {
      lastSyncedAssetIdRef.current = selectedAsset.id;
      if (assetType !== selectedAsset.asset_type) {
        setField("assetType", selectedAsset.asset_type);
      }
      const seedMaterial = selectedAsset.material ? selectedAsset.material.split(" ")[0] : "";
      if (seedMaterial && materialName !== seedMaterial) {
        setField("materialName", seedMaterial);
      }
    }
  }, [selectedAsset, assetType, materialName, setField]);

  // Navigate steps
  const nextStep = () => {
    setErrorMsg("");
    // Step validation
    if (store.currentStep === 1 && !store.facilityId) {
      return setErrorMsg("Please select a refinery facility.");
    }
    if (store.currentStep === 2 && !store.assetId) {
      return setErrorMsg("Please select a hazardous asset.");
    }
    if (store.currentStep === 3) {
      if (!store.scenarioType) return setErrorMsg("Please select a scenario type.");
      if (selectedAsset && !isCompatible(store.scenarioType, selectedAsset.asset_type)) {
        return setErrorMsg("Selected scenario type is incompatible with this asset category.");
      }
    }
    if (store.currentStep === 5 && (isNaN(store.inventoryKg) || store.inventoryKg <= 0)) {
      return setErrorMsg("Inventory mass must be a positive number.");
    }
    if (store.currentStep === 7) {
      if (store.weather.windDirectionDeg < 0 || store.weather.windDirectionDeg > 360) {
        return setErrorMsg("Wind direction must be between 0 and 360 degrees.");
      }
      if (store.weather.windSpeedMs < 0 || store.weather.windSpeedMs > 100) {
        return setErrorMsg("Wind speed must be between 0 and 100 m/s.");
      }
    }

    if (store.currentStep < STEPS.length) {
      store.setField("currentStep", store.currentStep + 1);
    }
  };

  const prevStep = () => {
    setErrorMsg("");
    if (store.currentStep > 1) {
      store.setField("currentStep", store.currentStep - 1);
    }
  };

  async function handleRun() {
    setSubmitting(true);
    setErrorMsg("");

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("No active user session found.");

      // 1. Create a weather snapshot
      const { data: weatherSnap, error: weatherErr } = await supabase.from("weather_snapshots").insert({
        facility_id: store.facilityId,
        wind_speed_ms: store.weather.windSpeedMs,
        wind_direction_deg: store.weather.windDirectionDeg,
        temperature_c: store.weather.temperatureC,
        atmospheric_stability: store.weather.stability,
        pressure_kpa: store.weather.pressureKpa,
        created_by: user.id,
      }).select().single();
      if (weatherErr) throw weatherErr;

      // 2. Create the scenario row
      const scenarioName = store.name || `${selectedAsset?.name || "Asset"} ${store.scenarioType.replace(/_/g, " ").toUpperCase()}`;
      const { data: scenario, error: scenarioErr } = await supabase.from("scenarios").insert({
        facility_id: store.facilityId,
        asset_id: store.assetId,
        weather_snapshot_id: weatherSnap.id,
        name: scenarioName,
        scenario_type: store.scenarioType,
        material: store.materialName,
        inventory_kg: store.inventoryKg,
        vessel_pressure_kpa: store.vesselPressureKpa || null,
        vessel_temperature_c: store.vesselTemperatureC ?? null,
        release_diameter_mm: store.releaseDiameterMm || null,
        assumptions: referenceThresholds,
        status: "draft",
        created_by: user.id,
      }).select().single();
      if (scenarioErr) throw scenarioErr;

      // Trigger Deno run-simulation Edge Function
      navigate(`/scenarios/${scenario.id}/processing`);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "Could not initialize modeling run.");
      setSubmitting(false);
    }
  }

  // Render Step Contents
  const renderStepContent = () => {
    switch (store.currentStep) {
      case 1:
        return (
          <div className="space-y-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary">Select Facility</label>
            <select
              value={store.facilityId}
              onChange={(e) => store.setField("facilityId", e.target.value)}
              className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            >
              <option value="">-- Choose Refinery Complex --</option>
              {facilities?.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
          </div>
        );
      case 2:
        return (
          <div className="space-y-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary">Select Hazardous Asset</label>
            <select
              value={store.assetId}
              onChange={(e) => store.setField("assetId", e.target.value)}
              className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            >
              <option value="">-- Choose Storage Sphere/Tank/Pipeline --</option>
              {assets?.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({a.asset_code})</option>
              ))}
            </select>
          </div>
        );
      case 3:
        return (
          <div className="space-y-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary">Consequence Scenario Type</label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { type: "bleve_fireball", label: "BLEVE / Fireball", desc: "Boiling Liquid Expanding Vapor Explosion" },
                { type: "pool_fire", label: "Pool Fire", desc: "Combustion of spilled liquid hydrocarbon pool" },
                { type: "jet_fire", label: "Jet Fire", desc: "Pressurized release ignition forming a stable jet flame" },
                { type: "vapor_cloud_explosion", label: "Vapor Cloud Explosion", desc: "Explosion of accumulated flammable vapor cloud (VCE)" },
                { type: "flash_fire", label: "Flash Fire", desc: "Rapid non-pressurized combustion of gas cloud" },
              ].map((item) => {
                const comp = selectedAsset ? isCompatible(item.type as any, selectedAsset.asset_type) : true;
                const isSelected = store.scenarioType === item.type;
                return (
                  <button
                    key={item.type}
                    type="button"
                    disabled={!comp}
                    onClick={() => store.setField("scenarioType", item.type)}
                    className={`p-4 rounded-md border text-left flex flex-col justify-between h-24 transition-all relative ${
                      isSelected
                        ? "border-accent bg-accent/5 text-text-primary"
                        : comp
                          ? "border-border hover:border-text-secondary text-text-primary"
                          : "border-border/40 text-text-secondary/40 cursor-not-allowed"
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider">{item.label}</div>
                      <div className="text-[10px] text-text-secondary mt-1">{item.desc}</div>
                    </div>
                    {!comp && (
                      <span className="absolute bottom-2 right-2 text-[9px] font-mono text-severity-extreme uppercase tracking-widest">Incompatible</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      case 4:
        return (
          <div className="space-y-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary">Select Chemical / Material</label>
            <select
              value={store.materialName}
              onChange={(e) => store.setField("materialName", e.target.value)}
              className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            >
              {materials.map((m) => (
                <option key={m.name} value={m.name}>{m.name}</option>
              ))}
            </select>
            <div className="bg-base border border-border rounded p-4 space-y-2 mt-4 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-text-secondary">Heat of Combustion:</span>
                <span className="text-text-primary">{formatNumber(lookupMaterial(store.materialName).heatOfCombustionKjKg, 0)} kJ/kg</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-secondary">LFL (Lower Flammability Limit):</span>
                <span className="text-text-primary">{formatNumber(lookupMaterial(store.materialName).lflVolPct, 1)} % vol</span>
              </div>
            </div>
          </div>
        );
      case 5:
        return (
          <div className="space-y-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary">Total Inventory Mass (kg)</label>
            <input
              type="number"
              value={store.inventoryKg}
              onChange={(e) => store.setField("inventoryKg", Number(e.target.value))}
              required
              className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary font-mono focus:outline-none focus:border-accent"
            />
            <p className="text-text-secondary text-[11px] leading-relaxed">
              Define the active containment mass. Calculations assume flash fraction and TNO yield parameters corresponding to standard CCPS guidelines.
            </p>
          </div>
        );
      case 6:
        return (
          <div className="space-y-4">
            <span className="block text-xs font-semibold uppercase tracking-wider text-text-secondary">Vessel Process Conditions (Optional)</span>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[10px] text-text-secondary uppercase mb-1">Pressure (kPa)</label>
                <input
                  type="number"
                  value={store.vesselPressureKpa}
                  onChange={(e) => store.setField("vesselPressureKpa", Number(e.target.value))}
                  className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary font-mono focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-[10px] text-text-secondary uppercase mb-1">Temperature (°C)</label>
                <input
                  type="number"
                  value={store.vesselTemperatureC}
                  onChange={(e) => store.setField("vesselTemperatureC", Number(e.target.value))}
                  className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary font-mono focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-[10px] text-text-secondary uppercase mb-1">Leak Diameter (mm)</label>
                <input
                  type="number"
                  value={store.releaseDiameterMm}
                  onChange={(e) => store.setField("releaseDiameterMm", Number(e.target.value))}
                  className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary font-mono focus:outline-none focus:border-accent"
                />
              </div>
            </div>
          </div>
        );
      case 7:
        return (
          <div className="space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-border/50">
              <span className="block text-xs font-semibold uppercase tracking-wider text-text-secondary">Meteorological Conditions</span>
              <button
                type="button"
                onClick={handleFetchWeather}
                disabled={weatherLoading}
                className="bg-accent/15 hover:bg-accent/25 border border-accent/20 text-accent text-[10px] px-3 py-1.5 rounded uppercase font-semibold tracking-wider flex items-center gap-1.5 transition-all disabled:opacity-50"
              >
                {weatherLoading ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <span className="material-symbols-outlined text-[14px]">cloudy</span>
                )}
                <span>{weatherLoading ? "Fetching..." : "Fetch Real-Time Weather"}</span>
              </button>
            </div>

            {weatherError && (
              <div className="bg-severity-high/15 border border-severity-high/30 text-severity-high text-[10px] px-3 py-2 rounded font-mono uppercase">
                {weatherError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] text-text-secondary uppercase mb-1">Wind Speed (m/s)</label>
                <input
                  type="number"
                  value={store.weather.windSpeedMs}
                  onChange={(e) => store.setWeatherField("windSpeedMs", Number(e.target.value))}
                  className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary font-mono focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-[10px] text-text-secondary uppercase mb-1">Wind Direction (degrees from N)</label>
                <input
                  type="number"
                  value={store.weather.windDirectionDeg}
                  onChange={(e) => store.setWeatherField("windDirectionDeg", Number(e.target.value))}
                  className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary font-mono focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-[10px] text-text-secondary uppercase mb-1">Atmospheric Stability Class</label>
                <select
                  value={store.weather.stability}
                  onChange={(e) => store.setWeatherField("stability", e.target.value)}
                  className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
                >
                  <option value="A">A — Very Unstable</option>
                  <option value="B">B — Unstable</option>
                  <option value="C">C — Slightly Unstable</option>
                  <option value="D">D — Neutral (Standard)</option>
                  <option value="E">E — Slightly Stable</option>
                  <option value="F">F — Stable</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-text-secondary uppercase mb-1">Ambient Temperature (°C)</label>
                <input
                  type="number"
                  value={store.weather.temperatureC}
                  onChange={(e) => store.setWeatherField("temperatureC", Number(e.target.value))}
                  className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary font-mono focus:outline-none focus:border-accent"
                />
              </div>
            </div>
          </div>
        );
      case 8:
        return (
          <div className="space-y-4">
            <span className="block text-xs font-semibold uppercase tracking-wider text-text-secondary">Assumptions & Criteria Review</span>
            <div className="bg-base border border-border rounded p-4 space-y-3 text-xs font-mono">
              <div className="flex justify-between border-b border-border/40 pb-2">
                <span className="text-text-secondary">Radiative Fraction:</span>
                <span className="text-text-primary">{referenceThresholds.radiativeFraction} ( TNO fireball standard )</span>
              </div>
              <div className="flex justify-between border-b border-border/40 pb-2">
                <span className="text-text-secondary">Explosion Yield:</span>
                <span className="text-text-primary">{referenceThresholds.explosionYieldFactor * 100}% of flashing mass</span>
              </div>
              <div className="flex justify-between border-b border-border/40 pb-2">
                <span className="text-text-secondary">Thermal Radiation thresholds:</span>
                <span className="text-text-primary">Lethal &gt; {referenceThresholds.thermalKwM2.extreme} kW/m² / Pain &gt; {referenceThresholds.thermalKwM2.moderate} kW/m²</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-secondary">Overpressure thresholds:</span>
                <span className="text-text-primary">Extreme &gt; {referenceThresholds.blastKpa.extreme} kPa / High &gt; {referenceThresholds.blastKpa.high} kPa</span>
              </div>
            </div>
            <p className="text-text-secondary text-[11px] leading-relaxed italic">
              These screening thresholds match international process safety conventions and are grounded in deterministic calculations.
            </p>
          </div>
        );
      case 9:
        return (
          <div className="space-y-4">
            <span className="block text-xs font-semibold uppercase tracking-wider text-text-secondary">Run Threat Modeling</span>
            <div className="space-y-4">
              <div>
                <label className="block text-[10px] text-text-secondary uppercase mb-1">Scenario Labeled Name (Optional)</label>
                <input
                  type="text"
                  placeholder="E.g., Horton Sphere BLEVE Case A"
                  value={store.name}
                  onChange={(e) => store.setField("name", e.target.value)}
                  className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
                />
              </div>

              <div className="bg-[#122131] border border-border rounded-md p-4 text-xs space-y-2">
                <div className="flex justify-between font-semibold">
                  <span className="text-text-secondary">Refinery Facility:</span>
                  <span className="text-text-primary">{facilities?.find((f) => f.id === store.facilityId)?.name}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span className="text-text-secondary">Hazardous Asset:</span>
                  <span className="text-text-primary">{selectedAsset?.name}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span className="text-text-secondary">Chemical Type:</span>
                  <span className="text-text-primary">{store.materialName} ({formatNumber(store.inventoryKg, 0)} kg)</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span className="text-text-secondary">Scenario Model:</span>
                  <span className="text-accent uppercase font-mono">{store.scenarioType.replace(/_/g, " ")}</span>
                </div>
              </div>
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="px-8 py-6 w-full max-w-3xl mx-auto flex flex-col gap-6">
      {/* Header */}
      <div>
        <h1 className="font-display text-2xl font-bold uppercase tracking-wider text-text-primary m-0">Consequence Modeling Lab</h1>
        <p className="text-text-secondary text-xs mt-1">Configure and execute deterministic simulation profiles</p>
      </div>

      {/* Stepper HUD */}
      <div className="grid grid-cols-9 gap-1.5 border-b border-border pb-4">
        {STEPS.map((label, idx) => {
          const stepNum = idx + 1;
          const isCompleted = store.currentStep > stepNum;
          const isCurrent = store.currentStep === stepNum;
          return (
            <div key={label} className="flex flex-col items-center">
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold font-mono transition-all ${
                isCompleted ? "bg-accent text-base" :
                isCurrent ? "border-2 border-accent text-accent" :
                "border border-border text-text-secondary"
              }`}>
                {stepNum}
              </div>
              <span className="text-[8px] text-text-secondary truncate w-full text-center mt-1 uppercase font-semibold tracking-wider max-w-[64px]">{label}</span>
            </div>
          );
        })}
      </div>

      {/* Step Container */}
      <div className="bg-surface border border-border p-8 rounded-lg shadow-lg">
        {errorMsg && (
          <div className="bg-severity-extreme/10 border border-severity-extreme text-severity-extreme text-xs px-4 py-3 rounded mb-6 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {renderStepContent()}

        {/* Action Controls */}
        <div className="flex justify-between mt-8 pt-6 border-t border-border/50">
          <button
            type="button"
            onClick={prevStep}
            disabled={store.currentStep === 1 || submitting}
            className="flex items-center gap-2 border border-border hover:bg-base text-text-secondary hover:text-text-primary px-4 py-2 rounded text-xs font-semibold uppercase tracking-wider transition-colors disabled:opacity-50"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>

          {store.currentStep === STEPS.length ? (
            <button
              type="button"
              disabled={submitting}
              onClick={handleRun}
              className="flex items-center gap-2 bg-accent hover:bg-accent/80 text-base font-semibold uppercase tracking-wider px-6 py-2.5 rounded transition-all text-xs"
            >
              {submitting ? "Processing simulation..." : "RUN MODELING"}
            </button>
          ) : (
            <button
              type="button"
              onClick={nextStep}
              className="flex items-center gap-2 bg-accent hover:bg-accent/80 text-base font-semibold uppercase tracking-wider px-5 py-2 rounded text-xs transition-colors"
            >
              Continue
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
