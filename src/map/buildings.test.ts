import { describe, expect, it, vi } from 'vitest';
import { overpassAnswer } from '../../tests/buildings';
import { BusyError, coversZone, findBuildings, joinRings } from './buildings';
import { metresPerDegree } from './geo';

const centre = { latitude: 55.75, longitude: 37.62 };
const reply = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
const load = (f: typeof fetch) => findBuildings(centre, 99.2, f, 0);
const line = (...p: [number, number][]) => p.map(([lon, lat]) => ({ lat, lon }));

describe('buildings from Overpass', () => {
  it('sends only the place and the radius', async () => {
    const f = reply({ elements: [] });
    await load(f);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://overpass-api.de/api/interpreter');
    const query = (init!.body as URLSearchParams).get('data')!;
    expect(query).toContain('way["building"](around:100,55.750000,37.620000)');
  });
  it('reads names and heights, and estimates from storeys', async () => {
    const [shed, flats, unknown] = await load(reply(overpassAnswer()));
    expect(shed).toMatchObject({ id: 'way/1', name: 'Shed', heightM: 4, heightSource: 'osm' });
    expect(flats).toMatchObject({ name: 'Main, 5', heightM: 30, heightSource: 'levels' });
    expect(unknown).toMatchObject({ name: '', heightM: null });
    expect(shed!.outlines[0]).toHaveLength(4);
  });
  it.each([
    ['12,5', 12.5],
    ['12 m', 12],
    ["40'", null],
    ['0', null],
    ['high', null],
  ])('height "%s" is %s', async (height, expected) => {
    const answer = overpassAnswer();
    answer.elements[0]!.tags.height = height;
    expect((await load(reply(answer)))[0]!.heightM).toBe(expected);
  });
  it('joins the outer parts of a multipolygon and skips courtyards and broken data', async () => {
    const elements = [
      {
        type: 'relation',
        id: 7,
        tags: { building: 'yes', type: 'multipolygon' },
        members: [
          { type: 'way', role: 'outer', geometry: line([0, 0], [1, 0], [1, 1]) },
          { type: 'way', role: 'inner', geometry: line([0.4, 0.4], [0.5, 0.4], [0.5, 0.5]) },
          { type: 'way', role: 'outer', geometry: line([0, 0], [0, 1], [1, 1]) },
        ],
      },
      { type: 'way', id: 8, tags: { building: 'no' }, geometry: line([0, 0], [1, 0], [1, 1]) },
      { type: 'way', id: 9, tags: { building: 'yes' }, geometry: line([0, 0], [1, 0]) },
      { type: 'node', id: 10 },
    ];
    const found = await load(reply({ elements }));
    expect(found).toHaveLength(1);
    expect(found[0]!.outlines).toEqual([
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    ]);
  });
  it('an outline that cannot be closed stays as it is', () =>
    expect(
      joinRings([
        [
          [0, 0],
          [1, 0],
          [1, 1],
        ],
        [[5, 5]],
      ]),
    ).toHaveLength(1));

  it('repeats while the server is busy, then gives up', async () => {
    const f = reply({ elements: [] });
    f.mockResolvedValueOnce(new Response('', { status: 502 }));
    expect(await load(f)).toEqual([]);
    expect(f).toHaveBeenCalledTimes(2);
    const busy = reply('', 429);
    await expect(load(busy)).rejects.toThrow(BusyError);
    expect(busy).toHaveBeenCalledTimes(3);
  });
  it('does not accept an answer that was cut off, and does not repeat a refusal', async () => {
    const cut = reply({ elements: [], remark: 'runtime error: Query timed out' });
    await expect(load(cut)).rejects.toThrow(BusyError);
    const refused = reply('', 406);
    await expect(load(refused)).rejects.toThrow('HTTP 406');
    expect(refused).toHaveBeenCalledTimes(1);
  });
});

it('knows when the loaded buildings do not cover the zone', () => {
  const search = { ...centre, radiusM: 100, loadedOn: '' };
  expect(coversZone(search, centre, 100)).toBe(true);
  expect(coversZone(search, centre, 101)).toBe(false);
  const moved = { ...centre, latitude: 55.75 + 20 / metresPerDegree(55.75).lat };
  expect(coversZone(search, moved, 79)).toBe(true);
  expect(coversZone(search, moved, 81)).toBe(false);
  expect(coversZone(search, null, 1)).toBe(false);
});
