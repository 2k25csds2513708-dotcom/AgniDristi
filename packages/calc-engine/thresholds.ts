export const referenceThresholds = {
  thermalKwM2: { extreme: 37.5, high: 12.5, moderate: 4.0, low: 1.6 },
  blastKpa: { extreme: 55, high: 20, moderate: 7, low: 2 },
  dispersionPctLfl: { extreme: 100, high: 60, moderate: 50, low: 10 },
  radiativeFraction: 0.25,
  atmosphericTransmissivity: 1.0,
  explosionYieldFactor: 0.04,
  flashFraction: 0.3,
  tntSpecificEnergyKjKg: 4500,
  fireballSepKwM2: 270,
  poolDepthBundedM: 0.05,
  poolDepthUnbundedM: 0.02,
  jetDischargeCoefficient: 0.8,
};

export const scaledDistanceOverpressureTableKpa: [z: number, ps: number][] = [
  [0.5, 200], [1, 90], [2, 35], [3, 20], [5, 10], [8, 5], [10, 3.5], [15, 2], [20, 1.4], [30, 0.9],
];

export function interpolateOverpressure(z: number): number {
  const table = scaledDistanceOverpressureTableKpa;
  if (z <= table[0][0]) return table[0][1];
  if (z >= table[table.length - 1][0]) return table[table.length - 1][1];
  for (let i = 0; i < table.length - 1; i++) {
    const [z1, p1] = table[i], [z2, p2] = table[i + 1];
    if (z >= z1 && z <= z2) {
      const t = (Math.log(z) - Math.log(z1)) / (Math.log(z2) - Math.log(z1));
      return Math.exp(Math.log(p1) + t * (Math.log(p2) - Math.log(p1)));
    }
  }
  return table[table.length - 1][1];
}
