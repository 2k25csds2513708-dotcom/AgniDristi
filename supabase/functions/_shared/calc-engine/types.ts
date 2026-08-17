export type ScenarioType = "bleve_fireball" | "pool_fire" | "jet_fire" | "vapor_cloud_explosion" | "flash_fire";
export type AssetType = "lpg_horton_sphere" | "lpg_bullet" | "storage_tank" | "pipeline_segment" | "processing_unit";
export type StabilityClass = "A" | "B" | "C" | "D" | "E" | "F";
export type Severity = "extreme" | "high" | "moderate" | "low";

export interface MaterialProperties {
  name: string;
  heatOfCombustionKjKg: number;
  lflVolPct: number;
  molecularWeightGMol: number;
  burningRateFluxKgM2S: number;
  densityKgM3: number;
}

export interface ScenarioInput {
  scenarioType: ScenarioType;
  assetType: AssetType;
  material: MaterialProperties;
  inventoryKg: number;
  vesselPressureKpa?: number;
  vesselTemperatureC?: number;
  releaseDiameterMm?: number;
  poolAreaM2?: number;
  weather: {
    windSpeedMs: number;
    windDirectionDeg: number;
    temperatureC: number;
    stability: StabilityClass;
    pressureKpa: number;
  };
  sourceLocation: { lat: number; lng: number };
}

export interface HazardZoneResult {
  zoneType: "thermal" | "blast" | "dispersion";
  severity: Severity;
  thresholdValue: number;
  thresholdUnit: string;
  distanceM: number;
  areaM2: number;
  polygon: GeoJSON.Polygon;
  label: string;
}

export interface SimulationOutput {
  thermal: HazardZoneResult[] | null;
  blast: HazardZoneResult[] | null;
  dispersion: HazardZoneResult[] | null;
  overallRisk: Severity;
  disclaimer: string;
}
