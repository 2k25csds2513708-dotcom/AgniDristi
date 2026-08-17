import test from "node:test";
import assert from "node:assert";
import { runSimulation } from "./index";
import { lookupMaterial } from "./materials";
import type { ScenarioInput } from "./types";

const mockBaseInput = (inventoryKg: number, windSpeedMs = 3.0): ScenarioInput => ({
  scenarioType: "bleve_fireball",
  assetType: "lpg_horton_sphere",
  material: lookupMaterial("LPG"),
  inventoryKg,
  vesselPressureKpa: 500,
  vesselTemperatureC: 25,
  releaseDiameterMm: 25,
  poolAreaM2: 50,
  weather: {
    windSpeedMs,
    windDirectionDeg: 90,
    temperatureC: 25,
    stability: "D",
    pressureKpa: 101.3,
  },
  sourceLocation: { lat: 19.076, lng: 72.8777 },
});

test("Consequence Engine - BLEVE fireball monotonicity", () => {
  const simLow = runSimulation(mockBaseInput(1000));
  const simHigh = runSimulation(mockBaseInput(5000));

  assert.ok(simLow.thermal && simHigh.thermal);
  // Compare high severity zone distances
  const distLow = simLow.thermal!.find(z => z.severity === "extreme")!.distanceM;
  const distHigh = simHigh.thermal!.find(z => z.severity === "extreme")!.distanceM;

  assert.ok(distHigh > distLow, "Increasing inventory mass must increase BLEVE fireball radius");
});

test("Consequence Engine - Vapor Cloud Explosion monotonicity", () => {
  const inputLow = { ...mockBaseInput(1000), scenarioType: "vapor_cloud_explosion" as const };
  const inputHigh = { ...mockBaseInput(5000), scenarioType: "vapor_cloud_explosion" as const };

  const simLow = runSimulation(inputLow);
  const simHigh = runSimulation(inputHigh);

  assert.ok(simLow.blast && simHigh.blast);
  const distLow = simLow.blast!.find(z => z.severity === "extreme")!.distanceM;
  const distHigh = simHigh.blast!.find(z => z.severity === "extreme")!.distanceM;

  assert.ok(distHigh > distLow, "Increasing inventory mass must increase explosion overpressure radius");
});

test("Consequence Engine - Plume dispersion wind speed monotonicity", () => {
  const inputLowWind = { ...mockBaseInput(2000, 2.0), scenarioType: "flash_fire" as const };
  const inputHighWind = { ...mockBaseInput(2000, 10.0), scenarioType: "flash_fire" as const };

  const simLowWind = runSimulation(inputLowWind);
  const simHighWind = runSimulation(inputHighWind);

  assert.ok(simLowWind.dispersion && simHighWind.dispersion);
  const distLowWind = simLowWind.dispersion!.find(z => z.severity === "high")!.distanceM;
  const distHighWind = simHighWind.dispersion!.find(z => z.severity === "high")!.distanceM;

  assert.ok(distHighWind < distLowWind, "Higher wind speed must result in a shorter dispersion plume distance due to dilution");
});

test("Consequence Engine - Determinism", () => {
  const input1 = mockBaseInput(3000);
  const input2 = mockBaseInput(3000);

  const res1 = runSimulation(input1);
  const res2 = runSimulation(input2);

  assert.deepStrictEqual(res1, res2, "Consequence engine must be deterministic for identical inputs");
});
