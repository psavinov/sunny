import type { Building } from '../src/domain/schema';
import { polarToLonLat } from '../src/map/geo';
import { sampleProject } from './fixtures';

const CENTRE = { latitude: 55.75, longitude: 37.62 };
/** Square outline of 8 m around a point. */
export const square = (distanceM: number, azimuthDeg: number): [number, number][] => {
  const [longitude, latitude] = polarToLonLat(CENTRE, distanceM, azimuthDeg);
  return [45, 135, 225, 315].map((a) => polarToLonLat({ latitude, longitude }, 5.66, a));
};
const building = (id: string, heightM: number | null, distanceM: number, az: number): Building => ({
  id,
  name: id,
  heightM,
  heightSource: heightM === 31 ? 'levels' : 'osm',
  outlines: [square(distanceM, az)],
});

/** One panel at 30 m, azimuth 120. The tower reaches the beam, the shed is under it, the barn is behind. */
export function projectWithBuildings() {
  const p = sampleProject();
  p.installations = [p.installations[0]!];
  p.buildings = [
    building('Shed', 4, 40, 120),
    building('Barn', 31, 100, 300),
    building('Mystery', null, 40, 125),
    building('Tower', 31, 40, 115),
  ];
  p.buildingSearch = { ...CENTRE, radiusM: 300, loadedOn: '2026-01-01T00:00:00Z' };
  return p;
}

/** The same places as an answer of the Overpass server. */
export const overpassAnswer = () => {
  const ring = (d: number, a: number) => {
    const r = square(d, a).map(([lon, lat]) => ({ lat, lon }));
    return [...r, r[0]!];
  };
  return {
    elements: [
      {
        type: 'way',
        id: 1,
        tags: { building: 'yes', height: '4 m', name: 'Shed' },
        geometry: ring(40, 120),
      },
      {
        type: 'way',
        id: 2,
        tags: {
          building: 'apartments',
          'building:levels': '10',
          'addr:street': 'Main',
          'addr:housenumber': '5',
        },
        geometry: ring(40, 115),
      },
      { type: 'way', id: 3, tags: { building: 'yes' }, geometry: ring(40, 125) },
    ],
  };
};
