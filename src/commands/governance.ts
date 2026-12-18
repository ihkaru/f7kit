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

function diffSets(fromArr: string[], toArr: string[]): { added: string[]; removed: string[] } {
  const fromSet = new Set(fromArr);
  const toSet = new Set(toArr);
  return {
    added: toArr.filter((x) => !fromSet.has(x)).sort(),
    removed: fromArr.filter((x) => !toSet.has(x)).sort(),
  };
}

function collectRegistryKeys(regDir: string, fw: GlobalFlags['fw']): Record<string, string[]> {
  const db = openRegistryDb(regDir);
  try {
    const components = (db.db.query('SELECT slug FROM components WHERE fw = ?').all(fw) as { slug: string }[]).map((r) => r.slug);
    const modules = (db.db.query('SELECT name FROM modules').all() as { name: string }[]).map((r) => r.name);
    const docs = (db.db.query('SELECT slug FROM docs WHERE fw = ?').all(fw) as { slug: string }[]).map((r) => r.slug);
    const demos = (db.db.query('SELECT slug FROM demos WHERE fw = ?').all(fw) as { slug: string }[]).map((r) => r.slug);
    const apis = (db.db.query('SELECT component_slug, kind, name FROM apis').all() as { component_slug: string; kind: string; name: string }[]).map(
      (r) => `${r.component_slug}:${r.kind}:${r.name}`,
    );
    const css_vars = (db.db.query('SELECT component_slug, theme, name FROM css_vars').all() as { component_slug: string; theme: string; name: string }[]).map(
      (r) => `${r.component_slug}:${r.theme}:${r.name}`,
    );
    const icons = (db.db.query('SELECT name FROM icons').all() as { name: string }[]).map((r) => r.name);
    const wrappers = (db.db.query('SELECT name FROM wrappers WHERE fw = ?').all(fw) as { name: string }[]).map((r) => r.name);
    return { components, wrappers, modules, docs, demos, apis, css_vars, icons };
  } finally {
    db.close();
  }
}

export async function handleDiff(
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const fromVer = positionals[0]?.trim();
  const toVer = positionals[1]?.trim();
  if (!fromVer || !toVer) {
    throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_ARGS', 'Usage: f7kit diff <from-ver> <to-ver>');
  }

  const fromDir = getRegistryDir(fromVer);
  if (!fromDir) {
    throw new F7KitError(
      ExitCode.NOT_FOUND,
      'REGISTRY_VERSION_NOT_FOUND',
      `Synced registry for '${fromVer}' not found.`,
      { ver: fromVer },
      [`Run: f7kit sync --from-source --ref ${fromVer}`],
    );
  }
  const toDir = getRegistryDir(toVer);
  if (!toDir) {
    throw new F7KitError(
      ExitCode.NOT_FOUND,
      'REGISTRY_VERSION_NOT_FOUND',
      `Synced registry for '${toVer}' not found.`,
      { ver: toVer },
      [`Run: f7kit sync --from-source --ref ${toVer}`],
    );
  }

  const fromKeys = collectRegistryKeys(fromDir, flags.fw);
  const toKeys = collectRegistryKeys(toDir, flags.fw);

  const categories = ['components', 'wrappers', 'modules', 'docs', 'demos', 'apis', 'css_vars', 'icons'] as const;
  const details: Record<string, { added: string[]; removed: string[] }> = {};
  const summary: Record<string, { added: number; removed: number }> = {};
  let hasChanges = false;

  for (const cat of categories) {
    const d = diffSets(fromKeys[cat], toKeys[cat]);
    details[cat] = d;
    summary[cat] = { added: d.added.length, removed: d.removed.length };
    if (d.added.length > 0 || d.removed.length > 0) hasChanges = true;
  }

  const hasBreakingRemovals =
    summary.components.removed > 0 ||
    summary.wrappers.removed > 0 ||
    summary.modules.removed > 0 ||
    summary.apis.removed > 0 ||
    summary.css_vars.removed > 0;

  const payload = cmdFlags['summary-only']
    ? { from: fromVer, to: toVer, has_changes: hasChanges, has_breaking_removals: hasBreakingRemovals, summary }
    : { from: fromVer, to: toVer, has_changes: hasChanges, has_breaking_removals: hasBreakingRemovals, summary, diff: details };

  emitSuccess('diff', flags, payload, {
    humanRender: () =>
      [
        `Diff ${fromVer} -> ${toVer} (changes=${hasChanges}, breaking_removals=${hasBreakingRemovals})`,
        ...categories.map((c) => `  ${c.padEnd(12)} +${summary[c].added} / -${summary[c].removed}`),
      ].join('\n'),
  });
  return ExitCode.OK;
}
