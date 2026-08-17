import { z } from "zod";

export const stabilityClassSchema = z.enum(["A", "B", "C", "D", "E", "F"]);
export const scenarioTypeSchema = z.enum(["bleve_fireball", "pool_fire", "jet_fire", "vapor_cloud_explosion", "flash_fire"]);
export const assetTypeSchema = z.enum(["lpg_horton_sphere", "lpg_bullet", "storage_tank", "pipeline_segment", "processing_unit"]);

export const materialSchema = z.object({
  name: z.string(),
  heatOfCombustionKjKg: z.number().positive(),
  lflVolPct: z.number().positive(),
  molecularWeightGMol: z.number().positive(),
  burningRateFluxKgM2S: z.number().positive(),
  densityKgM3: z.number().positive(),
});

export const weatherSchema = z.object({
  windSpeedMs: z.number().min(0).max(100),
  windDirectionDeg: z.number().min(0).max(360, "Wind direction must be between 0 and 360 degrees"),
  temperatureC: z.number().min(-50).max(100),
  stability: stabilityClassSchema,
  pressureKpa: z.number().positive(),
});

export const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const scenarioInputSchema = z.object({
  scenarioType: scenarioTypeSchema,
  assetType: assetTypeSchema,
  material: materialSchema,
  inventoryKg: z.number().positive("Inventory must be a positive number"),
  vesselPressureKpa: z.number().positive().optional(),
  vesselTemperatureC: z.number().optional(),
  releaseDiameterMm: z.number().positive().optional(),
  poolAreaM2: z.number().positive().optional(),
  weather: weatherSchema,
  sourceLocation: locationSchema,
});
