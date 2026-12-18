import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import { UI_ALIASES } from '../core/aliases.ts';
import { F7Database, type RegistryBundle } from '../core/db.ts';
import { buildCatalogMarkdown, buildLlmsFullTxt, buildLlmsTxt, buildPassiveIndex } from '../core/emitters.ts';
import { getRegistriesDir, getRegistryDir, getRepoRoot } from '../core/paths.ts';
import { runQualityGate } from '../core/quality-gate.ts';
import type { ComponentRecord, DocRecord, FrameworkId, Manifest } from '../core/types.ts';
import {
  PATTERN_COMPONENTS,
  dirToComponentSlug,
  resolveDemoParentSlug,
} from '../adapters/core/crosswalk.ts';
import { checkRemoteShas, downloadReleaseRegistry, syncSparseRepo, UPSTREAM_REPOS } from './fetch.ts';

export interface SyncOptions {
  fw: FrameworkId;
  fromSource?: boolean;
  fromRelease?: boolean;
  ref?: string;
  websiteRef?: string;
  iconsRef?: string;
  updateCatalog?: boolean;
  check?: boolean;
  force?: boolean;
  verbose?: boolean;
}

export interface SyncResult {
  changed: boolean;
  up_to_date: boolean;
  f7_version: string;
  registry_dir: string;
  upstream_shas: Record<string, string>;
  coverage?: Manifest['coverage'];
  quality_gate?: Manifest['quality_gate'];
}

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

export async function runSync(opts: SyncOptions): Promise<SyncResult> {
  if (opts.fw !== 'core') {
    throw new F7KitError(
      ExitCode.USAGE_OR_VALIDATION_ERROR,
      'ADAPTER_NOT_READY',
      `Framework '${opts.fw}' sync adapter is scheduled for Fase 5. Use --fw core (aliases: js, vanilla).`,
    );
  }

  if (opts.fromRelease) {
    const { version, registryDir } = await downloadReleaseRegistry(opts.ref);
    const manifestPath = path.join(registryDir, 'manifest.json');
    const manifest = fs.existsSync(manifestPath)
      ? (JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Manifest)
      : null;
    return {
      changed: true,
      up_to_date: true,
      f7_version: version,
      registry_dir: registryDir,
      upstream_shas: manifest?.upstream_shas ?? {},
      coverage: manifest?.coverage,
      quality_gate: manifest?.quality_gate,
    };
  }

  const remoteShas = await checkRemoteShas({
    f7Ref: opts.ref,
    websiteRef: opts.websiteRef,
    iconsRef: opts.iconsRef,
  });
  const currentRegDir = getRegistryDir();
  const currentManifest: Manifest | null =
    currentRegDir && fs.existsSync(path.join(currentRegDir, 'manifest.json'))
      ? (JSON.parse(fs.readFileSync(path.join(currentRegDir, 'manifest.json'), 'utf8')) as Manifest)
      : null;

  const shasMatch =
    currentManifest !== null &&
    Object.entries(remoteShas).every(([k, v]) => currentManifest.upstream_shas?.[k] === v);

  if (opts.check) {
    return {
      changed: false,
      up_to_date: shasMatch,
      f7_version: currentManifest?.f7_version ?? 'unknown',
      registry_dir: currentRegDir ?? '',
      upstream_shas: remoteShas,
      coverage: currentManifest?.coverage,
      quality_gate: currentManifest?.quality_gate,
    };
  }

  if (shasMatch && !opts.force && currentRegDir && fs.existsSync(path.join(currentRegDir, 'index.db'))) {
    return {
      changed: false,
      up_to_date: true,
      f7_version: currentManifest!.f7_version,
      registry_dir: currentRegDir,
      upstream_shas: remoteShas,
      coverage: currentManifest!.coverage,
      quality_gate: currentManifest!.quality_gate,
    };
  }

  // Fetch all 3 sparse upstream repos in parallel
  const syncedRepos = await Promise.all(
    UPSTREAM_REPOS.map((repo) => {
      const refOverride =
        repo.id === 'framework7'
          ? opts.ref
          : repo.id === 'framework7-website'
            ? opts.websiteRef
            : opts.iconsRef;
      return syncSparseRepo(repo, refOverride, opts.verbose);
    }),
  );
  const repoMap = Object.fromEntries(syncedRepos.map((r, idx) => [UPSTREAM_REPOS[idx].id, r]));

  const f7Dir = repoMap['framework7'].path;
  const websiteDir = repoMap['framework7-website'].path;
  const iconsDir = repoMap['framework7-icons'].path;
  const coreDir = path.join(f7Dir, 'src/core');

  const f7Pkg = JSON.parse(fs.readFileSync(path.join(f7Dir, 'package.json'), 'utf8'));
  let f7Version = String(f7Pkg.version || '');
  let f7ReleaseDate = String(f7Pkg.releaseDate || '');
  if (!f7Version || f7Version === '0.0.0') {
    const changelogPath = path.join(f7Dir, 'CHANGELOG.md');
    if (fs.existsSync(changelogPath)) {
      const cl = fs.readFileSync(changelogPath, 'utf8').slice(0, 1024);
      const m = cl.match(/^#+\s*\[(\d+\.\d+\.\d+)\][^(\n]*(?:\((\d{4}-\d{2}-\d{2})\))?/m);
      if (m) {
        f7Version = m[1];
        if (!f7ReleaseDate && m[2]) f7ReleaseDate = m[2];
      }
    }
  }
  if (!f7Version || f7Version === '0.0.0') {
    f7Version = opts.ref && opts.ref !== 'HEAD' ? opts.ref.replace(/^v/, '') : '9.4.0';
  }
  const versionTag = f7Version.startsWith('v') ? f7Version : `v${f7Version}`;

  // Lazy-load parsers only here!
  const [
    { scanCoreInventory },
    { parseAllComponentDts },
    { parseAllCssVars },
    { parseDocsMenu },
    { renderPugDoc },
    { htmlToDocMarkdown },
    { parseCoreDemos },
    { parseIconsCatalog },
  ] = await Promise.all([
    import('../parsers/modules.ts'),
    import('../parsers/dts.ts'),
    import('../parsers/less-vars.ts'),
    import('../parsers/menu.ts'),
    import('../parsers/pug.ts'),
    import('../parsers/html-to-md.ts'),
    import('../parsers/demo.ts'),
    import('../parsers/icons.ts'),
  ]);

  // 1. Scan core components & modules
  const { componentDirs, modules } = scanCoreInventory(coreDir);
  const dirNames = componentDirs.map((c) => c.dirName);
  const knownModuleNames = new Set([
    ...dirNames,
    ...modules.map((m) => m.name),
    'sheet-modal',
    'action-sheet',
    'login-screen',
    'photo-browser',
    'color-picker',
    'smart-select',
    'range-slider',
    'list-index',
    'contacts-list',
    'virtual-list',
    'data-table',
    'text-editor',
    'area-chart',
    'pie-chart',
    'infinite-scroll',
    'pull-to-refresh',
  ]);

  // 2. Parse .d.ts APIs
  const apis = await parseAllComponentDts(coreDir, dirNames, dirToComponentSlug);

  // 3. Parse *-vars.less CSS variables
  const { cssVars, nonEmptyFiles, parsedFiles, componentsWithCssVars } = await parseAllCssVars(
    coreDir,
    websiteDir,
    dirNames,
    dirToComponentSlug,
  );

  // 4. Parse _docs-menu.pug taxonomy
  const menuEntries = await parseDocsMenu(path.join(websiteDir, 'src/pug/_docs-menu.pug'));
  const menuBySlug = new Map(menuEntries.map((m) => [m.slug, m]));

  // 5. Parse all src/pug/docs/*.pug
  const docsPugDir = path.join(websiteDir, 'src/pug/docs');
  const docFiles = fs
    .readdirSync(docsPugDir)
    .filter((f) => f.endsWith('.pug'))
    .sort();

  const docs: DocRecord[] = [];
  for (const file of docFiles) {
    const slug = file.replace(/\.pug$/, '');
    const fullPath = path.join(docsPugDir, file);
    const rawPug = fs.readFileSync(fullPath, 'utf8');
    const html = await renderPugDoc(fullPath, {
      websiteDir,
      f7Version,
      f7ReleaseDate,
      componentsWithCssVars,
    });
    const parsed = await htmlToDocMarkdown(html);
    const menuMeta = menuBySlug.get(slug);
    docs.push({
      fw: 'core',
      slug,
      title: parsed.title,
      category: menuMeta?.category ?? 'Reference',
      menu_order: menuMeta?.order ?? 999,
      summary: parsed.summary,
      markdown: parsed.markdown,
      sections: parsed.sections,
      props_tables: parsed.props_tables,
      code_blocks: parsed.code_blocks,
      source_path: `src/pug/docs/${file}`,
      source_hash: sha256(rawPug),
    });
  }

  const docsBySlug = new Map(docs.map((d) => [d.slug, d]));

  // 6. Build unified component records (68 dir components + 3 pattern components = 71)
  const knownComponentSlugs = new Set<string>([
    ...componentDirs.map((c) => dirToComponentSlug(c.dirName)),
    ...PATTERN_COMPONENTS.map((p) => p.slug),
  ]);

  // 7. Parse demos
  const demos = parseCoreDemos(
    f7Dir,
    websiteDir,
    (demoSlug) => resolveDemoParentSlug(demoSlug, knownComponentSlugs),
    knownModuleNames,
    'core',
  );

  const cssCountBySlug = new Map<string, number>();
  for (const v of cssVars) {
    cssCountBySlug.set(v.component_slug, (cssCountBySlug.get(v.component_slug) ?? 0) + 1);
  }
  const demoCountBySlug = new Map<string, number>();
  for (const d of demos) {
    demoCountBySlug.set(d.component_slug, (demoCountBySlug.get(d.component_slug) ?? 0) + 1);
  }

  const components: ComponentRecord[] = componentDirs.map((cd) => {
    const slug = dirToComponentSlug(cd.dirName);
    const docSlug = cd.dirName === 'modal' ? null : docsBySlug.has(slug) ? slug : docsBySlug.has(cd.dirName) ? cd.dirName : null;
    const doc = docSlug ? docsBySlug.get(docSlug) : undefined;
    const name =
      doc?.title ||
      cd.dirName
        .split('-')
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(' ');
    const related =
      cd.dirName === 'modal'
        ? ['dialog', 'popup', 'popover', 'action-sheet', 'sheet-modal', 'login-screen', 'toast', 'notification']
        : [];
    return {
      fw: 'core',
      slug,
      name,
      dir_name: cd.dirName,
      doc_slug: docSlug,
      kind: cd.kind,
      category: doc?.category ?? 'Components',
      summary: doc?.summary ?? `Framework7 ${name} component (${cd.kind})`,
      has_js: cd.hasJs,
      import_name: cd.importName,
      css_var_count: cssCountBySlug.get(slug) ?? 0,
      demo_count: demoCountBySlug.get(slug) ?? 0,
      related,
      source_path: cd.sourcePath,
      source_hash: cd.sourceHash,
    };
  });

  for (const pat of PATTERN_COMPONENTS) {
    const doc = docsBySlug.get(pat.slug);
    components.push({
      fw: 'core',
      slug: pat.slug,
      name: doc?.title || pat.name,
      dir_name: null,
      doc_slug: doc ? pat.slug : null,
      kind: 'pattern',
      category: doc?.category ?? 'Components',
      summary: doc?.summary || pat.summary,
      has_js: false,
      import_name: null,
      css_var_count: cssCountBySlug.get(pat.slug) ?? 0,
      demo_count: demoCountBySlug.get(pat.slug) ?? 0,
      related: [pat.parentSlug],
      source_path: doc ? doc.source_path : 'src/pug/_docs-menu.pug',
      source_hash: doc ? doc.source_hash : sha256(pat.slug),
    });
  }

  // 8. Parse icons
  const icons = parseIconsCatalog(iconsDir);

  // 9. Build emitters
  const emitterInput = { f7Version, fw: 'core', components, modules, docs, demos };
  const passiveIndex = buildPassiveIndex(emitterInput);
  const catalogMd = buildCatalogMarkdown(emitterInput);
  const llmsTxt = buildLlmsTxt(emitterInput);
  const llmsFullTxt = buildLlmsFullTxt(emitterInput);

  // 10. Quality Gate
  const expectedDemoSlugs = [
    ...new Set([
      ...fs.readdirSync(path.join(f7Dir, 'kitchen-sink/core/pages')).filter((f) => f.endsWith('.html')).map((f) => f.replace(/\.html$/, '')),
      ...(fs.existsSync(path.join(websiteDir, 'src/pug/docs-demos/core'))
        ? fs
            .readdirSync(path.join(websiteDir, 'src/pug/docs-demos/core'))
            .filter((f) => f.endsWith('.f7.html') && !f.startsWith('_'))
            .map((f) => f.replace(/\.f7\.html$/, ''))
        : []),
    ]),
  ];

  const expectedModuleDirs = fs
    .readdirSync(path.join(coreDir, 'modules'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort();

  const gate = runQualityGate({
    expectedComponentDirs: dirNames,
    expectedModuleDirs,
    expectedDocSlugs: docFiles.map((f) => f.replace(/\.pug$/, '')),
    expectedMenuDocSlugs: menuEntries.map((m) => m.slug),
    expectedDemoSlugs,
    expectedCssVarDirs: nonEmptyFiles,
    parsedCssVarDirs: parsedFiles,
    components,
    modules,
    docs,
    demos,
    cssVars,
    apisCount: apis.length,
    minApis: 500,
    minCssVars: 500,
    iconsCount: icons.length,
    passiveIndex,
  });

  // Check framework7 vs framework7-website major.minor skew
  let websiteF7Version: string | null = null;
  try {
    const webPkg = JSON.parse(fs.readFileSync(path.join(websiteDir, 'package.json'), 'utf8'));
    if (typeof webPkg?.dependencies?.framework7 === 'string') {
      websiteF7Version = webPkg.dependencies.framework7.replace(/^[\^~>=<]+/, '');
    }
  } catch {
    websiteF7Version = null;
  }
  const f7MM = f7Version.match(/^(\d+\.\d+)/)?.[1];
  const webMM = websiteF7Version?.match(/^(\d+\.\d+)/)?.[1];
  if (f7MM && webMM && f7MM !== webMM) {
    gate.warnings.push(
      `Upstream version skew: framework7 is ${f7Version} while framework7-website targets ${websiteF7Version}`,
    );
  }

  if (!gate.passed) {
    throw new F7KitError(
      ExitCode.DRIFT_OR_QUALITY_GATE_FAILED,
      'QUALITY_GATE_FAILED',
      `Sync quality gate failed with ${gate.errors.length} error(s).`,
      { errors: gate.errors, warnings: gate.warnings, coverage: gate.coverage },
    );
  }

  const upstreamShas = {
    framework7: repoMap['framework7'].sha,
    'framework7-website': repoMap['framework7-website'].sha,
    'framework7-icons': repoMap['framework7-icons'].sha,
  };

  const manifest: Manifest = {
    schema_version: 1,
    f7_version: f7Version,
    website_f7_version: websiteF7Version,
    ref: opts.ref || 'HEAD',
    built_at: new Date().toISOString(),
    frameworks: ['core'],
    upstream_shas: upstreamShas,
    coverage: gate.coverage,
    quality_gate: {
      passed: gate.passed,
      errors: gate.errors,
      warnings: gate.warnings,
    },
  };

  const bundle: RegistryBundle = {
    manifest,
    fw: 'core',
    components,
    modules,
    docs,
    apis,
    cssVars,
    demos,
    icons,
    aliases: UI_ALIASES,
  };

  // 11. Atomic write to ~/.cache/f7kit/registries/<versionTag>
  const registriesDir = getRegistriesDir();
  fs.mkdirSync(registriesDir, { recursive: true });
  const targetDir = path.join(registriesDir, versionTag);
  const tmpDir = path.join(registriesDir, `.tmp-${versionTag}-${Date.now()}`);
  fs.mkdirSync(path.join(tmpDir, 'core/components'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'core/docs'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'core/demos'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'icons'), { recursive: true });

  fs.writeFileSync(path.join(tmpDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'aliases.json'), JSON.stringify(UI_ALIASES, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'modules.json'), JSON.stringify(modules, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'icons/f7-icons.json'), JSON.stringify(icons, null, 2) + '\n', 'utf8');

  fs.writeFileSync(path.join(tmpDir, 'core/registry.json'), JSON.stringify(components, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'core/passive-index.md'), passiveIndex, 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'core/catalog.md'), catalogMd, 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'core/llms.txt'), llmsTxt, 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'core/llms-full.txt'), llmsFullTxt, 'utf8');

  for (const c of components) {
    fs.writeFileSync(path.join(tmpDir, `core/components/${c.slug}.json`), JSON.stringify(c, null, 2) + '\n', 'utf8');
  }
  for (const d of docs) {
    fs.writeFileSync(path.join(tmpDir, `core/docs/${d.slug}.md`), d.markdown, 'utf8');
  }
  for (const dm of demos) {
    fs.writeFileSync(path.join(tmpDir, `core/demos/${dm.slug}.json`), JSON.stringify(dm, null, 2) + '\n', 'utf8');
  }

  const db = new F7Database(path.join(tmpDir, 'index.db'), false);
  db.rebuildFromBundle(bundle);
  db.close();

  if (fs.existsSync(targetDir)) fs.rmSync(targetDir, { recursive: true, force: true });
  fs.renameSync(tmpDir, targetDir);
  fs.writeFileSync(path.join(registriesDir, 'current.txt'), versionTag + '\n', 'utf8');

  if (opts.updateCatalog) {
    const skillRefDir = path.join(getRepoRoot(), 'skills/framework7-js/references');
    if (fs.existsSync(path.dirname(skillRefDir))) {
      fs.mkdirSync(skillRefDir, { recursive: true });
      fs.writeFileSync(path.join(skillRefDir, 'catalog.md'), catalogMd, 'utf8');
    }
  }

  return {
    changed: true,
    up_to_date: true,
    f7_version: f7Version,
    registry_dir: targetDir,
    upstream_shas: upstreamShas,
    coverage: manifest.coverage,
    quality_gate: manifest.quality_gate,
  };
}
