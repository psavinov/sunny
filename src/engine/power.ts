import type { NormProfile } from '../domain/norms';
import type { Channel, Installation } from '../domain/schema';
import { EngineError } from './errors';

/** Share of the channel power that counts under the rules of the profile. Full power without a stated basis. */
export function averagingOf(c: Channel, { averaging }: Pick<NormProfile, 'averaging'>): number {
  if (averaging === 'none' || !c.averagingBasis.trim()) return 1;
  return averaging === 'duty' ? c.dutyCycle : c.dutyCycle * c.powerReduction;
}

export interface PowerBudget {
  /** Feeder, combiner, jumpers and extra losses. */
  lineLossDb: number;
  mismatchLossDb: number;
  totalLossDb: number;
  /** Fraction of transmitter power that is radiated. */
  efficiency: number;
  gainLinear: number;
  transmitterPowerW: number;
  /** After line losses, before mismatch loss. Losses are counted once. */
  antennaInputPowerW: number;
  eirpW: number;
}

export function mismatchEfficiency(vswr: number): number {
  if (!(vswr >= 1)) throw new EngineError('invalidVswr', { vswr });
  return 1 - ((vswr - 1) / (vswr + 1)) ** 2;
}

export function powerBudget(inst: Installation): PowerBudget {
  const lineLossDb =
    inst.feederLossDbPerM * inst.feederLengthM +
    inst.combinerLossDb +
    inst.jumperLossDb * inst.jumperCount +
    inst.additionalLossDb;
  const mismatch = mismatchEfficiency(inst.antenna.vswr);
  const mismatchLossDb = mismatch === 1 ? 0 : -10 * Math.log10(mismatch);
  const line = 10 ** (-lineLossDb / 10);
  const transmitterPowerW = inst.enabled
    ? inst.channels.reduce((sum, c) => sum + (c.enabled ? c.powerW : 0), 0)
    : 0;
  const gainLinear = 10 ** (inst.antenna.gainDbi / 10);
  return {
    lineLossDb,
    mismatchLossDb,
    totalLossDb: lineLossDb + mismatchLossDb,
    efficiency: line * mismatch,
    gainLinear,
    transmitterPowerW,
    antennaInputPowerW: transmitterPowerW * line,
    eirpW: transmitterPowerW * line * mismatch * gainLinear,
  };
}
