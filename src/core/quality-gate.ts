import type {
  ComponentRecord,
  CssVarRecord,
  DemoRecord,
  DocRecord,
  ModuleRecord,
  QualityGateReport,
} from './types.ts';

export interface QualityGateInput {
  expectedComponentDirs: string[];
  expectedModuleDirs: string[];
  expectedDocSlugs: string[];
  expectedMenuDocSlugs: string[];
  expectedDemoSlugs: string[];
  expectedCssVarDirs: string[];
  parsedCssVarDirs: string[];
  components: ComponentRecord[];
  modules: ModuleRecord[];
  docs: DocRecord[];
  demos: DemoRecord[];
  cssVars: CssVarRecord[];
  iconsCount: number;
  passiveIndex: string;
  maxPassiveIndexBytes?: number;
}

const LEAKED_PATTERNS = [
  { label: '+cssVars', regex: /\+cssVars\s*\(/ },
  { label: '+examplePreview', regex: /\+examplePreview\s*\(/ },
  { label: '+coreSource', regex: /\+coreSource\b/ },
  { label: 'extends ../_docs-template', regex: /extends\s+\.\.\/_docs-template/ },
  { label: 'mixin declaration', regex: /^mixin\s+[a-zA-Z0-9_]+\(/m },
];

export function runQualityGate(input: QualityGateInput): QualityGateReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const maxBytes = input.maxPassiveIndexBytes ?? 8192;

  const indexedDirs = new Set(input.components.map((c) => c.dir_name).filter(Boolean) as string[]);
  const componentsMissing = input.expectedComponentDirs.filter((d) => !indexedDirs.has(d));
  if (componentsMissing.length > 0) {
    errors.push(`Missing ${componentsMissing.length} built-in component dir(s): ${componentsMissing.join(', ')}`);
  }

  const indexedMods = new Set(input.modules.map((m) => m.name));
  const modulesMissing = input.expectedModuleDirs.filter((m) => !indexedMods.has(m));
  if (modulesMissing.length > 0) {
    errors.push(`Missing ${modulesMissing.length} core module(s): ${modulesMissing.join(', ')}`);
  }

  const indexedDocs = new Set(input.docs.map((d) => d.slug));
  const docsMissing = input.expectedDocSlugs.filter((s) => !indexedDocs.has(s));
  if (docsMissing.length > 0) {
    errors.push(`Missing ${docsMissing.length} doc page(s): ${docsMissing.join(', ')}`);
  }

  const menuMissing = input.expectedMenuDocSlugs.filter((s) => !indexedDocs.has(s));
  if (menuMissing.length > 0) {
    errors.push(`Missing ${menuMissing.length} _docs-menu link target(s): ${menuMissing.join(', ')}`);
  }

  const indexedDemos = new Set(input.demos.map((d) => d.slug));
  const demosMissing = input.expectedDemoSlugs.filter((s) => !indexedDemos.has(s));
  if (demosMissing.length > 0) {
    errors.push(`Missing ${demosMissing.length} demo(s): ${demosMissing.join(', ')}`);
  }

  const parsedCssSet = new Set(input.parsedCssVarDirs);
  const cssVarMissing = input.expectedCssVarDirs.filter((d) => !parsedCssSet.has(d));
  if (cssVarMissing.length > 0) {
    errors.push(`Failed to parse non-empty *-vars.less for: ${cssVarMissing.join(', ')}`);
  }

  if (input.iconsCount <= 0) {
    errors.push('Icons catalog is empty (expected ~2,500+ icons).');
  }

  // Duplicate check
  const seenCompSlugs = new Set<string>();
  for (const c of input.components) {
    if (seenCompSlugs.has(c.slug)) errors.push(`Duplicate component slug: ${c.slug}`);
    seenCompSlugs.add(c.slug);
  }

  // Leaked raw Pug check
  const leakedMixins: string[] = [];
  for (const d of input.docs) {
    for (const pat of LEAKED_PATTERNS) {
      if (pat.regex.test(d.markdown)) {
        leakedMixins.push(`${d.slug}:${pat.label}`);
      }
    }
  }
  if (leakedMixins.length > 0) {
    errors.push(`Leaked raw Pug syntax in docs: ${leakedMixins.join(', ')}`);
  }

  // Passive index check: size + 100% component slug presence
  const passiveBytes = Buffer.byteLength(input.passiveIndex, 'utf8');
  if (passiveBytes > maxBytes) {
    errors.push(`passive-index.md exceeds ${maxBytes} bytes (${passiveBytes} bytes).`);
  } else if (passiveBytes > 6500) {
    warnings.push(`passive-index.md is ${passiveBytes} bytes (near ${maxBytes} byte cap).`);
  }

  const passiveMissingComponents = input.components
    .map((c) => c.slug)
    .filter((slug) => !input.passiveIndex.includes(slug));
  if (passiveMissingComponents.length > 0) {
    errors.push(`passive-index.md is missing component slug(s): ${passiveMissingComponents.join(', ')}`);
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    coverage: {
      components_dir_total: input.expectedComponentDirs.length,
      components_indexed: input.components.filter((c) => c.dir_name !== null).length,
      components_missing: componentsMissing,
      pattern_components: input.components.filter((c) => c.kind === 'pattern').length,
      modules_dir_total: input.expectedModuleDirs.length,
      modules_indexed: input.modules.length,
      modules_missing: modulesMissing,
      docs_total: input.expectedDocSlugs.length,
      docs_indexed: input.docs.length,
      docs_missing: docsMissing,
      menu_links_total: input.expectedMenuDocSlugs.length,
      menu_links_missing: menuMissing,
      demos_total: input.expectedDemoSlugs.length,
      demos_indexed: input.demos.length,
      demos_missing: demosMissing,
      css_var_files_non_empty: input.expectedCssVarDirs.length,
      css_var_files_parsed: input.parsedCssVarDirs.length,
      css_var_files_missing: cssVarMissing,
      css_vars_total: input.cssVars.length,
      icons_total: input.iconsCount,
      passive_index_bytes: passiveBytes,
      passive_index_missing_components: passiveMissingComponents,
      leaked_mixins: leakedMixins,
    },
  };
}
