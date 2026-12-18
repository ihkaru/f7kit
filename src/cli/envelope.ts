import { ExitCode, F7KitError } from './exit-codes.ts';
import type { GlobalFlags, NextAction, ProvenanceInfo } from '../core/types.ts';
import { getPackageVersion } from '../core/paths.ts';

export interface SuccessEnvelope<T = unknown> {
  ok: true;
  command: string;
  version: string;
  fw: string;
  f7_version: string | null;
  data: T;
  provenance?: ProvenanceInfo;
  warnings: string[];
  next_actions: NextAction[];
}

export interface ErrorEnvelope {
  ok: false;
  command: string;
  version: string;
  fw: string;
  error: {
    code: string;
    exit_code: number;
    message: string;
    details?: unknown;
    suggestions?: string[];
  };
  warnings: string[];
  next_actions: NextAction[];
}

function setByDotPath(target: Record<string, unknown>, dotPath: string, value: unknown): void {
  const parts = dotPath.split('.');
  let cur: Record<string, unknown> = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (typeof cur[k] !== 'object' || cur[k] === null || Array.isArray(cur[k])) {
      cur[k] = {};
    }
    cur = cur[k] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

function getByDotPath(source: unknown, dotPath: string): unknown {
  const parts = dotPath.split('.');
  let cur: unknown = source;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function projectFields(data: unknown, fields?: string[]): unknown {
  if (!fields || fields.length === 0 || data === null || data === undefined) return data;
  if (Array.isArray(data)) {
    return data.map((item) => projectFields(item, fields));
  }
  if (typeof data !== 'object') return data;

  const rec = data as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const val = getByDotPath(rec, f);
    if (val !== undefined) {
      setByDotPath(out, f, val);
    }
  }
  return out;
}

export function truncateByTokens(
  data: unknown,
  maxTokens?: number,
): { data: unknown; truncated: boolean; warning?: string } {
  if (!maxTokens || maxTokens <= 0) return { data, truncated: false };
  const charBudget = maxTokens * 4;
  const serialized = JSON.stringify(data);
  if (serialized.length <= charBudget) return { data, truncated: false };

  if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
    const clone: Record<string, unknown> = { ...(data as Record<string, unknown>) };
    for (const key of ['markdown', 'source', 'llms_full', 'content']) {
      if (typeof clone[key] === 'string' && (clone[key] as string).length > 400) {
        const keep = Math.max(200, charBudget - 400);
        clone[key] = (clone[key] as string).slice(0, keep) + '\n... [truncated by --max-tokens]';
        clone.truncated = true;
        return {
          data: clone,
          truncated: true,
          warning: `Output truncated to ~${maxTokens} tokens. Use --section or --fields to narrow output.`,
        };
      }
    }
    for (const key of ['results', 'items', 'components', 'demos', 'docs', 'apis', 'issues']) {
      if (Array.isArray(clone[key]) && (clone[key] as unknown[]).length > 1) {
        const arr = clone[key] as unknown[];
        let lo = 1;
        let hi = arr.length;
        let best = 1;
        while (lo <= hi) {
          const mid = Math.floor((lo + hi) / 2);
          const candidate = { ...clone, [key]: arr.slice(0, mid), truncated: true };
          if (JSON.stringify(candidate).length <= charBudget) {
            best = mid;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }
        clone[key] = arr.slice(0, best);
        clone.truncated = true;
        clone.total_before_truncation = arr.length;
        return {
          data: clone,
          truncated: true,
          warning: `Array '${key}' truncated from ${arr.length} to ${best} items (~${maxTokens} tokens).`,
        };
      }
    }
  }

  return {
    data: { preview: serialized.slice(0, Math.max(120, charBudget - 60)), truncated: true },
    truncated: true,
    warning: `Payload truncated to ~${maxTokens} tokens.`,
  };
}

export function emitSuccess<T>(
  command: string,
  flags: GlobalFlags,
  data: T,
  opts: {
    f7Version?: string | null;
    provenance?: ProvenanceInfo;
    warnings?: string[];
    nextActions?: NextAction[];
    humanRender?: (data: T) => string;
  } = {},
): void {
  const warnings = [...(opts.warnings ?? [])];
  const projected = projectFields(data, flags.fields);
  const { data: bounded, warning: truncWarn } = truncateByTokens(projected, flags.maxTokens);
  if (truncWarn) warnings.push(truncWarn);

  if (flags.json) {
    const env: SuccessEnvelope<unknown> = {
      ok: true,
      command,
      version: getPackageVersion(),
      fw: flags.fw,
      f7_version: opts.f7Version ?? null,
      data: bounded,
      provenance: opts.provenance,
      warnings,
      next_actions: opts.nextActions ?? [],
    };
    process.stdout.write(JSON.stringify(env, null, 2) + '\n');
    return;
  }

  if (flags.quiet) return;

  if (opts.humanRender) {
    process.stdout.write(opts.humanRender(bounded as T).trimEnd() + '\n');
  } else if (typeof bounded === 'string') {
    process.stdout.write(bounded.trimEnd() + '\n');
  } else {
    process.stdout.write(JSON.stringify(bounded, null, 2) + '\n');
  }

  if (warnings.length > 0) {
    for (const w of warnings) {
      process.stderr.write(`Warning: ${w}\n`);
    }
  }
}

export function emitError(
  command: string,
  flags: Partial<GlobalFlags>,
  err: unknown,
): ExitCode {
  const f7Err =
    err instanceof F7KitError
      ? err
      : new F7KitError(
          ExitCode.RUNTIME_ERROR,
          'RUNTIME_ERROR',
          err instanceof Error ? err.message : String(err),
        );

  const shouldJson = Boolean(flags.json) || !process.stdout.isTTY;

  if (shouldJson) {
    const env: ErrorEnvelope = {
      ok: false,
      command,
      version: getPackageVersion(),
      fw: flags.fw ?? 'core',
      error: {
        code: f7Err.code,
        exit_code: f7Err.exitCode,
        message: f7Err.message,
        ...(f7Err.details !== undefined ? { details: f7Err.details } : {}),
        ...(f7Err.suggestions?.length ? { suggestions: f7Err.suggestions } : {}),
      },
      warnings: [],
      next_actions: [],
    };
    process.stdout.write(JSON.stringify(env, null, 2) + '\n');
  } else {
    process.stderr.write(`Error [${f7Err.code}]: ${f7Err.message}\n`);
    if (f7Err.suggestions?.length) {
      process.stderr.write(`Suggestions:\n`);
      for (const s of f7Err.suggestions) {
        process.stderr.write(`  - ${s}\n`);
      }
    }
  }

  return f7Err.exitCode;
}
