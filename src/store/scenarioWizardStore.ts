import { create } from "zustand";
import { ScenarioType, AssetType, StabilityClass } from "../../packages/calc-engine/types";

interface WizardState {
  facilityId: string;
  assetId: string;
  currentStep: number;
  name: string;
  scenarioType: ScenarioType;
  assetType: AssetType;
  inventoryKg: number;
  vesselPressureKpa: number;
  vesselTemperatureC: number;
  releaseDiameterMm: number;
  poolAreaM2: number;
  materialName: string;
  weather: {
    windSpeedMs: number;
    windDirectionDeg: number;
    temperatureC: number;
    stability: StabilityClass;
    pressureKpa: number;
  };
  setField: (key: string, value: any) => void;
  setWeatherField: (key: string, value: any) => void;
  loadPreset: (preset: Partial<WizardState>) => void;
  resetWizard: () => void;
}

const initialWeather = {
  windSpeedMs: 3.0,
  windDirectionDeg: 90,
  temperatureC: 25,
  stability: "D" as StabilityClass,
  pressureKpa: 101.3,
};

export const useScenarioWizardStore = create<WizardState>((set) => ({
  facilityId: "",
  assetId: "",
  currentStep: 1,
  name: "",
  scenarioType: "bleve_fireball",
  assetType: "lpg_horton_sphere",
  inventoryKg: 5000,
  vesselPressureKpa: 500,
  vesselTemperatureC: 25,
  releaseDiameterMm: 25,
  poolAreaM2: 50,
  materialName: "LPG",
  weather: { ...initialWeather },

  setField: (key, value) =>
    set((state) => {
      if ((state as any)[key] === value) return state;
      return { ...state, [key]: value };
    }),
  setWeatherField: (key, value) =>
    set((state) => {
      if ((state.weather as any)[key] === value) return state;
      return {
        ...state,
        weather: { ...state.weather, [key]: value },
      };
    }),
  loadPreset: (preset) =>
    set((state) => ({
      ...state,
      ...preset,
      weather: preset.weather ? { ...state.weather, ...preset.weather } : state.weather,
    })),
  resetWizard: () =>
    set({
      facilityId: "",
      assetId: "",
      currentStep: 1,
      name: "",
      scenarioType: "bleve_fireball",
      assetType: "lpg_horton_sphere",
      inventoryKg: 5000,
      vesselPressureKpa: 500,
      vesselTemperatureC: 25,
      releaseDiameterMm: 25,
      poolAreaM2: 50,
      materialName: "LPG",
      weather: { ...initialWeather },
    }),
}));
