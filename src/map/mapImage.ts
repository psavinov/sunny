import type { FeatureCollection } from 'geojson';
import { Map as MapLibre } from 'maplibre-gl';
import type { MapImage } from '../report/model';
import { chooseScale, zoomForScale, type LatLon } from './geo';
import { OSM_ATTRIBUTION } from './attribution';
import { VECTOR_STYLE } from './layers';
import './worker';

const WIDTH_MM = 160;
const HEIGHT_MM = 140;
const CSS_WIDTH = 960;
const CSS_HEIGHT = (CSS_WIDTH * HEIGHT_MM) / WIDTH_MM;
const PIXEL_RATIO = 2;
const TIMEOUT_MS = 20_000;

export interface MapLabel {
  position: [number, number];
  text: string;
}

/** Length of the scale bar: a round number of metres, at most a quarter of the picture. */
export function scaleBar(scale: number): { metres: number; mm: number } {
  const max = (scale * WIDTH_MM) / 1000 / 4;
  const p = 10 ** Math.floor(Math.log10(max));
  const metres = [5, 2, 1].map((k) => k * p).find((v) => v <= max)!;
  return { metres, mm: (metres * 1000) / scale };
}

function annotate(
  ctx: CanvasRenderingContext2D,
  scale: number,
  labels: { x: number; y: number; text: string }[],
  unit: string,
) {
  const { width: w, height: h } = ctx.canvas;
  const mm = w / WIDTH_MM;
  const text = (s: string, x: number, y: number, size: number, align: CanvasTextAlign) => {
    ctx.font = `bold ${size}px Arial, sans-serif`;
    ctx.textAlign = align;
    ctx.lineWidth = size / 5;
    ctx.strokeStyle = '#fff';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = '#000';
    ctx.fillText(s, x, y);
  };
  for (const l of labels) {
    ctx.beginPath();
    ctx.arc(l.x, l.y, 1.1 * mm, 0, 2 * Math.PI);
    ctx.fillStyle = '#000';
    ctx.fill();
    text(l.text, l.x + 1.8 * mm, l.y - 1.2 * mm, 3.4 * mm, 'left');
  }
  const bar = scaleBar(scale);
  ctx.fillStyle = '#fff';
  ctx.fillRect(4 * mm, h - 12 * mm, (bar.mm + 4) * mm, 8 * mm);
  ctx.fillStyle = '#000';
  ctx.fillRect(6 * mm, h - 6.5 * mm, bar.mm * mm, 0.8 * mm);
  text(`${bar.metres} ${unit}`, 6 * mm, h - 8 * mm, 3 * mm, 'left');
  ctx.beginPath();
  ctx.moveTo(w - 9 * mm, 5 * mm);
  ctx.lineTo(w - 12 * mm, 14 * mm);
  ctx.lineTo(w - 9 * mm, 12 * mm);
  ctx.lineTo(w - 6 * mm, 14 * mm);
  ctx.closePath();
  ctx.fill();
  text('N', w - 9 * mm, 18.5 * mm, 4 * mm, 'center');
}

/** Draws the site plan at a standard scale, with north up, a scale bar and the required attribution. */
export async function renderMapImage(
  origin: LatLon,
  zones: FeatureCollection,
  radiusM: number,
  labels: MapLabel[],
  unit: string,
): Promise<MapImage> {
  const scale = chooseScale(Math.max(radiusM, 20), HEIGHT_MM);
  const container = document.createElement('div');
  Object.assign(container.style, {
    position: 'fixed',
    left: '-10000px',
    top: '0',
    width: `${CSS_WIDTH}px`,
    height: `${CSS_HEIGHT}px`,
  });
  document.body.append(container);
  const metresPerPixel = (scale * WIDTH_MM) / 1000 / CSS_WIDTH;
  let map: MapLibre | undefined;
  try {
    map = new MapLibre({
      container,
      style: VECTOR_STYLE,
      center: [origin.longitude, origin.latitude],
      zoom: zoomForScale(metresPerPixel, origin.latitude),
      maxZoom: 24,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      pixelRatio: PIXEL_RATIO,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    const m = map;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('map timeout')), TIMEOUT_MS);
      let ready = false;
      m.on('error', (e) => {
        if (!ready) {
          clearTimeout(timer);
          reject(e.error);
        }
      });
      m.once('load', () => {
        ready = true;
        m.addSource('zones', { type: 'geojson', data: zones });
        m.addLayer({
          id: 'zones-fill',
          type: 'fill',
          source: 'zones',
          paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.12 },
        });
        m.addLayer({
          id: 'zones-line',
          type: 'line',
          source: 'zones',
          paint: { 'line-color': ['get', 'color'], 'line-width': 3 },
        });
        m.once('idle', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    });
    const canvas = document.createElement('canvas');
    canvas.width = CSS_WIDTH * PIXEL_RATIO;
    canvas.height = CSS_HEIGHT * PIXEL_RATIO;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available');
    ctx.drawImage(m.getCanvas(), 0, 0, canvas.width, canvas.height);
    annotate(
      ctx,
      scale,
      labels.map((l) => {
        const p = m.project(l.position);
        return { x: p.x * PIXEL_RATIO, y: p.y * PIXEL_RATIO, text: l.text };
      }),
      unit,
    );
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The picture could not be created');
    return {
      png: new Uint8Array(await blob.arrayBuffer()),
      widthMm: WIDTH_MM,
      heightMm: HEIGHT_MM,
      scale,
      attribution: `OpenFreeMap © OpenMapTiles, ${OSM_ATTRIBUTION}`,
    };
  } finally {
    map?.remove();
    container.remove();
  }
}
