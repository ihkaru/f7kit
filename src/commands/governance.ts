import fs from 'node:fs';
import path from 'node:path';
import { getAdapter } from '../adapters/index.ts';
import { runAudit } from '../audit/runner.ts';
import { emitSuccess } from '../cli/envelope.ts';
import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import { buildCliSchemaJson, findCommandSpec } from '../cli/registry.ts';
import { loadAnnotations, removeAnnotation, upsertAnnotation } from '../core/annotations.ts';
import { loadProjectConfig } from '../core/config.ts';
import { openRegistryDb } from '../core/db.ts';
import { getRegistryDir } from '../core/paths.ts';
import type { GlobalFlags } from '../core/types.ts';
import { requireRegistry } from './helpers.ts';

export async function handleAudit(
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const adapter = getAdapter(flags.fw);
  const project = loadProjectConfig(flags.cwd)?.config ?? adapter.detectProject(flags.cwd);
  const regDir = getRegistryDir(flags.ver);
  const db = regDir ? openRegistryDb(regDir) : null;

  try {
    const res = await runAudit({
      cwd: flags.cwd,
      paths: positionals,
      staged: Boolean(cmdFlags.staged),
      adapter,
      project,
      db,
    });

    emitSuccess('audit', flags, res, {
      f7Version: db?.getManifest()?.f7_version ?? null,
      humanRender: (d) =>
        d.issues.length === 0
          ? `Audit passed (${d.files_checked} files checked, 0 issues).`
          : d.issues
              .map((i) => `[${i.severity.toUpperCase()}] ${i.file}:${i.line}:${i.column} (${i.rule}) ${i.message}\n  fix: ${i.fix_hint}`)
              .join('\n'),
    });

    if (cmdFlags.strict && res.issues.length > 0) {
      return ExitCode.DRIFT_OR_QUALITY_GATE_FAILED;
    }
    if (res.errors > 0) {
      return ExitCode.DRIFT_OR_QUALITY_GATE_FAILED;
    }
    return ExitCode.OK;
  } finally {
    db?.close();
  }
}

export async function handleAnnotate(flags: GlobalFlags, positionals: string[]): Promise<ExitCode> {
  const slug = positionals[0]?.trim();
  const note = positionals.slice(1).join(' ').trim();
  if (!slug || !note) {
    throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_ARGS', 'Usage: f7kit annotate <slug> "<note>"');
  }
  const record = upsertAnnotation(flags.cwd, slug, note);
  emitSuccess('annotate', flags, record);
  return ExitCode.OK;
}

export async function handleAnnotations(flags: GlobalFlags, positionals: string[]): Promise<ExitCode> {
  const action = (positionals[0] || 'list').toLowerCase();
  if (action === 'list') {
    const items = loadAnnotations(flags.cwd);
    emitSuccess('annotations', flags, { total: items.length, items });
    return ExitCode.OK;
  }
  if (action === 'rm') {
    const slug = positionals[1]?.trim();
    if (!slug) {
      throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_SLUG', 'Usage: f7kit annotations rm <slug>');
    }
    const removed = removeAnnotation(flags.cwd, slug);
    if (!removed) {
      throw new F7KitError(ExitCode.NOT_FOUND, 'ANNOTATION_NOT_FOUND', `No annotation for '${slug}'.`);
    }
    emitSuccess('annotations', flags, { removed: true, slug });
    return ExitCode.OK;
  }
  throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'UNKNOWN_ACTION', `Unknown action '${action}'. Use list or rm.`);
}

export async function handleSchema(flags: GlobalFlags, positionals: string[]): Promise<ExitCode> {
  const cmdName = positionals[0]?.trim();
  if (cmdName && !findCommandSpec(cmdName)) {
    throw new F7KitError(ExitCode.NOT_FOUND, 'COMMAND_NOT_FOUND', `Unknown command '${cmdName}'.`);
  }
  const schema = buildCliSchemaJson(cmdName);
  emitSuccess('schema', flags, schema);
  return ExitCode.OK;
}

export async function handleExport(
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const artifact = positionals[0]?.trim();
  if (!artifact) {
    throw new F7KitError(
      ExitCode.USAGE_OR_VALIDATION_ERROR,
      'MISSING_ARTIFACT',
      'Usage: f7kit export <llms-txt|llms-full|passive-index|catalog>',
    );
  }
  const fileMap: Record<string, string> = {
    'llms-txt': 'llms.txt',
    'llms-full': 'llms-full.txt',
    'passive-index': 'passive-index.md',
    catalog: 'catalog.md',
  };
  const relFile = fileMap[artifact];
  if (!relFile) {
    throw new F7KitError(
      ExitCode.USAGE_OR_VALIDATION_ERROR,
      'UNKNOWN_ARTIFACT',
      `Unknown artifact '${artifact}'. Expected: llms-txt, llms-full, passive-index, catalog.`,
    );
  }

  const { registryDir, db, f7Version } = requireRegistry(flags);
  db.close();
  const srcPath = path.join(registryDir, flags.fw, relFile);
  if (!fs.existsSync(srcPath)) {
    throw new F7KitError(ExitCode.NOT_FOUND, 'ARTIFACT_MISSING', `Artifact not found at ${srcPath}`);
  }
  const content = fs.readFileSync(srcPath, 'utf8');

  if (typeof cmdFlags.out === 'string') {
    const outPath = path.resolve(flags.cwd, cmdFlags.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, content, 'utf8');
    emitSuccess('export', flags, { artifact, out: outPath, bytes: Buffer.byteLength(content, 'utf8') }, { f7Version });
    return ExitCode.OK;
  }

  if (flags.json) {
    emitSuccess('export', flags, { artifact, content, bytes: Buffer.byteLength(content, 'utf8') }, { f7Version });
  } else {
    process.stdout.write(content);
  }
  return ExitCode.OK;
}
