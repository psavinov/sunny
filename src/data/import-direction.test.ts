import { describe, expect, it } from 'vitest';
import { createChannel, createInstallation } from '../domain/factory';
import { DEFAULT_PROFILE, type NormProfile } from '../domain/norms';
import { evaluatePoint, prepare, runTask } from '../engine';
import { buildReport } from '../report/model';
import { sampleProject } from '../../tests/fixtures';
import { feederLossDbPerM } from './feeders';
import { importMsi } from './msi';
import feeders from './seed/feeders.json';

it('an antenna with electrical down-tilt still points down after import', () => {
  const row = (peak: number) =>
    Array.from(
      { length: 360 },
      (_, i) => `${i} ${Math.min(40, Math.abs(((i - peak + 540) % 360) - 180))}`,
    ).join('\n');
  const { antenna } = importMsi(
    `NAME T\nGAIN 15 dBi\nHORIZONTAL 360\n${row(0)}\nVERTICAL 360\n${row(10)}`,
  );
  const p = prepare(
    [createInstallation({ antenna, heightM: 30, channels: [createChannel()] })],
    DEFAULT_PROFILE,
  );
  const below = evaluatePoint(p, 0, 50, 30 - 50 * Math.tan(Math.PI / 18)).ratio;
  const above = evaluatePoint(p, 0, 50, 30 + 50 * Math.tan(Math.PI / 18)).ratio;
  expect(below / above).toBeGreaterThan(50);
});

it('predicts published attenuation at frequencies left out of the fit', () => {
  let worst = 0;
  for (const c of feeders.confirmed)
    for (const p of c.points.filter((q) => q.frequencyMHz >= 100 && q.frequencyMHz <= 2500))
      worst = Math.max(
        worst,
        Math.abs(
          (feederLossDbPerM(
            c.points.filter((q) => q !== p),
            p.frequencyMHz,
          )! *
            100) /
            p.dbPer100M -
            1,
        ),
      );
  expect(worst).toBeLessThan(0.02);
});

describe('norm profile', () => {
  it('one change alters both the result and the printed text', () => {
    const profile: NormProfile = structuredClone(DEFAULT_PROFILE);
    profile.bands[4]!.limit = { quantity: 'S', limitUwPerCm2: 20 };
    const project = sampleProject();
    project.installations.splice(1);
    const input = {
      installations: project.installations,
      controlPoints: project.controlPoints,
      accuracyM: 1,
    };
    const a = runTask({ ...input, profile: DEFAULT_PROFILE }, { kind: 'report' });
    const b = runTask({ ...input, profile }, { kind: 'report' });
    expect(b.zones.groundMax.ratio).toBeCloseTo(a.zones.groundMax.ratio / 2, 9);
    const make = () =>
      buildReport({ project, analysis: b, profile, language: 'en', year: 2026, map: null });
    expect(JSON.stringify(make())).toContain('- 20 µW/cm² in the frequency range');
    expect(make()).toEqual(make());
  });
});
