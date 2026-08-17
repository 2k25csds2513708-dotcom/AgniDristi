import { referenceThresholds as R, interpolateOverpressure } from "./thresholds";
import type { ScenarioInput, HazardZoneResult, Severity } from "./types";

export function calculateBlastZones(input: ScenarioInput): HazardZoneResult[] {
  if (input.scenarioType !== "vapor_cloud_explosion") return [];

  const mFlammable = input.inventoryKg * R.flashFraction;
  const wTnt = (R.explosionYieldFactor * mFlammable * input.material.heatOfCombustionKjKg) / R.tntSpecificEnergyKjKg;
  const cubeRootW = Math.cbrt(wTnt);

  const thresholds = R.blastKpa;
  const zones: HazardZoneResult[] = [];
  for (const [severity, thresholdKpa] of Object.entries(thresholds) as [Severity, number][]) {
    let lo = 0.1, hi = 50;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (interpolateOverpressure(mid) > thresholdKpa) lo = mid; else hi = mid;
    }
    const z = (lo + hi) / 2;
    const distanceM = z * cubeRootW;
    zones.push({ zoneType: "blast", severity, thresholdValue: thresholdKpa, thresholdUnit: "kPa",
      distanceM, areaM2: Math.PI * distanceM ** 2, polygon: null as any, label: `${severity.toUpperCase()} — ${thresholdKpa} kPa` });
  }
  return zones.sort((a, b) => b.distanceM - a.distanceM);
}
