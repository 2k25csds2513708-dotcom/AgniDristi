import { MaterialProperties } from "./types";

export const materials: MaterialProperties[] = [
  {
    name: "LPG",
    heatOfCombustionKjKg: 46000,
    lflVolPct: 2.1,
    molecularWeightGMol: 44.1,
    burningRateFluxKgM2S: 0.08,
    densityKgM3: 540,
  },
  {
    name: "Propane",
    heatOfCombustionKjKg: 46350,
    lflVolPct: 2.1,
    molecularWeightGMol: 44.1,
    burningRateFluxKgM2S: 0.08,
    densityKgM3: 500,
  },
  {
    name: "Methane",
    heatOfCombustionKjKg: 50000,
    lflVolPct: 5.0,
    molecularWeightGMol: 16.04,
    burningRateFluxKgM2S: 0.06,
    densityKgM3: 422,
  },
  {
    name: "Hydrogen",
    heatOfCombustionKjKg: 120000,
    lflVolPct: 4.0,
    molecularWeightGMol: 2.016,
    burningRateFluxKgM2S: 0.05,
    densityKgM3: 70,
  },
  {
    name: "Crude Oil",
    heatOfCombustionKjKg: 42000,
    lflVolPct: 1.0,
    molecularWeightGMol: 100.0,
    burningRateFluxKgM2S: 0.04,
    densityKgM3: 850,
  },
];

export function lookupMaterial(name: string): MaterialProperties {
  if (!name) return materials[0];
  const clean = name.trim().toLowerCase();
  const match = materials.find((m) => {
    const mName = m.name.toLowerCase();
    return mName === clean || clean.includes(mName) || mName.includes(clean);
  });
  return match || materials[0];
}
