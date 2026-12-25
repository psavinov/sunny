import type { Feature, FeatureCollection } from 'geojson';
import { DEG, polarToXY, xyToPolar } from '../domain/angles';
import type { Polygon } from '../engine';

export interface LatLon {
  latitude: number;
  longitude: number;
}
const A = 6378137;
const E2 = 0.00669437999014;

/** Metres per degree on the WGS84 ellipsoid at the given latitude. */
export function metresPerDegree(latitude: number): { lat: number; lon: number } {
  const s = Math.sin(latitude * DEG);
  const w = 1 - E2 * s * s;
  return {
    lat: ((A * (1 - E2)) / w ** 1.5) * DEG,
    lon: (A / Math.sqrt(w)) * Math.cos(latitude * DEG) * DEG,
  };
}

/** Local plane with x to the east and y to the north. Exact enough within several kilometres. */
export function toLonLat(origin: LatLon, x: number, y: number): [number, number] {
  const m = metresPerDegree(origin.latitude + y / metresPerDegree(origin.latitude).lat / 2);
  const lat = origin.latitude + y / m.lat;
  return [origin.longitude + x / metresPerDegree((origin.latitude + lat) / 2).lon, lat];
}

export function toXY(
  origin: LatLon,
  [lon, lat]: readonly [number, number],
): { x: number; y: number } {
  const m = metresPerDegree((origin.latitude + lat) / 2);
  return {
    x: (((lon - origin.longitude + 540) % 360) - 180) * m.lon,
    y: (lat - origin.latitude) * m.lat,
  };
}

export const polarToLonLat = (origin: LatLon, distanceM: number, azimuthDeg: number) => {
  const { x, y } = polarToXY(distanceM, azimuthDeg);
  return toLonLat(origin, x, y);
};
export const lonLatToPolar = (origin: LatLon, p: readonly [number, number]) => {
  const { x, y } = toXY(origin, p);
  return xyToPolar(x, y);
};

export const pathLength = (path: readonly (readonly [number, number])[]) =>
  path.slice(1).reduce((sum, p, i) => {
    const [longitude, latitude] = path[i]!;
    const { x, y } = toXY({ latitude, longitude }, p);
    return sum + Math.hypot(x, y);
  }, 0);

export function polygonFeature(
  origin: LatLon,
  polygons: Polygon[],
  properties: Record<string, string | number>,
): Feature {
  return {
    type: 'Feature',
    properties,
    geometry: {
      type: 'MultiPolygon',
      coordinates: polygons.map((p) =>
        p.map((r) => closed(r.map(([x, y]) => toLonLat(origin, x, y)))),
      ),
    },
  };
}
function closed(ring: [number, number][]): [number, number][] {
  const [a, b] = [ring[0], ring.at(-1)];
  return a && b && (a[0] !== b[0] || a[1] !== b[1]) ? [...ring, a] : ring;
}
export const collection = (features: Feature[]): FeatureCollection => ({
  type: 'FeatureCollection',
  features,
});

/** MapLibre uses 512-pixel tiles on a sphere of radius A. */
export const zoomForScale = (metresPerPixel: number, latitude: number) =>
  Math.log2((2 * Math.PI * A * Math.cos(latitude * DEG)) / (512 * metresPerPixel));

const SCALES = [200, 500, 1000, 2000, 5000, 10000, 20000, 25000, 50000, 100000, 200000, 500000];
/** Largest standard map scale that shows the radius on a picture of the given size. */
export function chooseScale(radiusM: number, sizeMm: number): number {
  const needed = (radiusM * 2 * 1.15 * 1000) / sizeMm;
  return SCALES.find((s) => s >= needed) ?? SCALES.at(-1)!;
}

/** Centimetres and hundredths of a degree are enough for positions taken from a map. */
export const roundPolar = (p: { distanceM: number; azimuthDeg: number }) => ({
  distanceM: Math.round(p.distanceM * 100) / 100,
  azimuthDeg: (Math.round(p.azimuthDeg * 100) / 100) % 360,
});
