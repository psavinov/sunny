import { DEFAULT_PROFILE } from './norms';
import {
  PROJECT_SCHEMA_VERSION,
  type AntennaModel,
  type Channel,
  type ControlPoint,
  type Installation,
  type Project,
} from './schema';

export const newId = (): string => crypto.randomUUID();

export function createProject(name = '', now = new Date()): Project {
  const stamp = now.toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: newId(),
    createdAt: stamp,
    updatedAt: stamp,
    site: {
      name,
      owner: '',
      ownership: '',
      ownerAddress: '',
      location: '',
      commissioningYear: '',
      reconstruction: '',
      operatingHours: '',
      position: null,
    },
    installations: [],
    controlPoints: [],
    buildings: [],
    buildingSearch: null,
    baseline: null,
    terrain: null,
    calculation: { normProfileId: DEFAULT_PROFILE.id, fieldFactorK: null, accuracyM: 1 },
    report: {
      company: '',
      city: '',
      registration: '',
      projectManager: '',
      leadEngineer: '',
      director: '',
      sections: {
        patterns: true,
        sourceData: true,
        horizontalSections: true,
        verticalSections: true,
        charts: true,
        tables: true,
        controlPoints: true,
        buildings: true,
        comparison: true,
        sitePlan: true,
      },
    },
  };
}

export function createAntenna(patch: Partial<AntennaModel> = {}): AntennaModel {
  return {
    id: newId(),
    name: 'Isotropic',
    manufacturer: '',
    type: 'other',
    gainDbi: 0,
    horizontalBeamwidthDeg: null,
    verticalBeamwidthDeg: null,
    largestDimensionM: null,
    vswr: 1,
    polarization: 'vertical',
    horizontalPattern: new Array<number>(360).fill(1),
    verticalPattern: new Array<number>(360).fill(1),
    provenance: { status: 'userEntered', source: '', url: '', revision: '', accessedOn: '' },
    ...patch,
  };
}

export function createChannel(patch: Partial<Channel> = {}): Channel {
  return {
    id: newId(),
    enabled: true,
    frequencyMHz: 900,
    powerW: 10,
    signalType: 'generic',
    modulation: '',
    dutyCycle: 1,
    powerReduction: 1,
    averagingBasis: '',
    ...patch,
  };
}

export function createControlPoint(patch: Partial<ControlPoint> = {}): ControlPoint {
  return {
    id: newId(),
    description: '',
    distanceM: 0,
    azimuthDeg: 0,
    heightM: 2,
    measuredUwPerCm2: null,
    instrument: '',
    measuredOn: '',
    uncertaintyPercent: null,
    ...patch,
  };
}

export function createInstallation(patch: Partial<Installation> = {}): Installation {
  return {
    id: newId(),
    enabled: true,
    color: '#1971c2',
    antenna: createAntenna(),
    distanceM: 0,
    positionAzimuthDeg: 0,
    heightM: 30,
    radiationAzimuthDeg: 0,
    mechanicalTiltDeg: 0,
    feederName: '',
    feederLossDbPerM: 0,
    feederLengthM: 0,
    transmitterName: '',
    combinerLossDb: 0,
    jumperCount: 0,
    jumperLossDb: 0,
    additionalLossDb: 0,
    channels: [createChannel()],
    ...patch,
  };
}
