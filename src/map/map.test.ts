import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { sampleProject } from '../../tests/fixtures';
import { DEFAULT_PROFILE } from '../domain/norms';
import {
  fromBeamwidth,
  mirror,
  normalize,
  omni,
  rotate,
  smooth,
  symmetric,
} from '../domain/patterns';
import { beamwidthDeg } from '../data/msi';
import { runTask } from '../engine';
import {
  chooseScale,
  lonLatToPolar,
  metresPerDegree,
  polarToLonLat,
  toLonLat,
  toXY,
  zoomForScale,
} from './geo';
import { addressAt, findAddress } from './geocode';
import { directionCollection, zoneCollection } from './layers';

const moscow = { latitude: 55.75, longitude: 37.62 };

describe('coordinates', () => {
  it('uses the WGS84 ellipsoid', () => {
    expect(metresPerDegree(0).lat).toBeCloseTo(110574, -1);
    expect(metresPerDegree(45).lat).toBeCloseTo(111132, -1);
    expect(metresPerDegree(60).lon).toBeCloseTo(55800, -1);
  });
  it('east is east and north is north', () => {
    expect(polarToLonLat(moscow, 1000, 90)[0]).toBeGreaterThan(moscow.longitude);
    expect(polarToLonLat(moscow, 1000, 0)[1]).toBeGreaterThan(moscow.latitude);
  });
  it('round-trips within 1 cm at 5 km', () =>
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 5000, noNaN: true }),
        fc.integer({ min: 0, max: 359 }),
        fc.integer({ min: -70, max: 70 }),
        fc.integer({ min: -180, max: 180 }),
        (d, a, latitude, longitude) => {
          const o = { latitude, longitude };
          expect(lonLatToPolar(o, polarToLonLat(o, d, a)).distanceM).toBeCloseTo(d, 1);
          const p = toXY(o, toLonLat(o, 300, -400));
          expect(Math.hypot(p.x - 300, p.y + 400)).toBeLessThan(0.01);
        },
      ),
    ));
  it('scale and zoom fit', () => {
    expect(2 ** zoomForScale(1, 0) * 512).toBeCloseTo(2 * Math.PI * 6378137, 0);
    expect(chooseScale(63, 140)).toBe(2000);
    expect(chooseScale(1e9, 140)).toBe(500000);
  });
});

describe('layers', () => {
  it('zones become closed polygons at the right place', () => {
    const p = sampleProject();
    const zones = runTask(
      { installations: p.installations, controlPoints: [], profile: DEFAULT_PROFILE, accuracyM: 1 },
      { kind: 'zones' },
    );
    const c = zoneCollection(moscow, zones);
    expect(c.features.map((f) => f.properties!['zone'])).toEqual(['restriction', 'protection']);
    const g = c.features[0]!.geometry;
    if (g.type !== 'MultiPolygon') throw new Error('type');
    for (const ring of g.coordinates.flat()) expect(ring[0]).toEqual(ring.at(-1));
    const far = Math.max(
      ...g.coordinates.flat(2).map((x) => lonLatToPolar(moscow, x as [number, number]).distanceM),
    );
    expect(far).toBeCloseTo(zones.restrictionZone.maxDistanceM, 0);
  });
  it('directions follow the azimuth of enabled antennas', () => {
    const p = sampleProject();
    p.installations[1]!.enabled = false;
    const c = directionCollection(moscow, p.installations, 50);
    expect(c.features).toHaveLength(1);
    const g = c.features[0]!.geometry;
    if (g.type !== 'LineString') throw new Error('type');
    expect(lonLatToPolar(moscow, g.coordinates[1] as [number, number]).azimuthDeg).toBeCloseTo(
      120,
      3,
    );
  });
});

describe('address search', () => {
  it('waits between requests, caches, and sends only the text and language', async () => {
    vi.useFakeTimers();
    const get = vi.fn(
      async (_u: unknown) =>
        new Response(JSON.stringify([{ display_name: 'A', lat: '1.5', lon: '2.5' }])),
    );
    const call = (q: string) => findAddress(q, 'ru', get as unknown as typeof fetch);
    expect(await call('  ')).toEqual([]);
    expect(await call('first')).toEqual([{ label: 'A', latitude: 1.5, longitude: 2.5 }]);
    const second = call('second');
    await vi.advanceTimersByTimeAsync(900);
    expect(get).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    await second;
    await call('first');
    expect(get).toHaveBeenCalledTimes(2);
    expect([...(get.mock.calls[0]![0] as URL).searchParams.keys()]).toEqual([
      'q',
      'limit',
      'accept-language',
      'format',
    ]);
    vi.useRealTimers();
  });
  it('reports a refused request', async () => {
    await expect(
      findAddress('x', 'en', (async () => new Response('', { status: 429 })) as typeof fetch),
    ).rejects.toThrow('429');
  });
});

describe('pattern operations', () => {
  it('do what their names say', () => {
    const p = Array.from({ length: 360 }, (_, i) => (i === 10 ? 0.5 : 0.1));
    expect(normalize(p)[10]).toBe(1);
    expect(normalize(Array(360).fill(0))[0]).toBe(0);
    expect(rotate(p, 5)[15]).toBe(0.5);
    expect(mirror(p)[350]).toBe(0.5);
    expect(symmetric(p)[10]).toBeCloseTo(0.3, 9);
    expect(smooth(p)[10]).toBeCloseTo(0.3, 9);
    expect(beamwidthDeg(fromBeamwidth(65))).toBeCloseTo(65, 0);
    expect(fromBeamwidth(0)).toEqual(omni());
  });
});

it('finds the address of a place, or none at sea', async () => {
  const urls: string[] = [];
  const answer = (body: unknown) =>
    (async (u: URL) => {
      urls.push(String(u));
      return Response.json(body);
    }) as unknown as typeof fetch;
  const p = { latitude: 55.75, longitude: 37.62 };
  expect(await addressAt(p, 'ru', answer({ display_name: 'A 1' }))).toBe('A 1');
  expect(await addressAt(p, 'ru', answer({ error: 'Unable to geocode' }))).toBeNull();
  expect(urls[0]).toContain('/reverse?lat=55.750000&lon=37.620000');
});
