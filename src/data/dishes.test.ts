import { expect, it } from 'vitest';
import { antennaModelSchema } from '../domain/schema';
import { canEstimateGain, estimateDirectivityDbi } from '../engine';
import { isBuiltIn } from './catalogue';
import { loadDishes } from './dishes';

it('has valid dishes with a source, and nothing under the same id', async () => {
  const all = await loadDishes();
  expect(all.length).toBeGreaterThan(1000);
  expect(new Set(all.map((a) => a.id)).size).toBe(all.length);
  for (const a of all) {
    expect(antennaModelSchema.safeParse(a).success, a.name).toBe(true);
    expect(isBuiltIn(a.id)).toBe(true);
    expect(a.provenance).toMatchObject({ status: 'unconfirmed' });
    expect(a.horizontalPattern[0]).toBe(1);
    expect(a.horizontalPattern[90]).toBe(a.horizontalPattern[270]);
  }
});
it('keeps the values of the register for a common dish', async () => {
  const a = (await loadDishes()).find((x) => x.name.startsWith('VHLPX4-11W '))!;
  expect(a).toMatchObject({ manufacturer: 'Andrew', gainDbi: 40.8, largestDimensionM: 1.2 });
  expect(a.name).toBe('VHLPX4-11W (10.7-11.5 GHz)');
  expect(a.horizontalPattern[180]).toBeCloseTo(10 ** (-70 / 20), 9);
});
it('warns about a gain that does not fit the pattern only for a few wide dishes', async () => {
  const doubtful = (await loadDishes()).filter(
    (a) => canEstimateGain(a) && a.gainDbi - estimateDirectivityDbi(a) > 4,
  );
  expect(doubtful.length).toBeLessThan(5);
});
