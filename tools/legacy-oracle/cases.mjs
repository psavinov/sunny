/** Pattern of 360 values with 4 decimals; `skew` makes it asymmetric, so that mirroring is noticed. */
export const beam = (width, skew = 0) =>
  Array.from({ length: 360 }, (_, i) => {
    const d = i > 180 ? i - 360 : i;
    const v = Math.min(1, Math.max(0.01, Math.exp(-((d / width) ** 2)) * (1 - (skew * d) / 360)));
    return Math.round(v * 1e4) / 1e4;
  });

const channel = (frequency, power, modulation = 'GMSK', state = true) => ({
  frequency,
  power,
  modulation,
  state,
});
const panel = {
  distance: 4,
  antAngle: 35,
  radAngle: 120,
  placeAngle: 0,
  height: 30,
  gainDbi: 17,
  vswr: 1.4,
  feederLoss: 0.04,
  feederLength: 35,
  combinerLoss: 0.5,
  jumperCount: 2,
  jumperLoss: 0.1,
  additionalLoss: 0.2,
  horizontal: [40, 0.3],
  vertical: [8, 0.2],
  channels: [channel(950, 40), channel(101, 25, 'FM')],
};
const mast = {
  ...panel,
  distance: 2,
  antAngle: 200,
  radAngle: 310,
  height: 24,
  gainDbi: 10.8,
  vswr: 1,
  feederLoss: 0,
  jumperCount: 0,
  combinerLoss: 0,
  additionalLoss: 0,
  horizontal: [60, 0],
  vertical: [20, 0],
  channels: [channel(0.2, 900, 'AM'), channel(1.5, 500, 'AM'), channel(15, 300, 'AM')],
};
const points = [
  [40, 10, 2],
  [-35, 60, 28],
  [12, -80, 45],
  [-90, -20, 10],
  [3, 3, 31],
  [100, 0, 24],
];
const sets = (DHA, CHU, DVA = 0, CVU = 0) => ({ DHA, CHU, DVA, CVU });
const tilted = (placeAngle, ...list) => list.map((a) => ({ ...a, placeAngle }));

export const cases = [
  ...[0, 1].flatMap((DHA) =>
    [0, 1, 2, 3].map((CHU) => ({
      name: `level ${DHA}${CHU}`,
      sets: sets(DHA, CHU),
      antennas: [panel, mast],
      points,
    })),
  ),
  ...[0, 1].map((DHA) => ({
    name: `tilt ${DHA}`,
    sets: sets(DHA, 1),
    antennas: tilted(-10, panel, mast),
    points,
  })),
  { name: 'tilt clockwise', sets: sets(0, 1, 1), antennas: tilted(10, panel, mast), points },
  {
    name: 'tv',
    sets: sets(0, 1),
    antennas: [{ ...panel, channels: [channel(100, 40, '#TV')] }],
    points,
  },
  {
    name: 'second channel off',
    sets: sets(0, 1),
    antennas: [{ ...panel, channels: [channel(950, 40), channel(960, 20, 'GMSK', false)] }],
    points,
  },
];
