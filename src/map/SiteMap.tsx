import { Alert, Box, Button, Group, Text, type BoxProps } from '@mantine/core';
import {
  Layer,
  Map,
  Marker,
  NavigationControl,
  ScaleControl,
  Source,
} from '@vis.gl/react-maplibre';
import type { FeatureCollection } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import './worker';
import { useState } from 'react';
import { usePreferences } from '../app/preferences';
import type { ControlPoint, Installation } from '../domain/schema';
import { useT } from '../i18n';
import { directionCollection, pointPosition, RASTER_STYLE, VECTOR_STYLE } from './layers';
import { pathLength, polarToLonLat, type LatLon } from './geo';

interface Props {
  position: LatLon | null;
  installations?: Installation[];
  controlPoints?: ControlPoint[];
  zones?: FeatureCollection | null;
  /** Solid bodies. The map is tilted to show them. */
  volume?: { zone: FeatureCollection; buildings: FeatureCollection } | null;
  /** Used to choose the first view. */
  radiusM?: number;
  onPick?: (p: LatLon) => void;
  onMovePoint?: (id: string, p: LatLon) => void;
  onMoveAntenna?: (id: string, p: LatLon) => void;
  onMoveCentre?: (p: LatLon) => void;
  hint?: string;
  /** CSS height for each screen width. */
  height?: BoxProps['h'];
}

const dot = (color: string, size: number) => ({
  width: size,
  height: size,
  borderRadius: '50%',
  background: color,
  border: '2px solid #fff',
  boxShadow: '0 0 2px #000',
});

export default function SiteMap({
  position,
  installations = [],
  controlPoints = [],
  zones,
  volume,
  radiusM = 150,
  onPick,
  onMovePoint,
  onMoveAntenna,
  onMoveCentre,
  hint,
  height = 480,
}: Props) {
  const { t, num } = useT();
  const [path, setPath] = useState<[number, number][] | null>(null);
  const preference = usePreferences((s) => s.map);
  const [fallback, setFallback] = useState<'raster' | 'off' | null>(null);
  const [loaded, setLoaded] = useState(false);
  const provider = preference === 'none' || fallback === 'off' ? 'none' : (fallback ?? preference);
  if (provider === 'none') return <Alert>{t('map.off')}</Alert>;
  const view = position
    ? {
        ...position,
        pitch: volume ? 60 : 0,
        zoom: Math.min(
          18,
          Math.log2(
            (40075016 * Math.cos((position.latitude * Math.PI) / 180) * 500) /
              (512 * radiusM * 2.4),
          ),
        ),
      }
    : { latitude: 55, longitude: 40, zoom: 3 };
  return (
    <Box>
      <Box component="section" h={height} aria-label={t('map.label')}>
        <Map
          key={provider}
          initialViewState={view}
          mapStyle={provider === 'vector' ? VECTOR_STYLE : RASTER_STYLE}
          cursor={onPick || path ? 'crosshair' : 'grab'}
          onLoad={() => setLoaded(true)}
          onError={() => {
            if (!loaded) setFallback(provider === 'vector' ? 'raster' : 'off');
          }}
          onClick={(e) => {
            const p = e.lngLat.wrap();
            if (path) setPath([...path, [p.lng, p.lat]]);
            else onPick?.({ latitude: p.lat, longitude: p.lng });
          }}
        >
          <NavigationControl />
          <ScaleControl />
          {position && zones ? (
            <Source id="zones" type="geojson" data={zones}>
              <Layer
                id="zones-fill"
                type="fill"
                paint={{ 'fill-color': ['get', 'color'], 'fill-opacity': 0.18 }}
              />
              <Layer
                id="zones-line"
                type="line"
                paint={{ 'line-color': ['get', 'color'], 'line-width': 2 }}
              />
            </Source>
          ) : null}
          {volume ? (
            <>
              <Source id="volume-buildings" type="geojson" data={volume.buildings}>
                <Layer
                  id="volume-buildings"
                  type="fill-extrusion"
                  paint={{
                    'fill-extrusion-color': '#868e96',
                    'fill-extrusion-height': ['get', 'height'],
                    'fill-extrusion-opacity': 0.8,
                  }}
                />
              </Source>
              <Source id="volume-zone" type="geojson" data={volume.zone}>
                <Layer
                  id="volume-zone"
                  type="fill-extrusion"
                  paint={{
                    'fill-extrusion-color': '#e03131',
                    'fill-extrusion-base': ['get', 'base'],
                    'fill-extrusion-height': ['get', 'height'],
                    'fill-extrusion-opacity': 0.45,
                  }}
                />
              </Source>
            </>
          ) : null}
          {position ? (
            <Source
              id="directions"
              type="geojson"
              data={directionCollection(position, installations, radiusM / 4)}
            >
              <Layer
                id="directions-line"
                type="line"
                paint={{ 'line-color': ['get', 'color'], 'line-width': 3 }}
              />
            </Source>
          ) : null}
          {path && path.length > 0 ? (
            <Source
              id="measure"
              type="geojson"
              data={{
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: path },
              }}
            >
              <Layer
                id="measure-line"
                type="line"
                paint={{ 'line-color': '#000', 'line-width': 2, 'line-dasharray': [2, 1] }}
              />
              <Layer id="measure-points" type="circle" paint={{ 'circle-radius': 4 }} />
            </Source>
          ) : null}
          {position ? (
            <Marker
              {...position}
              draggable={onMoveCentre !== undefined}
              onDragEnd={(e) =>
                onMoveCentre?.({ latitude: e.lngLat.lat, longitude: e.lngLat.wrap().lng })
              }
            >
              <div style={dot('#000', 10)} title={t('map.centre')} />
            </Marker>
          ) : null}
          {position
            ? installations
                .filter((i) => i.enabled)
                .map((i, k) => {
                  const [longitude, latitude] = polarToLonLat(
                    position,
                    i.distanceM,
                    i.positionAzimuthDeg,
                  );
                  return (
                    <Marker
                      key={i.id}
                      longitude={longitude}
                      latitude={latitude}
                      draggable={onMoveAntenna !== undefined}
                      onDragEnd={(e) =>
                        onMoveAntenna?.(i.id, { latitude: e.lngLat.lat, longitude: e.lngLat.lng })
                      }
                    >
                      <div
                        style={dot(i.color, 14)}
                        title={`${t('map.antenna', { n: k + 1 })}: ${i.antenna.name}`}
                      />
                    </Marker>
                  );
                })
            : null}
          {position
            ? controlPoints.map((p, k) => {
                const [longitude, latitude] = pointPosition(position, p);
                return (
                  <Marker
                    key={p.id}
                    longitude={longitude}
                    latitude={latitude}
                    draggable={onMovePoint !== undefined}
                    onDragEnd={(e) =>
                      onMovePoint?.(p.id, { latitude: e.lngLat.lat, longitude: e.lngLat.lng })
                    }
                  >
                    <div
                      title={`${t('map.point', { n: k + 1 })}: ${p.description}`}
                      style={{
                        background: '#fff',
                        color: '#000',
                        border: '2px solid #862e9c',
                        borderRadius: 4,
                        padding: '0 4px',
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      {k + 1}
                    </div>
                  </Marker>
                );
              })
            : null}
        </Map>
      </Box>
      <Group mt="xs" gap="sm">
        <Button size="compact-sm" variant="default" onClick={() => setPath(path ? null : [])}>
          {t(path ? 'map.measureStop' : 'map.measure')}
        </Button>
        {path ? (
          <Text size="sm" aria-live="polite">
            {t('map.measured', { distance: num(pathLength(path), 1) })}
          </Text>
        ) : hint ? (
          <Text size="sm">{hint}</Text>
        ) : null}
        {fallback === 'raster' ? (
          <Text size="sm" c="orange">
            {t('map.fallback')}
          </Text>
        ) : null}
      </Group>
    </Box>
  );
}
