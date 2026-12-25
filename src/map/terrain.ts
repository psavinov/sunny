import type { Terrain } from '../domain/schema';
import { toLonLat, type LatLon } from './geo';

const TILE_URL = (z: number, x: number, y: number) =>
  `https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`;
/** The most detailed level that exists for the whole world. */
const ZOOM = 12;
const TILE = 512;
export const MAX_TERRAIN_RADIUS_M = 5000;
export const TERRAIN_SOURCE = 'Mapterhorn, https://mapterhorn.com/attribution';
/** Text demanded by the licence of the Copernicus heights, which Mapterhorn uses in most countries. */
export const TERRAIN_ATTRIBUTION =
  '© Mapterhorn, https://mapterhorn.com/attribution. Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.';

export interface Pixels {
  width: number;
  height: number;
  /** RGBA */
  data: Uint8ClampedArray;
}
type Decode = (image: Blob) => Promise<Pixels>;

/** Some private modes of browsers return altered pixels, which would become wrong heights. */
function assertExactPixels(context: OffscreenCanvasRenderingContext2D) {
  const probe = new ImageData(new Uint8ClampedArray([131, 7, 250, 255, 1, 200, 99, 255]), 2, 1);
  context.putImageData(probe, 0, 0);
  const back = context.getImageData(0, 0, 2, 1).data;
  if (probe.data.some((v, i) => back[i] !== v)) throw new Error('The browser alters pixels');
}

const decodeImage: Decode = async (image) => {
  const bitmap = await createImageBitmap(image, {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const { width, height } = bitmap;
  const context = new OffscreenCanvas(width, height).getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) throw new Error('No canvas');
  assertExactPixels(context);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { width, height, data: context.getImageData(0, 0, width, height).data };
};

/** Terrarium encoding, metres above sea level. */
export const heightOfPixel = (r: number, g: number, b: number) => r * 256 + g + b / 256 - 32768;

/** Position in pixels of the whole world map. */
function toPixel([lon, lat]: readonly [number, number]): [number, number] {
  const n = TILE * 2 ** ZOOM;
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}

/** Loads the heights of the surface on a square grid around the centre of the site. */
export async function loadTerrain(
  position: LatLon,
  radiusM: number,
  fetcher: typeof fetch = fetch,
  decode: Decode = decodeImage,
): Promise<Terrain> {
  const radius = Math.min(MAX_TERRAIN_RADIUS_M, Math.max(100, radiusM));
  const spacingM = Math.max(10, Math.ceil(radius / 150));
  const half = Math.ceil(radius / spacingM);
  const size = 2 * half + 1;
  const world = TILE * 2 ** ZOOM;
  const tiles = new Map<string, Promise<Pixels>>();
  const tile = (x: number, y: number) => {
    const key = `${x}/${y}`;
    let t = tiles.get(key);
    if (!t) {
      t = fetcher(TILE_URL(ZOOM, x, y), { signal: AbortSignal.timeout(30000) }).then(async (r) => {
        if (!r.ok) throw new Error(`Terrain: HTTP ${r.status}`);
        const pixels = await decode(await r.blob());
        if (pixels.width !== TILE || pixels.height !== TILE) throw new Error('Terrain: tile size');
        return pixels;
      });
      tiles.set(key, t);
    }
    return t;
  };
  const pixel = async (px: number, py: number) => {
    const x = ((px % world) + world) % world;
    const { data } = await tile(Math.floor(x / TILE), Math.floor(py / TILE));
    const k = ((py % TILE) * TILE + (x % TILE)) * 4;
    return heightOfPixel(data[k]!, data[k + 1]!, data[k + 2]!);
  };
  const height = async (x: number, y: number) => {
    const [u, v] = toPixel(toLonLat(position, x, y));
    // The value of a pixel belongs to its middle.
    const i = Math.floor(u - 0.5);
    const j = Math.floor(v - 0.5);
    const [s, w] = [u - 0.5 - i, v - 0.5 - j];
    const [a, b, c, d] = await Promise.all([
      pixel(i, j),
      pixel(i + 1, j),
      pixel(i, j + 1),
      pixel(i + 1, j + 1),
    ]);
    return (a * (1 - s) + b * s) * (1 - w) + (c * (1 - s) + d * s) * w;
  };
  const heightsM: number[] = [];
  for (let j = 0; j < size; j++) {
    const y = (j - half) * spacingM;
    const row = await Promise.all(
      Array.from({ length: size }, (_, i) => height((i - half) * spacingM, y)),
    );
    heightsM.push(...row.map((h) => Math.round(h * 10) / 10));
  }
  return {
    ...position,
    spacingM,
    size,
    heightsM,
    baseM: heightsM[half * size + half]!,
    source: TERRAIN_SOURCE,
    loadedOn: new Date().toISOString(),
  };
}

/** Distance from the centre that the grid covers in every direction. */
export const terrainReach = (t: Terrain) => ((t.size - 1) / 2) * t.spacingM;
