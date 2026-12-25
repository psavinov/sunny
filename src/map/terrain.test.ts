import { describe, expect, it, vi } from 'vitest';
import { createProject } from '../domain/factory';
import { parseStored } from '../data/projectFile';
import { hasTerrain, inputOf } from '../state/results';
import { volumeCollection } from './layers';
import { heightOfPixel, loadTerrain, terrainReach, type Pixels } from './terrain';

const moscow = { latitude: 55.75, longitude: 37.62 };
const ok = () => Promise.resolve(new Response(new Blob(['x'])));
const encode = (h: number) => {
  const v = h + 32768;
  return [Math.floor(v / 256), Math.floor(v) % 256, Math.round((v % 1) * 256), 255];
};
const tile = (f: (i: number, j: number) => number, size = 512): Pixels => {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) data.set(encode(f(i, j)), (j * size + i) * 4);
  return { width: size, height: size, data };
};

describe('terrain', () => {
  it('decodes heights', () => {
    expect(heightOfPixel(128, 0, 0)).toBe(0);
    expect(heightOfPixel(128, 141, 128)).toBe(141.5);
    expect(heightOfPixel(127, 246, 0)).toBe(-10);
  });
  it('makes a grid with rows from south to north and asks for each tile once', async () => {
    const fetcher = vi.fn(ok);
    // Heights grow to the south in the picture, because its rows run from north to south.
    const t = await loadTerrain(moscow, 600, fetcher, () => Promise.resolve(tile((_i, j) => j)));
    expect(t).toMatchObject({ ...moscow, spacingM: 10, size: 121 });
    expect(t.heightsM).toHaveLength(121 ** 2);
    expect(terrainReach(t)).toBe(600);
    const column = Array.from({ length: 121 }, (_, j) => t.heightsM[j * 121 + 60]!);
    const drop = column[60]! - column[61]!;
    expect(drop).toBeCloseTo(10 / ((40075016.7 * Math.cos(0.97302)) / (512 * 4096)), 0);
    expect(t.baseM).toBe(column[60]);
    expect(fetcher.mock.calls.length).toBeLessThanOrEqual(4);
    expect(String((fetcher.mock.calls as unknown[][])[0]![0])).toMatch(
      /^https:\/\/tiles\.mapterhorn\.com\/12\/247[56]\/12[78]\d\.webp$/,
    );
  });
  it('joins two tiles without a step', async () => {
    const edge = { latitude: 0.0001, longitude: 0 };
    const t = await loadTerrain(edge, 100, ok, () => Promise.resolve(tile(() => 7)));
    expect(new Set(t.heightsM)).toEqual(new Set([7]));
  });
  it('refuses missing tiles and tiles of another size', async () => {
    const missing = () => Promise.resolve(new Response('', { status: 404 }));
    await expect(loadTerrain(moscow, 100, missing)).rejects.toThrow('HTTP 404');
    const small = () => Promise.resolve(tile(() => 0, 256));
    await expect(loadTerrain(moscow, 100, ok, small)).rejects.toThrow('tile size');
  });
  it('is stored with the project and used only for its own place', async () => {
    const terrain = await loadTerrain(moscow, 100, ok, () => Promise.resolve(tile(() => 150)));
    const p = createProject();
    p.site.position = moscow;
    p.terrain = { ...terrain, baseM: 148 };
    expect(parseStored(JSON.parse(JSON.stringify(p))).terrain).toEqual(p.terrain);
    expect(new Set(inputOf(p).terrain!.heightsM)).toEqual(new Set([2]));
    p.site.position = { ...moscow, latitude: 55.76 };
    expect(hasTerrain(p)).toBe(false);
    expect(inputOf(p).terrain).toBeUndefined();
  });
});

it('solid bodies keep the heights of the slabs and leave out unknown buildings', () => {
  const ring: [number, number][] = [
    [0, 0],
    [9, 0],
    [9, 9],
  ];
  const b = {
    id: 'a',
    name: '',
    outlines: [
      [
        [37, 55],
        [37.1, 55],
        [37.1, 55.1],
      ],
    ] as [number, number][][],
  };
  const v = volumeCollection(moscow, { slabs: [{ fromM: -3, toM: 2, polygons: [[ring]] }] }, [
    { ...b, heightM: 12, heightSource: 'osm' },
    { ...b, id: 'b', heightM: null, heightSource: 'osm' },
  ]);
  expect(v.zone.features[0]!.properties).toEqual({ base: 0, height: 2 });
  expect(v.buildings.features.map((f) => f.properties)).toEqual([{ height: 12 }]);
});
