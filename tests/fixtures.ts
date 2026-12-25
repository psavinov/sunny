import {
  createAntenna,
  createChannel,
  createInstallation,
  createProject,
} from '../src/domain/factory';
import type { Project } from '../src/domain/schema';

export const lobe = (width: number) =>
  Array.from({ length: 360 }, (_, i) => {
    const d = i > 180 ? i - 360 : i;
    return Math.max(0.01, Math.exp(-((d / width) ** 2)));
  });

export function sampleProject(): Project {
  const p = createProject('Test site', new Date('2026-01-02T03:04:05Z'));
  const panel = createAntenna({
    name: 'Panel <A> & "B"',
    gainDbi: 17,
    type: 'panel',
    horizontalPattern: lobe(40),
    verticalPattern: lobe(8),
    horizontalBeamwidthDeg: 65,
    verticalBeamwidthDeg: 7,
  });
  p.site = {
    ...p.site,
    owner: 'Owner Ltd',
    ownership: 'Parent',
    location: 'Line 1\nLine 2',
    position: { latitude: 55.75, longitude: 37.62 },
  };
  p.installations = [
    createInstallation({
      antenna: panel,
      heightM: 30,
      radiationAzimuthDeg: 120,
      transmitterName: 'TX',
      feederName: 'EC5-50',
      feederLossDbPerM: 0.0386,
      feederLengthM: 35,
      channels: [
        createChannel({ frequencyMHz: 950, powerW: 20, modulation: 'GMSK' }),
        createChannel({ frequencyMHz: 950.2, powerW: 20 }),
      ],
    }),
    createInstallation({
      antenna: createAntenna({ name: 'Whip', gainDbi: 2 }),
      heightM: 8,
      channels: [createChannel({ frequencyMHz: 100, powerW: 250, signalType: 'fm' })],
    }),
  ];
  p.controlPoints = [
    {
      id: 'cp1',
      description: 'School',
      distanceM: 60,
      azimuthDeg: 120,
      heightM: 12,
      measuredUwPerCm2: null,
      instrument: '',
      measuredOn: '',
      uncertaintyPercent: null,
    },
  ];
  return p;
}

const ramp = Array.from({ length: 360 }, (_, i) => (i <= 180 ? 1 - i / 200 : 0.05));
export const antFile = (general = '') =>
  [
    '[General]',
    'Name=Тест',
    'Type=панельная',
    'Gain=17,5',
    'WHDD=65',
    'WVDD=7',
    'Length=2',
    'KSV=1,4',
    'Polarization=3',
    general,
    '[HDD]',
    ...ramp.map((v, i) => `${i}=${String(v).replace('.', ',')}`),
    '[VDD]',
    ...ramp.map((v, i) => `${i}=${v}`),
  ].join('\r\n');

export const kmpFile = (extra = '') =>
  [
    '[General]',
    'Name=Объект',
    'Year=2006',
    'Owner=Владелец',
    'Location=a<br>b',
    'AntCount=2',
    'AntExport=1',
    '[Map]',
    'Size=0',
    '[Ant 1]',
    'State=1',
    'Color=255',
    'Name=Тест',
    'Type=вертикальная',
    'Gain=7,5',
    'KSV=0,9',
    'ChannelsCount=2',
    'Distance=3',
    'Height=25',
    'AntAngle=120',
    'RadAngle=90',
    'PlaceAngle=-5',
    'FiderName=F',
    'FiderLoss=0.02',
    'FiderLength=25',
    extra,
    ...ramp.flatMap((v, i) => [`HDD_${i}=${v}`, `VDD_${i}=${v}`]),
    '[Ant 1 Chan 1]',
    'State=1',
    'Frequency=800',
    'Power=0.3',
    'Modulation=GMSK',
    '[Ant 1 Chan 2]',
    'State=0',
    'Frequency=100',
    'Power=5',
    'Modulation=#TV',
    '[Ant 2]',
    'State=1',
    'Name=Unknown',
    'ChannelsCount=0',
  ].join('\n');
