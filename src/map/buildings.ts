import { z } from 'zod';
import type { Building, BuildingSearch } from '../domain/schema';
import { toXY, type LatLon } from './geo';

const node = z.object({ lat: z.number(), lon: z.number() });
const line = z.array(node.nullable());
const responseSchema = z.object({
  remark: z.string().optional(),
  elements: z.array(
    z.object({
      type: z.string(),
      id: z.number(),
      tags: z.record(z.string(), z.string()).default({}),
      geometry: line.optional(),
      members: z
        .array(z.object({ role: z.string().default(''), geometry: line.optional() }))
        .optional(),
    }),
  ),
});
type Element = z.infer<typeof responseSchema>['elements'][number];
type Coord = [number, number];

export class BusyError extends Error {}

/** A storey of an ordinary residential building. */
const STOREY_M = 3;
export const MAX_SEARCH_RADIUS_M = 1000;

const coords = (g: z.infer<typeof line> | undefined): Coord[] =>
  (g ?? []).flatMap((p): Coord[] => (p ? [[p.lon, p.lat]] : []));
const same = (a: Coord | undefined, b: Coord | undefined) =>
  a !== undefined && b !== undefined && a[0] === b[0] && a[1] === b[1];

/** Joins the outer lines of a multipolygon into closed rings. */
export function joinRings(lines: Coord[][]): Coord[][] {
  const rest = lines.filter((l) => l.length > 1).map((l) => [...l]);
  const rings: Coord[][] = [];
  while (rest.length > 0) {
    let ring = rest.shift()!;
    while (!same(ring[0], ring.at(-1))) {
      const i = rest.findIndex((l) => same(l[0], ring.at(-1)) || same(l.at(-1), ring.at(-1)));
      if (i < 0) break;
      const [next] = rest.splice(i, 1);
      ring = [...ring, ...(same(next![0], ring.at(-1)) ? next! : next!.reverse()).slice(1)];
    }
    rings.push(ring);
  }
  return rings;
}

const metres = (text: string | undefined): number | null => {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:m|м)?\s*$/.exec(text ?? '');
  const v = m ? Number(m[1]!.replace(',', '.')) : 0;
  return v > 0 && v < 1000 ? v : null;
};

function heightOf(tags: Record<string, string>): Pick<Building, 'heightM' | 'heightSource'> {
  const height = metres(tags['height']);
  if (height !== null) return { heightM: height, heightSource: 'osm' };
  const levels = metres(tags['building:levels']);
  if (levels === null) return { heightM: null, heightSource: 'osm' };
  const all = levels + (metres(tags['roof:levels']) ?? 0);
  return { heightM: Math.round(all * STOREY_M * 10) / 10, heightSource: 'levels' };
}

function toBuilding(e: Element): Building[] {
  const { tags } = e;
  if (!tags['building'] || tags['building'] === 'no') return [];
  const lines =
    e.type === 'relation'
      ? (e.members ?? []).filter((m) => m.role !== 'inner').map((m) => coords(m.geometry))
      : [coords(e.geometry)];
  const outlines = joinRings(lines)
    .map((r) => (same(r[0], r.at(-1)) ? r.slice(0, -1) : r))
    .filter((r) => r.length >= 3);
  if (outlines.length === 0) return [];
  const address = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(', ');
  const name = [address, tags['name']].filter(Boolean).join(' - ');
  return [{ id: `${e.type}/${e.id}`, name, outlines, ...heightOf(tags) }];
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Asks the public Overpass server for buildings. It is often busy and asks to repeat with growing pauses. */
export async function findBuildings(
  { latitude, longitude }: LatLon,
  radiusM: number,
  fetcher: typeof fetch = fetch,
  pauseMs = 3000,
): Promise<Building[]> {
  const around = `(around:${Math.ceil(radiusM)},${latitude.toFixed(6)},${longitude.toFixed(6)})`;
  const query = `[out:json][timeout:25];(way["building"]${around};relation["building"]["type"="multipolygon"]${around};);out geom;`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetcher('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: new URLSearchParams({ data: query }),
    });
    if (res.ok) {
      const data = responseSchema.parse(await res.json());
      // An answer cut off by a time or memory limit has status 200 and a remark.
      if (data.remark?.includes('error')) throw new BusyError(data.remark);
      return data.elements.flatMap(toBuilding);
    }
    if (res.status !== 429 && res.status < 500) throw new Error(`HTTP ${res.status}`);
    if (attempt === 2) throw new BusyError(`HTTP ${res.status}`);
    await wait(pauseMs * 2 ** attempt);
  }
}

/** False when the zone has grown or the centre has moved since the buildings were loaded. */
export function coversZone(
  search: BuildingSearch,
  position: LatLon | null,
  zoneRadiusM: number,
): boolean {
  if (!position) return false;
  const { x, y } = toXY(search, [position.longitude, position.latitude]);
  return zoneRadiusM + Math.hypot(x, y) <= search.radiusM;
}
