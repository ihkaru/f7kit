export type FrameworkId = 'core' | 'svelte' | 'vue' | 'react';
export type ComponentKind = 'core-builtin' | 'internal-base' | 'optional-js' | 'css-only' | 'pattern';
export type ApiKind =
  | 'parameter'
  | 'event'
  | 'dom_event'
  | 'instance_method'
  | 'instance_property'
  | 'app_param'
  | 'app_method'
  | 'app_event'
  | 'wrapper_prop'
  | 'wrapper_snippet'
  | 'wrapper_method'
  | 'wrapper_event';

export interface NextAction {
  command: string;
  reason: string;
}

export interface ProvenanceInfo {
  upstream_shas: Record<string, string>;
  refs: string[];
}

export interface ComponentRecord {
  fw: FrameworkId;
  slug: string;
  name: string;
  dir_name: string | null;
  doc_slug: string | null;
  kind: ComponentKind;
  category: string;
  summary: string;
  has_js: boolean;
  import_name: string | null;
  css_var_count: number;
  demo_count: number;
  related: string[];
  source_path: string;
  source_hash: string;
}

export interface ModuleRecord {
  name: string;
  summary: string;
  has_dts: boolean;
  exports: string[];
  source_path: string;
  source_hash: string;
}

export interface PropsTable {
  title: string;
  headers: string[];
  rows: string[][];
}

export interface DocSection {
  id: string;
  level: number;
  title: string;
}

export interface DocRecord {
  fw: FrameworkId;
  slug: string;
  title: string;
  category: string;
  menu_order: number;
  summary: string;
  markdown: string;
  sections: DocSection[];
  props_tables: PropsTable[];
  code_blocks: { lang: string; code: string }[];
  source_path: string;
  source_hash: string;
}

export interface WrapperProp {
  name: string;
  default_value: string | null;
  bindable: boolean;
}

export interface WrapperRecord {
  fw: FrameworkId;
  name: string;
  filename: string;
  component_slug: string;
  props: WrapperProp[];
  snippets: string[];
  bindables: string[];
  methods: string[];
  events: string[];
  source_path: string;
  source_hash: string;
}

export interface ApiRecord {
  id?: number;
  fw?: FrameworkId;
  component_slug: string;
  kind: ApiKind;
  name: string;
  signature: string;
  type: string;
  default_value: string | null;
  description: string;
  owner: string;
}

export interface CssVarRecord {
  component_slug: string;
  theme: 'root' | 'ios' | 'md' | 'dark';
  name: string;
  value: string;
}

export interface DemoRecord {
  fw: FrameworkId;
  slug: string;
  title: string;
  component_slug: string;
  origin: 'kitchen-sink' | 'docs-demos';
  filename: string;
  route_path: string | null;
  source: string;
  f7_modules: string[];
  icons: string[];
  classes: string[];
  variants: string[];
  source_path: string;
  source_hash: string;
}

export interface IconRecord {
  name: string;
  icon_set: 'f7' | 'sf';
  tokens: string;
  source_path: string;
}

export interface AliasEntry {
  alias: string;
  targets: string[];
  note: string;
}

export interface QualityGateReport {
  passed: boolean;
  errors: string[];
  warnings: string[];
  coverage: {
    components_dir_total: number;
    components_indexed: number;
    components_missing: string[];
    pattern_components: number;
    modules_dir_total: number;
    modules_indexed: number;
    modules_missing: string[];
    docs_total: number;
    docs_indexed: number;
    docs_missing: string[];
    menu_links_total: number;
    menu_links_missing: string[];
    demos_total: number;
    demos_indexed: number;
    demos_missing: string[];
    css_var_files_non_empty: number;
    css_var_files_parsed: number;
    css_var_files_missing: string[];
    css_vars_total: number;
    apis_total: number;
    icons_total: number;
    passive_index_bytes: number;
    passive_index_missing_components: string[];
    unlinked_components: string[];
    unmapped_component_docs: string[];
    leaked_mixins: string[];
    wrappers_total?: number;
    wrappers_indexed?: number;
    wrappers_missing?: string[];
    wrapper_props_total?: number;
  };
}

export interface Manifest {
  schema_version: number;
  f7_version: string;
  website_f7_version?: string | null;
  ref: string;
  built_at: string;
  frameworks: FrameworkId[];
  upstream_shas: Record<string, string>;
  coverage: QualityGateReport['coverage'];
  coverage_by_fw?: Partial<Record<FrameworkId, QualityGateReport['coverage']>>;
  quality_gate: {
    passed: boolean;
    errors: string[];
    warnings: string[];
  };
}

export interface ProjectConfig {
  fw: FrameworkId;
  f7_version: string | null;
  bundle_mode: 'bundle' | 'lite' | 'unknown';
  bundler: 'vite' | 'webpack' | 'none' | 'unknown';
  style: 'f7' | 'f7.html' | 'plain' | 'svelte';
  paths: {
    srcDir: string;
    pagesDir: string;
    componentsDir: string;
    routesFile: string | null;
    storeFile: string | null;
    appFile: string | null;
  };
}

export interface AnnotationRecord {
  slug: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface AuditIssue {
  rule: string;
  severity: 'error' | 'warn';
  file: string;
  line: number;
  column: number;
  message: string;
  fix_hint: string;
}

export interface GeneratedFileOp {
  path: string;
  action: 'create' | 'update' | 'skip' | 'conflict';
  diff?: string;
  bytes: number;
}

export interface GlobalFlags {
  json: boolean;
  fw: FrameworkId;
  rawFw?: string;
  ver?: string;
  fields?: string[];
  maxTokens?: number;
  cwd: string;
  nonInteractive: boolean;
  noColor: boolean;
  quiet: boolean;
  verbose: boolean;
  help: boolean;
  version: boolean;
}
