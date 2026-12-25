import type { FeatureCollection } from 'geojson';
import type { StyleSpecification } from 'maplibre-gl';
import type { Building, ControlPoint, Installation } from '../domain/schema';
import type { VolumeResult, ZonesResult } from '../engine';
import { ZONE_COLORS } from '../report/drawing';
import { collection, polarToLonLat, polygonFeature, type LatLon } from './geo';

export const VECTOR_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
export const RASTER_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

/** The larger restriction zone is first, so that the protection zone is drawn above it. */
export function zoneCollection(origin: LatLon, zones: ZonesResult): FeatureCollection {
  return collection([
    polygonFeature(origin, zones.restrictionZone.polygons, {
      zone: 'restriction',
      color: ZONE_COLORS.restriction,
    }),
    polygonFeature(origin, zones.protectionZone.polygons, {
      zone: 'protection',
      color: ZONE_COLORS.protection,
    }),
  ]);
}

export const buildingCollection = (items: { b: Building; color: string }[]): FeatureCollection =>
  collection(
    items.map(({ b, color }) => ({
      type: 'Feature',
      properties: { color, name: b.name },
      geometry: { type: 'MultiPolygon', coordinates: b.outlines.map((r) => [[...r, r[0]!]]) },
    })),
  );

/** Slabs of the zone and buildings with a known height, as solid bodies. */
export const volumeCollection = (
  origin: LatLon,
  { slabs }: VolumeResult,
  buildings: Building[],
): { zone: FeatureCollection; buildings: FeatureCollection } => ({
  zone: collection(
    slabs.map((s) =>
      polygonFeature(origin, s.polygons, {
        base: Math.max(0, s.fromM),
        height: Math.max(0, s.toM),
      }),
    ),
  ),
  buildings: collection(
    buildings
      .filter((b) => b.heightM !== null)
      .map((b) => ({
        type: 'Feature',
        properties: { height: b.heightM },
        geometry: { type: 'MultiPolygon', coordinates: b.outlines.map((r) => [[...r, r[0]!]]) },
      })),
  ),
});

/** A short line that shows where every enabled antenna radiates. */
export function directionCollection(
  origin: LatLon,
  installations: Installation[],
  lengthM: number,
): FeatureCollection {
  return collection(
    installations
      .filter((i) => i.enabled)
      .map((i) => {
        const start = polarToLonLat(origin, i.distanceM, i.positionAzimuthDeg);
        const end = polarToLonLat(
          { latitude: start[1], longitude: start[0] },
          lengthM,
          i.radiationAzimuthDeg,
        );
        return {
          type: 'Feature',
          properties: { color: i.color },
          geometry: { type: 'LineString', coordinates: [start, end] },
        };
      }),
  );
}

export const pointPosition = (origin: LatLon, p: ControlPoint) =>
  polarToLonLat(origin, p.distanceM, p.azimuthDeg);
