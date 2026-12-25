import { z } from 'zod';
import type { LatLon } from './geo';

const responseSchema = z.array(
  z.object({ display_name: z.string(), lat: z.coerce.number(), lon: z.coerce.number() }),
);
export interface Place extends LatLon {
  label: string;
}

let last = -Infinity;
const cache = new Map<string, Place[]>();

/** Nominatim policy: at most one request a second, no search while typing, results are cached. */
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
  const wait = last + 1000 - Date.now();
  last = Math.max(Date.now(), last + 1000);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.search = new URLSearchParams({
    q,
    format: 'jsonv2',
    limit: '5',
    'accept-language': language,
  }).toString();
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const places = responseSchema
    .parse(await res.json())
    .map((p) => ({ label: p.display_name, latitude: p.lat, longitude: p.lon }));
  cache.set(key, places);
  return places;
}
