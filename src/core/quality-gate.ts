import type {
  ComponentRecord,
  CssVarRecord,
  DemoRecord,
  DocRecord,
  ModuleRecord,
  QualityGateReport,
  WrapperRecord,
} from './types.ts';

export interface QualityGateInput {
  componentCategory?: string;
  expectedComponentDirs: string[];
  expectedModuleDirs: string[];
  expectedDocSlugs: string[];
  expectedMenuDocSlugs: string[];
  expectedDemoSlugs: string[];
  expectedCssVarDirs: string[];
  parsedCssVarDirs: string[];
  expectedWrapperFiles?: string[];
  wrappers?: WrapperRecord[];
  minWrappers?: number;
  minWrapperProps?: number;
  components: ComponentRecord[];
  modules: ModuleRecord[];
  docs: DocRecord[];
  demos: DemoRecord[];
  cssVars: CssVarRecord[];
  apisCount: number;
  minApis?: number;
  minCssVars?: number;
  iconsCount: number;
  passiveIndex: string;
  maxPassiveIndexBytes?: number;
}

const LEAKED_PATTERNS = [
  { label: '+cssVars', regex: /\+cssVars\s*\(/ },
  { label: '+examplePreview', regex: /\+examplePreview\s*\(/ },
  { label: '+coreSource', regex: /\+coreSource\b/ },
  { label: '+svelteLinkRouterProps', regex: /\+svelteLinkRouterProps\b/ },
  { label: '+svelteLinkActionsProps', regex: /\+svelteLinkActionsProps\b/ },
  { label: '+svelteLinkIconProps', regex: /\+svelteLinkIconProps\b/ },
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
    errors.push('Icons catalog is empty (expected ~1,200+ icons).');
  }

  if (input.minApis && input.apisCount < input.minApis) {
    errors.push(`Parsed API count (${input.apisCount}) fell below minimum floor (${input.minApis}). Check src/parsers/dts.ts.`);
  }
  if (input.minCssVars && input.cssVars.length < input.minCssVars) {
    errors.push(`Parsed CSS vars count (${input.cssVars.length}) fell below minimum floor (${input.minCssVars}). Check src/parsers/less-vars.ts.`);
  }

  const unlinkedComponents = input.components
    .filter((c) => c.doc_slug === null && c.kind !== 'internal-base')
    .map((c) => c.slug);
  if (unlinkedComponents.length > 0) {
    errors.push(`Unlinked component(s) with doc_slug=null: ${unlinkedComponents.join(', ')} (update crosswalk.ts).`);
  }

  const linkedDocSlugs = new Set<string>();
  for (const c of input.components) {
    if (c.doc_slug) linkedDocSlugs.add(c.doc_slug);
    linkedDocSlugs.add(c.slug);
  }
  const compCategory = input.componentCategory ?? 'Components';
  const unmappedComponentDocs = input.docs
    .filter((d) => d.category === compCategory && !linkedDocSlugs.has(d.slug))
    .map((d) => d.slug);
  if (unmappedComponentDocs.length > 0) {
    errors.push(`Unmapped ${compCategory} doc(s): ${unmappedComponentDocs.join(', ')} (update crosswalk.ts).`);
  }

  let wrappersMissing: string[] = [];
  let wrapperPropsTotal = 0;
  if (input.expectedWrapperFiles) {
    const indexedWrapperFiles = new Set((input.wrappers ?? []).map((w) => w.filename));
    wrappersMissing = input.expectedWrapperFiles.filter((f) => !indexedWrapperFiles.has(f));
    if (wrappersMissing.length > 0) {
      errors.push(`Missing ${wrappersMissing.length} wrapper file(s): ${wrappersMissing.join(', ')}`);
    }
    wrapperPropsTotal = (input.wrappers ?? []).reduce((sum, w) => sum + w.props.length, 0);
    if (input.minWrappers && (input.wrappers?.length ?? 0) < input.minWrappers) {
      errors.push(`Indexed wrappers (${input.wrappers?.length ?? 0}) below floor (${input.minWrappers}).`);
    }
    if (input.minWrapperProps && wrapperPropsTotal < input.minWrapperProps) {
      errors.push(`Parsed wrapper props (${wrapperPropsTotal}) below floor (${input.minWrapperProps}).`);
    }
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
      apis_total: input.apisCount,
      icons_total: input.iconsCount,
      passive_index_bytes: passiveBytes,
      passive_index_missing_components: passiveMissingComponents,
      unlinked_components: unlinkedComponents,
      unmapped_component_docs: unmappedComponentDocs,
      leaked_mixins: leakedMixins,
      ...(input.expectedWrapperFiles
        ? {
            wrappers_total: input.expectedWrapperFiles.length,
            wrappers_indexed: input.wrappers?.length ?? 0,
            wrappers_missing: wrappersMissing,
            wrapper_props_total: wrapperPropsTotal,
          }
        : {}),
    },
  };
}
