import { referenceThresholds as R } from "./thresholds";
import type { ScenarioInput, HazardZoneResult, Severity } from "./types";

function poolFireMassRate(input: ScenarioInput): number {
  const area = input.poolAreaM2 ??
    input.inventoryKg / input.material.densityKgM3 / R.poolDepthUnbundedM;
  return input.material.burningRateFluxKgM2S * area;
}

function jetFireMassRate(input: ScenarioInput): number {
  const Cd = R.jetDischargeCoefficient;
  const dM = (input.releaseDiameterMm ?? 25) / 1000;
  const A = Math.PI * (dM / 2) ** 2;
  const P = (input.vesselPressureKpa ?? 500) * 1000; // Pa
  const gamma = 1.15;
  const Rgas = 8314 / input.material.molecularWeightGMol;
  const T = (input.vesselTemperatureC ?? 25) + 273.15;
  return Cd * A * P * Math.sqrt((gamma / (Rgas * T)) * (2 / (gamma + 1)) ** ((gamma + 1) / (gamma - 1)));
}

export function calculateThermalZones(input: ScenarioInput): HazardZoneResult[] {
  const t = R.thermalKwM2;
  const zones: HazardZoneResult[] = [];

  if (input.scenarioType === "pool_fire" || input.scenarioType === "jet_fire") {
    const mdot = input.scenarioType === "pool_fire" ? poolFireMassRate(input) : jetFireMassRate(input);
    const numerator = R.atmosphericTransmissivity * R.radiativeFraction * mdot * input.material.heatOfCombustionKjKg;
    for (const [severity, threshold] of Object.entries(t) as [Severity, number][]) {
      const distanceM = Math.sqrt(numerator / (4 * Math.PI * threshold));
      if (Number.isFinite(distanceM) && distanceM > 0) {
        zones.push({ zoneType: "thermal", severity, thresholdValue: threshold, thresholdUnit: "kW/m²",
          distanceM, areaM2: Math.PI * distanceM ** 2, polygon: null as any, label: `${severity.toUpperCase()} — ${threshold} kW/m²` });
      }
    }
  }

  if (input.scenarioType === "bleve_fireball") {
    const M = input.inventoryKg;
    const Dmax = 5.8 * Math.cbrt(M);
    const Hc = 0.75 * Dmax;
    const sep = R.fireballSepKwM2;
    for (const [severity, threshold] of Object.entries(t) as [Severity, number][]) {
      const term = (sep * (Dmax / 2) ** 2 * R.atmosphericTransmissivity) / threshold;
      const xSq = term - Hc ** 2;
      if (xSq > 0) {
        const distanceM = Math.sqrt(xSq);
        zones.push({ zoneType: "thermal", severity, thresholdValue: threshold, thresholdUnit: "kW/m²",
          distanceM, areaM2: Math.PI * distanceM ** 2, polygon: null as any, label: `${severity.toUpperCase()} — ${threshold} kW/m² (fireball)` });
      }
    }
  }

  return zones.sort((a, b) => b.distanceM - a.distanceM);
}
