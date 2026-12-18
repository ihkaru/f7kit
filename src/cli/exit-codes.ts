export enum ExitCode {
  OK = 0,
  RUNTIME_ERROR = 1,
  USAGE_OR_VALIDATION_ERROR = 2,
  NOT_FOUND = 3,
  DRIFT_OR_QUALITY_GATE_FAILED = 4,
  CONFLICT = 5,
  UPSTREAM_OR_NETWORK_ERROR = 6,
}

export class F7KitError extends Error {
  readonly code: string;
  readonly exitCode: ExitCode;
  readonly details?: unknown;
  readonly suggestions?: string[];

  constructor(
    exitCode: ExitCode,
    code: string,
    message: string,
    details?: unknown,
    suggestions?: string[],
  ) {
    super(message);
    this.name = 'F7KitError';
    this.exitCode = exitCode;
    this.code = code;
    this.details = details;
    this.suggestions = suggestions;
  }
}
