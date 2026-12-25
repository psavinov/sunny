import { useEffect, useState } from 'react';
import type { AntennaModel } from '../domain/schema';

interface Entry {
  maker: string;
  model: string;
  gain: number;
  width: number | null;
  size: number;
  /** MHz, where the model is licensed in Canada. */
  band: number[];
  /** Pairs of angle and loss in dB for 0..180 degrees, joined by straight lines. */
  loss: number[];
}

export const DISH_ID = 'register:';
export const REGISTER_URL =
  'https://ised-isde.canada.ca/site/spectrum-management-system/en/download-sms-data';
export const REGISTER_LICENCE = 'https://open.canada.ca/en/open-government-licence-canada';

function toPattern(loss: number[]): number[] {
  const half: number[] = [];
  for (let i = 0; i + 3 < loss.length; i += 2) {
    const [a, la, b, lb] = loss.slice(i, i + 4) as [number, number, number, number];
    for (let d = a; d <= b; d++) half[d] = 10 ** (-(la + ((lb - la) * (d - a)) / (b - a)) / 20);
  }
  return Array.from({ length: 360 }, (_, d) => half[d <= 180 ? d : 360 - d]!);
}

function toAntenna(e: Entry): AntennaModel {
  const band = e.band.map((f) => (f / 1000).toFixed(1));
  const pattern = toPattern(e.loss);
  return {
    id: `${DISH_ID}${e.maker}/${e.model}`,
    name: `${e.model} (${[...new Set(band)].join('-')} GHz)`,
    manufacturer: e.maker,
    type: 'parabolic',
    gainDbi: e.gain,
    horizontalBeamwidthDeg: e.width,
    verticalBeamwidthDeg: e.width,
    largestDimensionM: e.size,
    vswr: 1,
    polarization: 'vertical',
    horizontalPattern: pattern,
    verticalPattern: pattern,
    provenance: {
      status: 'unconfirmed',
      source:
        'Antenna register of ISED Canada. The vertical pattern is taken equal to the horizontal one. Contains information licensed under the Open Government Licence - Canada',
      url: REGISTER_URL,
      revision: '',
      accessedOn: '2026-12-25',
    },
  };
}

let cache: Promise<AntennaModel[]> | undefined;
/** About 1100 dishes, the most used first. They are loaded when a catalogue is opened. */
export const loadDishes = (): Promise<AntennaModel[]> =>
  (cache ??= import('./seed/dishes.json').then(
    (m) => m.default.map(toAntenna),
    (e: unknown) => {
      cache = undefined;
      throw e;
    },
  ));

export function useDishes(onError: (e: unknown) => void): AntennaModel[] {
  const [dishes, setDishes] = useState<AntennaModel[]>([]);
  useEffect(() => {
    let active = true;
    loadDishes().then((d) => active && setDishes(d), onError);
    return () => {
      active = false;
    };
  }, [onError]);
  return dishes;
}
