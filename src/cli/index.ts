import fs from 'node:fs';
import path from 'node:path';
import { emitError, emitSuccess } from '../cli/envelope.ts';
import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import { parseArgv } from '../cli/parser.ts';
import { renderHelp } from '../cli/registry.ts';
import { loadProjectConfig } from '../core/config.ts';
import { getPackageVersion } from '../core/paths.ts';
import type { FrameworkId } from '../core/types.ts';
import {
  handleAbout,
  handleBoost,
  handleDoctor,
  handleInit,
  handleSync,
  handleUpdate,
} from '../commands/bootstrap.ts';
import {
  handleApi,
  handleDemo,
  handleGet,
  handleIcons,
  handleList,
  handleRecommend,
  handleSearch,
  handleVars,
} from '../commands/discovery.ts';
import {
  handleAnnotate,
  handleAnnotations,
  handleAudit,
  handleDiff,
  handleExport,
  handleSchema,
} from '../commands/governance.ts';
import { handleAdd, handleMake } from '../commands/make.ts';

function autoDetectFramework(cwd: string): FrameworkId {
  const cfg = loadProjectConfig(cwd);
  if (cfg?.config?.fw) return cfg.config.fw;
  const pkgPath = path.join(path.resolve(cwd), 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (deps['framework7-svelte']) return 'svelte';
    } catch {
      // ignore invalid package.json
    }
  }
  return 'core';
}

export async function runCli(argv: string[]): Promise<ExitCode> {
  let command = 'unknown';
  let globalFlags = {
    json: argv.includes('--json'),
    fw: 'core' as FrameworkId,
    cwd: process.cwd(),
    nonInteractive: false,
    noColor: Boolean(process.env.NO_COLOR),
    quiet: false,
    verbose: false,
    help: false,
    version: false,
  };

  try {
    const parsed = parseArgv(argv);
    command = parsed.command;
    if (!parsed.globalFlags.rawFw && command !== 'sync' && command !== 'update') {
      parsed.globalFlags.fw = autoDetectFramework(parsed.globalFlags.cwd);
    }
    globalFlags = { ...parsed.globalFlags };

    if (command === 'version' || globalFlags.version) {
      if (globalFlags.json) {
        emitSuccess('version', parsed.globalFlags, { version: getPackageVersion() });
      } else {
        process.stdout.write(`f7kit v${getPackageVersion()}\n`);
      }
      return ExitCode.OK;
    }

    if (command === 'help' || globalFlags.help) {
      const target = command === 'help' ? parsed.positionals[0] : command;
      const helpText = renderHelp(target);
      if (globalFlags.json) {
        emitSuccess('help', parsed.globalFlags, { text: helpText });
      } else {
        process.stdout.write(helpText);
      }
      return ExitCode.OK;
    }

    switch (command) {
      case 'sync':
        return await handleSync(parsed.globalFlags, parsed.commandFlags);
      case 'update':
        return await handleUpdate(parsed.globalFlags, parsed.commandFlags);
      case 'init':
        return await handleInit(parsed.globalFlags, parsed.commandFlags);
      case 'boost':
        return await handleBoost(parsed.globalFlags, parsed.commandFlags);
      case 'doctor':
        return await handleDoctor(parsed.globalFlags);
      case 'about':
        return await handleAbout(parsed.globalFlags);
      case 'search':
        return await handleSearch(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      case 'list':
        return await handleList(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      case 'get':
        return await handleGet(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      case 'demo':
        return await handleDemo(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      case 'api':
        return await handleApi(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      case 'vars':
        return await handleVars(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      case 'icons':
        return await handleIcons(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      case 'recommend':
        return await handleRecommend(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      case 'add':
        return await handleAdd(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      case 'audit':
        return await handleAudit(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      case 'annotate':
        return await handleAnnotate(parsed.globalFlags, parsed.positionals);
      case 'annotations':
        return await handleAnnotations(parsed.globalFlags, parsed.positionals);
      case 'schema':
        return await handleSchema(parsed.globalFlags, parsed.positionals);
      case 'export':
        return await handleExport(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      case 'diff':
        return await handleDiff(parsed.globalFlags, parsed.positionals, parsed.commandFlags);
      default:
        if (command.startsWith('make:')) {
          return await handleMake(command, parsed.globalFlags, parsed.positionals, parsed.commandFlags);
        }
        throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'UNKNOWN_COMMAND', `Unknown command '${command}'.`);
    }
  } catch (err) {
    return emitError(command, globalFlags, err);
  }
}
