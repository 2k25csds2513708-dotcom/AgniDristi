import { referenceThresholds as R } from "./thresholds";
import type { ScenarioInput, HazardZoneResult, Severity } from "./types";

const PASQUILL_GIFFORD: Record<string, { ay: number; by: number; az: number; bz: number }> = {
  A: { ay: 0.22, by: 0.894, az: 0.20, bz: 0.941 }, B: { ay: 0.16, by: 0.894, az: 0.12, bz: 0.941 },
  C: { ay: 0.11, by: 0.894, az: 0.08, bz: 0.941 }, D: { ay: 0.08, by: 0.894, az: 0.06, bz: 0.895 },
  E: { ay: 0.06, by: 0.894, az: 0.03, bz: 0.895 }, F: { ay: 0.04, by: 0.894, az: 0.016, bz: 0.895 },
};

export function calculateDispersionZones(input: ScenarioInput): HazardZoneResult[] {
  if (input.scenarioType !== "vapor_cloud_explosion" && input.scenarioType !== "flash_fire") return [];

  const stabKey = (input.weather.stability?.toUpperCase() || "D");
  const coef = PASQUILL_GIFFORD[stabKey] || PASQUILL_GIFFORD.D;
  const Q = input.inventoryKg * 0.05;
  const u = Math.max(input.weather.windSpeedMs, 0.5);
  const lflKgM3 = (input.material.lflVolPct / 100) * (input.material.molecularWeightGMol / 24.05);

  const thresholds = R.dispersionPctLfl;
  const zones: HazardZoneResult[] = [];
  for (const [severity, pct] of Object.entries(thresholds) as [Severity, number][]) {
    const targetC = lflKgM3 * (pct / 100);
    let lo = 1, hi = 5000;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const sy = coef.ay * mid ** coef.by, sz = coef.az * mid ** coef.bz;
      const c = Q / (Math.PI * u * sy * sz);
      if (c > targetC) lo = mid; else hi = mid;
    }
    const distanceM = (lo + hi) / 2;
    zones.push({ zoneType: "dispersion", severity, thresholdValue: pct, thresholdUnit: "% LFL",
      distanceM, areaM2: Math.PI * distanceM * (distanceM * 0.3), polygon: null as any,
      label: `${severity.toUpperCase()} — ${pct}% LFL (prototype approximation)` });
  }
  return zones.sort((a, b) => b.distanceM - a.distanceM);
}
