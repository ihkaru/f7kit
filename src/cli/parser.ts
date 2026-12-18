import { ExitCode, F7KitError } from './exit-codes.ts';
import { COMMAND_SPECS, GLOBAL_FLAGS, findCommandSpec, type FlagSchema } from './registry.ts';
import type { FrameworkId, GlobalFlags } from '../core/types.ts';

export interface ParsedArgs {
  command: string;
  positionals: string[];
  globalFlags: GlobalFlags;
  commandFlags: Record<string, string | boolean | number>;
  stdinJson?: unknown;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function closestMatches(input: string, candidates: string[], maxDist = 3): string[] {
  return candidates
    .map((c) => ({ c, d: levenshtein(input, c) }))
    .filter((x) => x.d <= maxDist)
    .sort((a, b) => a.d - b.d)
    .slice(0, 3)
    .map((x) => x.c);
}

export function normalizeFramework(raw?: string, allowAll = false): FrameworkId {
  if (!raw || raw === 'core' || raw === 'js' || raw === 'vanilla') return 'core';
  if (raw === 'svelte' || raw === 'vue' || raw === 'react') return raw;
  if (allowAll && raw === 'all') return 'core';
  throw new F7KitError(
    ExitCode.USAGE_OR_VALIDATION_ERROR,
    'INVALID_FRAMEWORK',
    `Unsupported --fw value '${raw}'.`,
    { allowed: ['core', 'js', 'vanilla', 'svelte', 'vue', 'react', ...(allowAll ? ['all'] : [])] },
  );
}

export function parseArgv(argv: string[]): ParsedArgs {
  const globalFlags: GlobalFlags = {
    json: false,
    fw: 'core',
    cwd: process.cwd(),
    nonInteractive: false,
    noColor: Boolean(process.env.NO_COLOR),
    quiet: false,
    verbose: false,
    help: false,
    version: false,
  };

  // Pre-scan --json and --fw so even usage errors emit proper JSON envelope
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === '--json') globalFlags.json = true;
    if (t === '--no-color') globalFlags.noColor = true;
    if (t === '--fw' && argv[i + 1]) globalFlags.rawFw = argv[i + 1];
    if (t.startsWith('--fw=')) globalFlags.rawFw = t.slice(5);
  }

  let command = '';
  const rawTokens: string[] = [];
  for (const tok of argv) {
    if (!command && !tok.startsWith('-')) {
      command = tok;
    } else {
      rawTokens.push(tok);
    }
  }

  if (!command) {
    // Check if -h / --help / -v / --version
    if (argv.includes('-v') || argv.includes('--version')) {
      globalFlags.version = true;
      return { command: 'version', positionals: [], globalFlags, commandFlags: {} };
    }
    globalFlags.help = true;
    return { command: 'help', positionals: [], globalFlags, commandFlags: {} };
  }

  if (command === 'help') {
    globalFlags.help = true;
    return {
      command: 'help',
      positionals: rawTokens.filter((t) => !t.startsWith('-')),
      globalFlags,
      commandFlags: {},
    };
  }

  const spec = findCommandSpec(command);
  if (!spec) {
    const suggestions = closestMatches(
      command,
      COMMAND_SPECS.map((c) => c.name),
    );
    throw new F7KitError(
      ExitCode.USAGE_OR_VALIDATION_ERROR,
      'UNKNOWN_COMMAND',
      `Unknown command '${command}'.`,
      { command },
      suggestions.map((s) => `Did you mean: f7kit ${s}?`),
    );
  }

  const allowedMap = new Map<string, FlagSchema>();
  const aliasMap = new Map<string, FlagSchema>();
  for (const f of [...GLOBAL_FLAGS, ...spec.flags]) {
    allowedMap.set(f.name, f);
    if (f.alias) aliasMap.set(f.alias, f);
  }

  const commandFlags: Record<string, string | boolean | number> = {};
  const positionals: string[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (tok === '--') {
      positionals.push(...rawTokens.slice(i + 1));
      break;
    }
    if (!tok.startsWith('-') || tok === '-') {
      positionals.push(tok);
      continue;
    }

    let flagSchema: FlagSchema | undefined;
    let inlineVal: string | undefined;

    if (tok.startsWith('--')) {
      const eqIdx = tok.indexOf('=');
      const flagName = eqIdx >= 0 ? tok.slice(2, eqIdx) : tok.slice(2);
      if (eqIdx >= 0) inlineVal = tok.slice(eqIdx + 1);
      flagSchema = allowedMap.get(flagName);
      if (!flagSchema) {
        const suggestions = closestMatches(flagName, [...allowedMap.keys()]);
        throw new F7KitError(
          ExitCode.USAGE_OR_VALIDATION_ERROR,
          'UNKNOWN_FLAG',
          `Unknown flag '--${flagName}' for command '${command}'.`,
          { command, flag: `--${flagName}` },
          suggestions.map((s) => `Did you mean: --${s}?`),
        );
      }
    } else {
      const short = tok.slice(1);
      flagSchema = aliasMap.get(short);
      if (!flagSchema) {
        throw new F7KitError(
          ExitCode.USAGE_OR_VALIDATION_ERROR,
          'UNKNOWN_FLAG',
          `Unknown short flag '-${short}' for command '${command}'.`,
          { command, flag: `-${short}` },
        );
      }
    }

    let rawVal: string | boolean | number;
    if (flagSchema.type === 'boolean') {
      if (inlineVal !== undefined) {
        rawVal = inlineVal === 'true' || inlineVal === '1';
      } else {
        rawVal = true;
      }
    } else {
      const next = inlineVal ?? rawTokens[++i];
      if (next === undefined || (next.startsWith('--') && inlineVal === undefined)) {
        throw new F7KitError(
          ExitCode.USAGE_OR_VALIDATION_ERROR,
          'MISSING_FLAG_VALUE',
          `Flag '--${flagSchema.name}' requires a ${flagSchema.type} value.`,
        );
      }
      if (flagSchema.type === 'number') {
        const num = Number(next);
        if (!Number.isFinite(num)) {
          throw new F7KitError(
            ExitCode.USAGE_OR_VALIDATION_ERROR,
            'INVALID_FLAG_VALUE',
            `Flag '--${flagSchema.name}' must be a valid number, got '${next}'.`,
          );
        }
        rawVal = num;
      } else {
        if (flagSchema.enum && !flagSchema.enum.includes(next)) {
          throw new F7KitError(
            ExitCode.USAGE_OR_VALIDATION_ERROR,
            'INVALID_FLAG_VALUE',
            `Flag '--${flagSchema.name}' must be one of [${flagSchema.enum.join(', ')}], got '${next}'.`,
          );
        }
        rawVal = next;
      }
    }

    const isCommandFlag = spec.flags.some((f) => f.name === flagSchema!.name);
    if (isCommandFlag) {
      commandFlags[flagSchema.name] = rawVal;
      continue;
    }

    switch (flagSchema.name) {
      case 'json':
        globalFlags.json = Boolean(rawVal);
        break;
      case 'fw':
        globalFlags.rawFw = String(rawVal);
        if (String(rawVal) === 'all') {
          if (command !== 'sync' && command !== 'update') {
            throw new F7KitError(
              ExitCode.USAGE_OR_VALIDATION_ERROR,
              'INVALID_FRAMEWORK',
              `'--fw all' is only supported on 'sync' and 'update'.`,
            );
          }
          (globalFlags as GlobalFlags & { fwAll?: boolean }).fwAll = true;
          globalFlags.fw = 'core';
        } else {
          globalFlags.fw = normalizeFramework(String(rawVal));
        }
        break;
      case 'ver':
        globalFlags.ver = String(rawVal);
        break;
      case 'fields':
        globalFlags.fields = String(rawVal)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        break;
      case 'max-tokens':
        globalFlags.maxTokens = Number(rawVal);
        break;
      case 'cwd':
        globalFlags.cwd = String(rawVal);
        break;
      case 'non-interactive':
        globalFlags.nonInteractive = Boolean(rawVal);
        break;
      case 'no-color':
        globalFlags.noColor = Boolean(rawVal);
        break;
      case 'quiet':
        globalFlags.quiet = Boolean(rawVal);
        break;
      case 'verbose':
        globalFlags.verbose = Boolean(rawVal);
        break;
      case 'help':
        globalFlags.help = Boolean(rawVal);
        break;
      case 'version':
        globalFlags.version = Boolean(rawVal);
        break;
      default:
        commandFlags[flagSchema.name] = rawVal;
        break;
    }
  }

  return { command, positionals, globalFlags, commandFlags };
}
