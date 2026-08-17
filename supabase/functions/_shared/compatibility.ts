import type { ScenarioType, AssetType } from "./calc-engine/types.ts";

export function isCompatible(scenarioType: ScenarioType, assetType: AssetType): boolean {
  switch (scenarioType) {
    case "bleve_fireball":
      return assetType === "lpg_horton_sphere" || assetType === "lpg_bullet" || assetType === "storage_tank";
    case "pool_fire":
      return assetType === "storage_tank" || assetType === "pipeline_segment" || assetType === "processing_unit";
    case "jet_fire":
      return assetType === "lpg_horton_sphere" || assetType === "lpg_bullet" || assetType === "pipeline_segment" || assetType === "processing_unit";
    case "vapor_cloud_explosion":
    case "flash_fire":
      return true;
    default:
      return false;
  }
}
