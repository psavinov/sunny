import { z } from 'zod';
import type { LatLon } from './geo';

const responseSchema = z.array(
  z.object({ display_name: z.string(), lat: z.coerce.number(), lon: z.coerce.number() }),
);
export interface Place extends LatLon {
  label: string;
}

const reverseSchema = z.object({ display_name: z.string().optional() });

let last = -Infinity;
/** Nominatim policy: at most one request a second. */
async function request(
  path: string,
  params: Record<string, string>,
  fetcher: typeof fetch,
): Promise<unknown> {
  const wait = last + 1000 - Date.now();
  last = Math.max(Date.now(), last + 1000);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const url = new URL(path, 'https://nominatim.openstreetmap.org/');
  url.search = new URLSearchParams({ ...params, format: 'jsonv2' }).toString();
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const cache = new Map<string, Place[]>();
/** Nominatim policy: no search while typing, results are cached. */
export async function findAddress(
  query: string,
  language: string,
  fetcher: typeof fetch = fetch,
): Promise<Place[]> {
  const q = query.trim();
  if (!q) return [];
  const key = `${language}|${q}`;
  const known = cache.get(key);
  if (known) return known;
  const found = await request('search', { q, limit: '5', 'accept-language': language }, fetcher);
  const places = responseSchema
    .parse(found)
    .map((p) => ({ label: p.display_name, latitude: p.lat, longitude: p.lon }));
  cache.set(key, places);
  return places;
}

/** The nearest known address, or null, for example at sea. */
export async function addressAt(
  p: LatLon,
  language: string,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  const found = await request(
    'reverse',
    {
      lat: p.latitude.toFixed(6),
      lon: p.longitude.toFixed(6),
      zoom: '18',
      'accept-language': language,
    },
    fetcher,
  );
  return reverseSchema.parse(found).display_name ?? null;
}
