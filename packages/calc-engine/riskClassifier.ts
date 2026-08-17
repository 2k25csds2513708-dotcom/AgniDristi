import type { Severity } from "./types";

export function classifyOverallRisk(args: {
  maxZoneSeverity: Severity | null;
  intersectsPopulationOrInfra: boolean;
}): Severity {
  const { maxZoneSeverity, intersectsPopulationOrInfra } = args;
  if (maxZoneSeverity === "extreme") return intersectsPopulationOrInfra ? "extreme" : "high";
  if (maxZoneSeverity === "high") return intersectsPopulationOrInfra ? "high" : "moderate";
  if (maxZoneSeverity === "moderate") return "moderate";
  return "low";
}
