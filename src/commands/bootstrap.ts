import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getAdapter } from '../adapters/index.ts';
import { emitSuccess } from '../cli/envelope.ts';
import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import { loadProjectConfig, writeProjectConfig } from '../core/config.ts';
import { openRegistryDb } from '../core/db.ts';
import { getCacheDir, getPackageVersion, getRegistryDir, getRepoRoot } from '../core/paths.ts';
import type { GlobalFlags, ProjectConfig } from '../core/types.ts';
import { patchMarkedBlock } from '../generators/patcher.ts';
import { writeGeneratedFile } from '../generators/writer.ts';
import { runSync } from '../sync/pipeline.ts';

export async function handleSync(flags: GlobalFlags, cmdFlags: Record<string, string | boolean | number>): Promise<ExitCode> {
  const fwAll = Boolean((flags as GlobalFlags & { fwAll?: boolean }).fwAll) || !flags.rawFw;
  const res = await runSync({
    fw: fwAll ? 'all' : flags.fw,
    fromSource: Boolean(cmdFlags['from-source']),
    fromRelease: Boolean(cmdFlags['from-release']),
    ref: typeof cmdFlags.ref === 'string' ? cmdFlags.ref : undefined,
    websiteRef: typeof cmdFlags['website-ref'] === 'string' ? cmdFlags['website-ref'] : undefined,
    iconsRef: typeof cmdFlags['icons-ref'] === 'string' ? cmdFlags['icons-ref'] : undefined,
    updateCatalog: Boolean(cmdFlags['update-catalog']),
    check: Boolean(cmdFlags.check),
    force: Boolean(cmdFlags.force),
    verbose: flags.verbose,
  });

  emitSuccess('sync', flags, res, {
    f7Version: res.f7_version,
    provenance: { upstream_shas: res.upstream_shas, refs: [typeof cmdFlags.ref === 'string' ? cmdFlags.ref : 'HEAD'] },
    warnings: res.quality_gate?.warnings ?? [],
    nextActions: [
      { command: 'f7kit about --json', reason: 'Inspect registry coverage and project status' },
      { command: 'f7kit boost --agent agy --json', reason: 'Inject compressed passive index into AGENTS.md' },
    ],
    humanRender: (d) =>
      !cmdFlags.check
        ? `Synced Framework7 v${d.f7_version} (${d.changed ? 'updated' : 'already up-to-date'}) -> ${d.registry_dir}`
        : `Upstream check: ${d.up_to_date ? 'up-to-date' : 'stale'} (local v${d.f7_version})`,
  });

  if (cmdFlags.check && !res.up_to_date) {
    return ExitCode.DRIFT_OR_QUALITY_GATE_FAILED;
  }
  return ExitCode.OK;
}

export async function handleUpdate(flags: GlobalFlags, cmdFlags: Record<string, string | boolean | number>): Promise<ExitCode> {
  const fwAll = Boolean((flags as GlobalFlags & { fwAll?: boolean }).fwAll) || !flags.rawFw;
  const syncRes = await runSync({
    fw: fwAll ? 'all' : flags.fw,
    fromSource: !Boolean(cmdFlags['from-release']),
    fromRelease: Boolean(cmdFlags['from-release']),
    ref: typeof cmdFlags.ref === 'string' ? cmdFlags.ref : undefined,
    force: Boolean(cmdFlags.force),
    verbose: flags.verbose,
  });

  const regDir = getRegistryDir(flags.ver);
  let boostOps: unknown[] = [];
  if (regDir && fs.existsSync(path.join(flags.cwd, 'package.json'))) {
    const passivePath = path.join(regDir, flags.fw, 'passive-index.md');
    if (fs.existsSync(passivePath)) {
      const passive = fs.readFileSync(passivePath, 'utf8');
      const op = patchMarkedBlock('AGENTS.md', 'f7kit', passive, { cwd: flags.cwd });
      boostOps = [op];
    }
  }

  emitSuccess(
    'update',
    flags,
    { sync: syncRes, boost_ops: boostOps },
    {
      f7Version: syncRes.f7_version,
      humanRender: () => `Updated Framework7 v${syncRes.f7_version} registry${boostOps.length ? ' and refreshed AGENTS.md' : ''}.`,
    },
  );
  return ExitCode.OK;
}

export async function handleInit(flags: GlobalFlags, cmdFlags: Record<string, string | boolean | number>): Promise<ExitCode> {
  const adapter = getAdapter(flags.fw);
  const detected = adapter.detectProject(flags.cwd);
  if (typeof cmdFlags.style === 'string') {
    detected.style = cmdFlags.style as ProjectConfig['style'];
  }

  const existing = loadProjectConfig(flags.cwd);
  if (existing && !cmdFlags.force && !cmdFlags['dry-run']) {
    throw new F7KitError(
      ExitCode.CONFLICT,
      'CONFIG_EXISTS',
      `.f7kit.json already exists at ${existing.path}. Pass --force to overwrite.`,
    );
  }

  if (!cmdFlags['dry-run']) {
    writeProjectConfig(flags.cwd, detected);
  }

  emitSuccess(
    'init',
    flags,
    { config_path: path.join(flags.cwd, '.f7kit.json'), dry_run: Boolean(cmdFlags['dry-run']), config: detected },
    {
      f7Version: detected.f7_version,
      nextActions: [{ command: 'f7kit boost --agent agy --json', reason: 'Install passive index and skills into project' }],
      humanRender: (d) => `${d.dry_run ? '[dry-run] ' : ''}Initialized .f7kit.json (${d.config.fw}, style=${d.config.style}, mode=${d.config.bundle_mode})`,
    },
  );
  return ExitCode.OK;
}

export async function handleBoost(flags: GlobalFlags, cmdFlags: Record<string, string | boolean | number>): Promise<ExitCode> {
  const regDir = getRegistryDir(flags.ver);
  if (!regDir) {
    throw new F7KitError(
      ExitCode.NOT_FOUND,
      'REGISTRY_NOT_SYNCED',
      'Cannot boost project before syncing Framework7 registry.',
      undefined,
      ['Run: f7kit sync --from-source --fw core'],
    );
  }

  const passivePath = path.join(regDir, flags.fw, 'passive-index.md');
  if (!fs.existsSync(passivePath)) {
    throw new F7KitError(ExitCode.NOT_FOUND, 'PASSIVE_INDEX_MISSING', `Missing ${passivePath}`);
  }
  const passiveContent = fs.readFileSync(passivePath, 'utf8');

  const rawAgents = String(cmdFlags.agent || 'agy')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const agents = new Set(rawAgents.includes('all') ? ['agy', 'claude', 'cursor'] : rawAgents);

  const writeOpts = {
    cwd: flags.cwd,
    dryRun: Boolean(cmdFlags['dry-run']),
    diff: Boolean(cmdFlags.diff),
    force: true,
  };

  const ops = [];
  const repoRoot = getRepoRoot();
  const skillSrcDir = path.join(repoRoot, 'skills', flags.fw === 'core' ? 'framework7-js' : `framework7-${flags.fw}`);

  if (agents.has('agy')) {
    ops.push(patchMarkedBlock('AGENTS.md', 'f7kit', passiveContent, writeOpts));
    if (fs.existsSync(path.join(skillSrcDir, 'SKILL.md'))) {
      ops.push(
        writeGeneratedFile(
          `.agents/skills/${path.basename(skillSrcDir)}/SKILL.md`,
          fs.readFileSync(path.join(skillSrcDir, 'SKILL.md'), 'utf8'),
          writeOpts,
        ),
      );
    }
  }

  if (agents.has('claude')) {
    ops.push(patchMarkedBlock('CLAUDE.md', 'f7kit', passiveContent, writeOpts));
    if (fs.existsSync(path.join(skillSrcDir, 'SKILL.md'))) {
      ops.push(
        writeGeneratedFile(
          `.claude/skills/${path.basename(skillSrcDir)}/SKILL.md`,
          fs.readFileSync(path.join(skillSrcDir, 'SKILL.md'), 'utf8'),
          writeOpts,
        ),
      );
    }
  }

  if (agents.has('cursor')) {
    const mdcName = flags.fw === 'core' ? 'framework7-js.mdc' : `framework7-${flags.fw}.mdc`;
    const globs =
      flags.fw === 'svelte'
        ? '["**/*.svelte", "**/*.js", "**/*.ts"]'
        : '["**/*.html", "**/*.f7", "**/*.f7.html", "**/*.js", "**/*.ts"]';
    const mdc = `---\ndescription: Framework7 ${flags.fw} UI rules and f7kit workflow\nglobs: ${globs}\nalwaysApply: true\n---\n\n${passiveContent}`;
    ops.push(writeGeneratedFile(`.cursor/rules/${mdcName}`, mdc, writeOpts));
  }

  const db = openRegistryDb(regDir);
  const manifest = db.getManifest();
  db.close();

  emitSuccess(
    'boost',
    flags,
    { agents: [...agents], dry_run: Boolean(cmdFlags['dry-run']), passive_bytes: Buffer.byteLength(passiveContent, 'utf8'), ops },
    {
      f7Version: manifest?.f7_version ?? null,
      nextActions: [{ command: 'f7kit audit --staged --json', reason: 'Verify existing project UI against Framework7 rules' }],
      humanRender: (d) =>
        `Boosted (${d.agents.join(', ')}): ${d.ops.map((o) => `${o.action}:${o.path}`).join(', ')}`,
    },
  );
  return ExitCode.OK;
}

export async function handleAbout(flags: GlobalFlags): Promise<ExitCode> {
  const adapter = getAdapter(flags.fw);
  const detected = loadProjectConfig(flags.cwd)?.config ?? adapter.detectProject(flags.cwd);
  const regDir = getRegistryDir(flags.ver);
  let manifest = null;
  if (regDir) {
    const db = openRegistryDb(regDir);
    manifest = db.getManifest();
    db.close();
  }

  emitSuccess(
    'about',
    flags,
    {
      f7kit_version: getPackageVersion(),
      cache_dir: getCacheDir(),
      registry_dir: regDir,
      registry_synced: Boolean(regDir),
      project: detected,
      manifest: manifest
        ? {
            f7_version: manifest.f7_version,
            built_at: manifest.built_at,
            upstream_shas: manifest.upstream_shas,
            coverage: manifest.coverage,
          }
        : null,
    },
    {
      f7Version: manifest?.f7_version ?? null,
      humanRender: (d) =>
        [
          `f7kit v${d.f7kit_version} (CLI-only, zero-MCP)`,
          `Registry: ${d.registry_synced ? `v${d.manifest?.f7_version} @ ${d.registry_dir}` : 'not synced (run f7kit sync --from-source)'}`,
          `Project: fw=${d.project.fw}, style=${d.project.style}, mode=${d.project.bundle_mode}`,
        ].join('\n'),
    },
  );
  return ExitCode.OK;
}

export async function handleDoctor(flags: GlobalFlags): Promise<ExitCode> {
  const checks: { name: string; ok: boolean; detail: string }[] = [];
  const regDir = getRegistryDir(flags.ver);
  const hasDb = Boolean(regDir && fs.existsSync(path.join(regDir, 'index.db')));
  checks.push({
    name: 'registry_index_db',
    ok: hasDb,
    detail: hasDb ? `Found at ${regDir}` : 'Not synced yet (run f7kit sync --from-source)',
  });

  let manifest = null;
  if (hasDb && regDir) {
    const db = openRegistryDb(regDir);
    manifest = db.getManifest();
    const iconsCount = db.searchIcons(undefined, 5).length;
    db.close();
    checks.push({
      name: 'quality_gate',
      ok: Boolean(manifest?.quality_gate?.passed),
      detail: manifest?.quality_gate?.passed
        ? `Passed (${manifest.coverage.components_indexed}+${manifest.coverage.pattern_components} components, ${manifest.coverage.demos_indexed} demos, ${manifest.coverage.icons_total} icons)`
        : 'Quality gate errors present',
    });
    checks.push({
      name: 'icons_catalog',
      ok: iconsCount > 0,
      detail: `${manifest?.coverage?.icons_total ?? 0} icons indexed`,
    });

    const f7MM = manifest?.f7_version?.match(/^(\d+\.\d+)/)?.[1];
    const webMM = manifest?.website_f7_version?.match(/^(\d+\.\d+)/)?.[1];
    checks.push({
      name: 'website_version_skew',
      ok: !f7MM || !webMM || f7MM === webMM,
      detail:
        f7MM && webMM && f7MM !== webMM
          ? `Skew: framework7=${manifest?.f7_version}, framework7-website=${manifest?.website_f7_version}`
          : `Aligned (${manifest?.f7_version ?? 'unknown'})`,
    });

    const detected = loadProjectConfig(flags.cwd)?.config ?? getAdapter(flags.fw).detectProject(flags.cwd);
    const projMM = detected.f7_version?.match(/^(\d+\.\d+)/)?.[1];
    if (projMM && f7MM) {
      checks.push({
        name: 'project_version_skew',
        ok: projMM === f7MM,
        detail:
          projMM === f7MM
            ? `Project framework7=${detected.f7_version} matches registry v${manifest?.f7_version}`
            : `Project uses framework7=${detected.f7_version}, registry is v${manifest?.f7_version}`,
      });
    }

    for (const fw of manifest?.frameworks ?? ['core']) {
      const skillFolder = fw === 'core' ? 'framework7-js' : `framework7-${fw}`;
      const repoCatalog = path.join(getRepoRoot(), 'skills', skillFolder, 'references/catalog.md');
      const regCatalog = path.join(regDir, fw, 'catalog.md');
      if (fs.existsSync(repoCatalog) && fs.existsSync(regCatalog)) {
        const same = fs.readFileSync(repoCatalog, 'utf8') === fs.readFileSync(regCatalog, 'utf8');
        checks.push({
          name: `repo_catalog_freshness_${fw}`,
          ok: same,
          detail: same
            ? `skills/${skillFolder}/references/catalog.md matches synced registry`
            : `Catalog drifted; run \`f7kit export catalog --fw ${fw} --out skills/${skillFolder}/references/catalog.md\``,
        });
      }
    }
  }

  const home = os.homedir();
  const ssotDir = path.join(home, '.agents/skills');
  const skillsJsonPath = path.join(home, '.gemini/config/skills.json');
  checks.push({
    name: 'ssot_skills_dir',
    ok: fs.existsSync(ssotDir),
    detail: fs.existsSync(ssotDir) ? ssotDir : 'Missing ~/.agents/skills (run ./install.sh)',
  });
  let absSkillPathOk = false;
  if (fs.existsSync(skillsJsonPath)) {
    const raw = fs.readFileSync(skillsJsonPath, 'utf8');
    absSkillPathOk = raw.includes(ssotDir) && !raw.includes('~/');
  }
  checks.push({
    name: 'agy_skills_json',
    ok: absSkillPathOk,
    detail: absSkillPathOk ? `Registered ${ssotDir} cleanly` : 'Missing or unexpanded ~ in ~/.gemini/config/skills.json',
  });

  const allOk = checks.every((c) => c.ok);
  emitSuccess(
    'doctor',
    flags,
    { healthy: allOk, checks },
    {
      f7Version: manifest?.f7_version ?? null,
      humanRender: (d) =>
        d.checks.map((c) => `[${c.ok ? 'OK' : 'WARN'}] ${c.name}: ${c.detail}`).join('\n'),
    },
  );
  return ExitCode.OK;
}
