import { calculateThermalZones } from "./thermal";
import { calculateBlastZones } from "./blast";
import { calculateDispersionZones } from "./dispersion";
import { classifyOverallRisk } from "./riskClassifier";
import { attachGeometry } from "./geometry";
import type { ScenarioInput, SimulationOutput } from "./types";

export function runSimulation(input: ScenarioInput): SimulationOutput {
  const thermalRaw = calculateThermalZones(input);
  const blastRaw = calculateBlastZones(input);
  const dispersionRaw = calculateDispersionZones(input);

  const thermal = thermalRaw.map((z) => attachGeometry(z, input.sourceLocation));
  const blast = blastRaw.map((z) => attachGeometry(z, input.sourceLocation));
  const dispersion = dispersionRaw.map((z) => attachGeometry(z, input.sourceLocation, input.weather.windDirectionDeg));

  const allZones = [...thermal, ...blast, ...dispersion];
  const severityOrder = { extreme: 3, high: 2, moderate: 1, low: 0 } as const;
  const maxZone = allZones.reduce<typeof allZones[number] | null>(
    (max, z) => (!max || severityOrder[z.severity] > severityOrder[max.severity] ? z : max),
    null
  );

  return {
    thermal: thermal.length ? thermal : null,
    blast: blast.length ? blast : null,
    dispersion: dispersion.length ? dispersion : null,
    overallRisk: classifyOverallRisk({
      maxZoneSeverity: maxZone?.severity ?? null,
      intersectsPopulationOrInfra: false,
    }),
    disclaimer: "Prototype consequence estimate. Not a certified safety assessment. For hackathon demonstration only.",
  };
}

export * from "./types";
export * from "./thresholds";
export * from "./validation";
export * from "./materials";
export * from "./riskClassifier";
export * from "./thermal";
export * from "./blast";
export * from "./dispersion";
export * from "./geometry";
