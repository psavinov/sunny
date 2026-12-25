export type ImportIssueCode =
  | 'vswrBelowOne'
  | 'placeholderGain'
  | 'missingAngles'
  | 'patternClamped'
  | 'invalidNumber'
  | 'unknownAntennaType'
  | 'implausibleLength'
  | 'planNotImported'
  | 'positionNeeded'
  | 'antennaMissing'
  | 'tiltOutOfRange'
  | 'gainUnitAssumed'
  | 'patternOffset'
  | 'gainMissing';

export interface ImportIssue {
  code: ImportIssueCode;
  params: Record<string, string | number>;
}

export type ImportErrorCode =
  | 'notAntennaFile'
  | 'notProjectFile'
  | 'notMsiFile'
  | 'fileTooLarge'
  | 'invalidJson'
  | 'invalidProject'
  | 'newerVersion';

export class ImportError extends Error {
  constructor(
    readonly code: ImportErrorCode,
    readonly params: Record<string, string | number> = {},
  ) {
    super(code);
    this.name = 'ImportError';
  }
}
