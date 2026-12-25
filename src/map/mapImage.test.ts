import { expect, it, vi } from 'vitest';
vi.mock('maplibre-gl', () => ({ Map: class {}, setWorkerUrl() {} }));
it('scale bar is round and fits', async () => {
  const { scaleBar } = await import('./mapImage');
  expect([500, 1000, 2000, 25000].map((s) => scaleBar(s))).toEqual([
    { metres: 20, mm: 40 },
    { metres: 20, mm: 20 },
    { metres: 50, mm: 25 },
    { metres: 1000, mm: 40 },
  ]);
});
