import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import { UI_ALIASES } from '../core/aliases.ts';
import { F7Database, type FrameworkBundle, type SharedBundle } from '../core/db.ts';
import { buildCatalogMarkdown, buildLlmsFullTxt, buildLlmsTxt, buildPassiveIndex } from '../core/emitters.ts';
import { getRegistriesDir, getRegistryDir, getRepoRoot } from '../core/paths.ts';
import { runQualityGate } from '../core/quality-gate.ts';
import type { ComponentRecord, DocRecord, FrameworkId, Manifest } from '../core/types.ts';
import {
  PATTERN_COMPONENTS,
  dirToComponentSlug,
  resolveDemoParentSlug,
} from '../adapters/core/crosswalk.ts';
import {
  SVELTE_EXTRA_COMPONENTS,
  resolveSvelteDemoParent,
  resolveSvelteWrapperParent,
  svelteDirToSlug,
  svelteSlugToCoreDir,
} from '../adapters/svelte/crosswalk.ts';
import { checkRemoteShas, downloadReleaseRegistry, syncSparseRepo, UPSTREAM_REPOS } from './fetch.ts';

export interface SyncOptions {
  fw: FrameworkId | 'all';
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
  frameworks: FrameworkId[];
  registry_dir: string;
  upstream_shas: Record<string, string>;
  coverage?: Manifest['coverage'];
  coverage_by_fw?: Manifest['coverage_by_fw'];
  quality_gate?: Manifest['quality_gate'];
}

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

const SCHEMA_VERSION = 2;

export async function runSync(opts: SyncOptions): Promise<SyncResult> {
  const requestedFws: FrameworkId[] =
    opts.fw === 'all' ? ['core', 'svelte'] : opts.fw === 'core' || opts.fw === 'svelte' ? [opts.fw] : [];

  if (requestedFws.length === 0) {
    throw new F7KitError(
      ExitCode.USAGE_OR_VALIDATION_ERROR,
      'ADAPTER_NOT_READY',
      `Framework '${opts.fw}' sync adapter is scheduled for Fase 5b/5c. Use --fw core, --fw svelte, or --fw all.`,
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
      frameworks: manifest?.frameworks ?? requestedFws,
      registry_dir: registryDir,
      upstream_shas: manifest?.upstream_shas ?? {},
      coverage: manifest?.coverage,
      coverage_by_fw: manifest?.coverage_by_fw,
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
    currentManifest.schema_version === SCHEMA_VERSION &&
    requestedFws.every((fw) => currentManifest.frameworks?.includes(fw)) &&
    Object.entries(remoteShas).every(([k, v]) => currentManifest.upstream_shas?.[k] === v);

  if (opts.check) {
    return {
      changed: false,
      up_to_date: shasMatch,
      f7_version: currentManifest?.f7_version ?? 'unknown',
      frameworks: currentManifest?.frameworks ?? requestedFws,
      registry_dir: currentRegDir ?? '',
      upstream_shas: remoteShas,
      coverage: currentManifest?.coverage,
      coverage_by_fw: currentManifest?.coverage_by_fw,
      quality_gate: currentManifest?.quality_gate,
    };
  }

  if (shasMatch && !opts.force && currentRegDir && fs.existsSync(path.join(currentRegDir, 'index.db'))) {
    return {
      changed: false,
      up_to_date: true,
      f7_version: currentManifest!.f7_version,
      frameworks: currentManifest!.frameworks,
      registry_dir: currentRegDir,
      upstream_shas: remoteShas,
      coverage: currentManifest!.coverage,
      coverage_by_fw: currentManifest!.coverage_by_fw,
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
    { parseAllSvelteWrappers },
    { parseSvelteDemos },
  ] = await Promise.all([
    import('../parsers/modules.ts'),
    import('../parsers/dts.ts'),
    import('../parsers/less-vars.ts'),
    import('../parsers/menu.ts'),
    import('../parsers/pug.ts'),
    import('../parsers/html-to-md.ts'),
    import('../parsers/demo.ts'),
    import('../parsers/icons.ts'),
    import('../parsers/svelte-wrapper.ts'),
    import('../parsers/svelte-demo.ts'),
  ]);

  // Shared Core inventory (components dirs, modules, CSS vars, icons)
  const { componentDirs, modules } = scanCoreInventory(coreDir);
  const dirNames = componentDirs.map((c) => c.dirName);
  const expectedModuleDirs = fs
    .readdirSync(path.join(coreDir, 'modules'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort();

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

  const { cssVars, nonEmptyFiles, parsedFiles, componentsWithCssVars } = await parseAllCssVars(
    coreDir,
    websiteDir,
    dirNames,
    dirToComponentSlug,
  );
  const icons = parseIconsCatalog(iconsDir);

  const cssCountByCoreSlug = new Map<string, number>();
  for (const v of cssVars) {
    cssCountByCoreSlug.set(v.component_slug, (cssCountByCoreSlug.get(v.component_slug) ?? 0) + 1);
  }

  const sharedBundle: SharedBundle = {
    modules,
    cssVars,
    icons,
    aliases: UI_ALIASES,
  };

  const upstreamShas = {
    framework7: repoMap['framework7'].sha,
    'framework7-website': repoMap['framework7-website'].sha,
    'framework7-icons': repoMap['framework7-icons'].sha,
  };

  const registriesDir = getRegistriesDir();
  fs.mkdirSync(registriesDir, { recursive: true });
  const targetDir = path.join(registriesDir, versionTag);
  const existingDbPath = path.join(targetDir, 'index.db');
  const preserveExisting =
    !opts.force && currentManifest?.schema_version === SCHEMA_VERSION && fs.existsSync(existingDbPath);

  const workDir = path.join(registriesDir, `.tmp-${versionTag}-${Date.now()}`);
  fs.mkdirSync(path.join(workDir, 'icons'), { recursive: true });
  if (preserveExisting) {
    fs.cpSync(targetDir, workDir, { recursive: true });
  }

  const mergedFrameworks = new Set<FrameworkId>(preserveExisting ? currentManifest?.frameworks ?? [] : []);
  const coverageByFw: Partial<Record<FrameworkId, Manifest['coverage']>> = preserveExisting
    ? { ...(currentManifest?.coverage_by_fw ?? {}) }
    : {};
  const allWarnings: string[] = [];
  const f7MM = f7Version.match(/^(\d+\.\d+)/)?.[1];
  const webMM = websiteF7Version?.match(/^(\d+\.\d+)/)?.[1];
  if (f7MM && webMM && f7MM !== webMM) {
    allWarnings.push(`Upstream version skew: framework7 is ${f7Version} while framework7-website targets ${websiteF7Version}`);
  }

  const fwBundles: {
    fw: FrameworkId;
    bundle: FrameworkBundle;
    passiveIndex: string;
    catalogMd: string;
    llmsTxt: string;
    llmsFullTxt: string;
  }[] = [];

  // ── Compile CORE (Vanilla JS) ───────────────────────────────────────────────
  if (requestedFws.includes('core')) {
    const apis = await parseAllComponentDts(coreDir, dirNames, dirToComponentSlug);
    const menuEntries = await parseDocsMenu(path.join(websiteDir, 'src/pug/_docs-menu.pug'));
    const menuBySlug = new Map(menuEntries.map((m) => [m.slug, m]));

    const docsPugDir = path.join(websiteDir, 'src/pug/docs');
    const docFiles = fs.readdirSync(docsPugDir).filter((f) => f.endsWith('.pug')).sort();
    const docs: DocRecord[] = [];
    for (const file of docFiles) {
      const slug = file.replace(/\.pug$/, '');
      const fullPath = path.join(docsPugDir, file);
      const rawPug = fs.readFileSync(fullPath, 'utf8');
      const html = await renderPugDoc(fullPath, { websiteDir, f7Version, f7ReleaseDate, componentsWithCssVars });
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

    const knownComponentSlugs = new Set<string>([
      ...componentDirs.map((c) => dirToComponentSlug(c.dirName)),
      ...PATTERN_COMPONENTS.map((p) => p.slug),
    ]);
    const demos = parseCoreDemos(
      f7Dir,
      websiteDir,
      (demoSlug) => resolveDemoParentSlug(demoSlug, knownComponentSlugs),
      knownModuleNames,
      'core',
    );
    const demoCountBySlug = new Map<string, number>();
    for (const d of demos) demoCountBySlug.set(d.component_slug, (demoCountBySlug.get(d.component_slug) ?? 0) + 1);

    const components: ComponentRecord[] = componentDirs.map((cd) => {
      const slug = dirToComponentSlug(cd.dirName);
      const docSlug =
        cd.dirName === 'modal' ? null : docsBySlug.has(slug) ? slug : docsBySlug.has(cd.dirName) ? cd.dirName : null;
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
        css_var_count: cssCountByCoreSlug.get(slug) ?? 0,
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
        css_var_count: cssCountByCoreSlug.get(pat.slug) ?? 0,
        demo_count: demoCountBySlug.get(pat.slug) ?? 0,
        related: [pat.parentSlug],
        source_path: doc ? doc.source_path : 'src/pug/_docs-menu.pug',
        source_hash: doc ? doc.source_hash : sha256(pat.slug),
      });
    }

    const emitterInput = { f7Version, fw: 'core', components, modules, docs, demos };
    const passiveIndex = buildPassiveIndex(emitterInput);
    const catalogMd = buildCatalogMarkdown(emitterInput);
    const llmsTxt = buildLlmsTxt(emitterInput);
    const llmsFullTxt = buildLlmsFullTxt(emitterInput);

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

    const gate = runQualityGate({
      componentCategory: 'Components',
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

    if (!gate.passed) {
      fs.rmSync(workDir, { recursive: true, force: true });
      throw new F7KitError(
        ExitCode.DRIFT_OR_QUALITY_GATE_FAILED,
        'QUALITY_GATE_FAILED',
        `Core quality gate failed with ${gate.errors.length} error(s).`,
        { errors: gate.errors, warnings: gate.warnings, coverage: gate.coverage },
      );
    }

    mergedFrameworks.add('core');
    coverageByFw.core = gate.coverage;
    allWarnings.push(...gate.warnings);
    fwBundles.push({
      fw: 'core',
      bundle: { fw: 'core', components, docs, apis, demos },
      passiveIndex,
      catalogMd,
      llmsTxt,
      llmsFullTxt,
    });
  }

  // ── Compile SVELTE (Svelte 5) ───────────────────────────────────────────────
  if (requestedFws.includes('svelte')) {
    const svelteMenuEntries = await parseDocsMenu(path.join(websiteDir, 'src/pug/_docs-menu-svelte.pug'));
    const svelteMenuBySlug = new Map(svelteMenuEntries.map((m) => [m.slug, m]));

    const sveltePugDir = path.join(websiteDir, 'src/pug/svelte');
    const svelteDocFiles = fs.readdirSync(sveltePugDir).filter((f) => f.endsWith('.pug')).sort();
    const svelteDocs: DocRecord[] = [];
    for (const file of svelteDocFiles) {
      const slug = file.replace(/\.pug$/, '');
      const fullPath = path.join(sveltePugDir, file);
      const rawPug = fs.readFileSync(fullPath, 'utf8');
      const html = await renderPugDoc(fullPath, { websiteDir, f7Version, f7ReleaseDate, componentsWithCssVars });
      const parsed = await htmlToDocMarkdown(html);
      const menuMeta = svelteMenuBySlug.get(slug);
      svelteDocs.push({
        fw: 'svelte',
        slug,
        title: parsed.title,
        category: menuMeta?.category ?? 'Reference',
        menu_order: menuMeta?.order ?? 999,
        summary: parsed.summary,
        markdown: parsed.markdown,
        sections: parsed.sections,
        props_tables: parsed.props_tables,
        code_blocks: parsed.code_blocks,
        source_path: `src/pug/svelte/${file}`,
        source_hash: sha256(rawPug),
      });
    }
    const svelteDocsBySlug = new Map(svelteDocs.map((d) => [d.slug, d]));

    const knownSvelteSlugs = new Set<string>([
      ...componentDirs.map((c) => svelteDirToSlug(c.dirName)),
      ...SVELTE_EXTRA_COMPONENTS.map((p) => p.slug),
    ]);

    const svelteComponentsDir = path.join(f7Dir, 'src/svelte/components');
    const { wrappers, apis: wrapperApis, filenames: wrapperFilenames } = await parseAllSvelteWrappers(
      svelteComponentsDir,
      (fileBase) => resolveSvelteWrapperParent(fileBase, knownSvelteSlugs),
    );

    const svelteDemos = parseSvelteDemos(
      f7Dir,
      (demoSlug) => resolveSvelteDemoParent(demoSlug, knownSvelteSlugs),
      knownModuleNames,
    );

    const svelteDemoCount = new Map<string, number>();
    for (const d of svelteDemos) svelteDemoCount.set(d.component_slug, (svelteDemoCount.get(d.component_slug) ?? 0) + 1);

    const svelteComponents: ComponentRecord[] = componentDirs.map((cd) => {
      const slug = svelteDirToSlug(cd.dirName);
      const docSlug = svelteDocsBySlug.has(slug)
        ? slug
        : svelteDocsBySlug.has(cd.dirName)
          ? cd.dirName
          : null;
      const doc = docSlug ? svelteDocsBySlug.get(docSlug) : undefined;
      const name =
        doc?.title ||
        cd.dirName
          .split('-')
          .map((w) => w[0].toUpperCase() + w.slice(1))
          .join(' ');
      const coreCssSlug = dirToComponentSlug(cd.dirName);
      return {
        fw: 'svelte',
        slug,
        name,
        dir_name: cd.dirName,
        doc_slug: docSlug,
        kind: cd.dirName === 'modal' || cd.dirName === 'touch-highlight' || cd.dirName === 'touch-ripple'
          ? cd.dirName === 'modal'
            ? 'internal-base'
            : cd.kind
          : cd.kind,
        category: doc?.category ?? 'Svelte Components',
        summary: doc?.summary ?? `Framework7 Svelte ${name} component`,
        has_js: cd.hasJs,
        import_name: cd.importName,
        css_var_count: cssCountByCoreSlug.get(coreCssSlug) ?? 0,
        demo_count: svelteDemoCount.get(slug) ?? 0,
        related: [],
        source_path: cd.sourcePath,
        source_hash: cd.sourceHash,
      };
    });

    // Core-only utilities without dedicated Svelte wrapper/doc pages
    const coreOnlyInSvelte = new Set(['modal', 'touch-highlight', 'touch-ripple', 'statusbar', 'typography']);
    for (const comp of svelteComponents) {
      if (comp.doc_slug === null && comp.dir_name && coreOnlyInSvelte.has(comp.dir_name)) {
        comp.kind = 'internal-base';
      }
    }

    for (const extra of SVELTE_EXTRA_COMPONENTS) {
      const doc = svelteDocsBySlug.get(extra.slug);
      svelteComponents.push({
        fw: 'svelte',
        slug: extra.slug,
        name: doc?.title || extra.name,
        dir_name: null,
        doc_slug: doc ? extra.slug : null,
        kind: 'pattern',
        category: doc?.category ?? 'Svelte Components',
        summary: doc?.summary || extra.summary,
        has_js: false,
        import_name: null,
        css_var_count: cssCountByCoreSlug.get(svelteSlugToCoreDir(extra.slug)) ?? 0,
        demo_count: svelteDemoCount.get(extra.slug) ?? 0,
        related: [extra.parentSlug],
        source_path: doc ? doc.source_path : 'src/pug/_docs-menu-svelte.pug',
        source_hash: doc ? doc.source_hash : sha256(extra.slug),
      });
    }

    const svelteEmitterInput = {
      f7Version,
      fw: 'svelte',
      components: svelteComponents,
      modules,
      docs: svelteDocs,
      demos: svelteDemos,
      wrappers,
    };
    const passiveIndex = buildPassiveIndex(svelteEmitterInput);
    const catalogMd = buildCatalogMarkdown(svelteEmitterInput);
    const llmsTxt = buildLlmsTxt(svelteEmitterInput);
    const llmsFullTxt = buildLlmsFullTxt(svelteEmitterInput);

    const expectedSvelteDemos = fs
      .readdirSync(path.join(f7Dir, 'kitchen-sink/svelte/src/pages'))
      .filter((f) => f.endsWith('.svelte'))
      .map((f) => f.replace(/\.svelte$/, ''));

    const gate = runQualityGate({
      componentCategory: 'Svelte Components',
      expectedComponentDirs: dirNames,
      expectedModuleDirs,
      expectedDocSlugs: svelteDocFiles.map((f) => f.replace(/\.pug$/, '')),
      expectedMenuDocSlugs: svelteMenuEntries.map((m) => m.slug),
      expectedDemoSlugs: expectedSvelteDemos,
      expectedCssVarDirs: nonEmptyFiles,
      parsedCssVarDirs: parsedFiles,
      expectedWrapperFiles: wrapperFilenames,
      wrappers,
      minWrappers: 85,
      minWrapperProps: 300,
      components: svelteComponents,
      modules,
      docs: svelteDocs,
      demos: svelteDemos,
      cssVars,
      apisCount: wrapperApis.length,
      minApis: 300,
      minCssVars: 500,
      iconsCount: icons.length,
      passiveIndex,
    });

    if (!gate.passed) {
      fs.rmSync(workDir, { recursive: true, force: true });
      throw new F7KitError(
        ExitCode.DRIFT_OR_QUALITY_GATE_FAILED,
        'QUALITY_GATE_FAILED',
        `Svelte quality gate failed with ${gate.errors.length} error(s).`,
        { errors: gate.errors, warnings: gate.warnings, coverage: gate.coverage },
      );
    }

    mergedFrameworks.add('svelte');
    coverageByFw.svelte = gate.coverage;
    allWarnings.push(...gate.warnings);
    fwBundles.push({
      fw: 'svelte',
      bundle: {
        fw: 'svelte',
        components: svelteComponents,
        docs: svelteDocs,
        apis: wrapperApis,
        demos: svelteDemos,
        wrappers,
      },
      passiveIndex,
      catalogMd,
      llmsTxt,
      llmsFullTxt,
    });
  }

  const frameworksList = [...mergedFrameworks];
  const primaryCoverage = coverageByFw.core ?? coverageByFw.svelte!;

  const manifest: Manifest = {
    schema_version: SCHEMA_VERSION,
    f7_version: f7Version,
    website_f7_version: websiteF7Version,
    ref: opts.ref || 'HEAD',
    built_at: new Date().toISOString(),
    frameworks: frameworksList,
    upstream_shas: upstreamShas,
    coverage: primaryCoverage,
    coverage_by_fw: coverageByFw,
    quality_gate: {
      passed: true,
      errors: [],
      warnings: allWarnings,
    },
  };

  // Write shared files
  fs.writeFileSync(path.join(workDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(workDir, 'aliases.json'), JSON.stringify(UI_ALIASES, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(workDir, 'modules.json'), JSON.stringify(modules, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(workDir, 'icons/f7-icons.json'), JSON.stringify(icons, null, 2) + '\n', 'utf8');

  const db = new F7Database(path.join(workDir, 'index.db'), false);
  for (let i = 0; i < fwBundles.length; i++) {
    const item = fwBundles[i];
    const fwDir = path.join(workDir, item.fw);
    fs.mkdirSync(path.join(fwDir, 'components'), { recursive: true });
    fs.mkdirSync(path.join(fwDir, 'docs'), { recursive: true });
    fs.mkdirSync(path.join(fwDir, 'demos'), { recursive: true });

    fs.writeFileSync(path.join(fwDir, 'registry.json'), JSON.stringify(item.bundle.components, null, 2) + '\n', 'utf8');
    if (item.bundle.wrappers) {
      fs.writeFileSync(path.join(fwDir, 'wrappers.json'), JSON.stringify(item.bundle.wrappers, null, 2) + '\n', 'utf8');
    }
    fs.writeFileSync(path.join(fwDir, 'passive-index.md'), item.passiveIndex, 'utf8');
    fs.writeFileSync(path.join(fwDir, 'catalog.md'), item.catalogMd, 'utf8');
    fs.writeFileSync(path.join(fwDir, 'llms.txt'), item.llmsTxt, 'utf8');
    fs.writeFileSync(path.join(fwDir, 'llms-full.txt'), item.llmsFullTxt, 'utf8');

    for (const c of item.bundle.components) {
      fs.writeFileSync(path.join(fwDir, `components/${c.slug}.json`), JSON.stringify(c, null, 2) + '\n', 'utf8');
    }
    for (const d of item.bundle.docs) {
      fs.writeFileSync(path.join(fwDir, `docs/${d.slug}.md`), d.markdown, 'utf8');
    }
    for (const dm of item.bundle.demos) {
      fs.writeFileSync(path.join(fwDir, `demos/${dm.slug}.json`), JSON.stringify(dm, null, 2) + '\n', 'utf8');
    }

    db.upsertFrameworkBundle(manifest, item.bundle, i === 0 ? sharedBundle : undefined);
  }
  db.close();

  if (fs.existsSync(targetDir)) fs.rmSync(targetDir, { recursive: true, force: true });
  fs.renameSync(workDir, targetDir);
  fs.writeFileSync(path.join(registriesDir, 'current.txt'), versionTag + '\n', 'utf8');

  if (opts.updateCatalog) {
    const repoRoot = getRepoRoot();
    for (const item of fwBundles) {
      const skillFolder = item.fw === 'core' ? 'framework7-js' : `framework7-${item.fw}`;
      const skillRefDir = path.join(repoRoot, 'skills', skillFolder, 'references');
      if (fs.existsSync(path.dirname(skillRefDir))) {
        fs.mkdirSync(skillRefDir, { recursive: true });
        fs.writeFileSync(path.join(skillRefDir, 'catalog.md'), item.catalogMd, 'utf8');
      }
    }
  }

  return {
    changed: true,
    up_to_date: true,
    f7_version: f7Version,
    frameworks: frameworksList,
    registry_dir: targetDir,
    upstream_shas: upstreamShas,
    coverage: manifest.coverage,
    coverage_by_fw: manifest.coverage_by_fw,
    quality_gate: manifest.quality_gate,
  };
}
