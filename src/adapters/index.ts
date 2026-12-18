import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import type { FrameworkId } from '../core/types.ts';
import type { FrameworkAdapter } from './types.ts';
import { coreAdapter } from './core/index.ts';

const ADAPTERS: Record<string, FrameworkAdapter> = {
  core: coreAdapter,
  js: coreAdapter,
  vanilla: coreAdapter,
};

export function getAdapter(fw: FrameworkId | string): FrameworkAdapter {
  const adapter = ADAPTERS[fw];
  if (adapter) return adapter;
  throw new F7KitError(
    ExitCode.USAGE_OR_VALIDATION_ERROR,
    'ADAPTER_NOT_IMPLEMENTED',
    `Framework adapter '${fw}' is scheduled for Fase 5. Currently supported: core (aliases: js, vanilla).`,
    { requested: fw, available: ['core', 'js', 'vanilla'] },
    ['Use --fw core (or --fw js)'],
  );
}
