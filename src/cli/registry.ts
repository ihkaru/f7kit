export interface ArgSchema {
  name: string;
  required?: boolean;
  variadic?: boolean;
  description: string;
}

export interface FlagSchema {
  name: string;
  alias?: string;
  type: 'string' | 'boolean' | 'number';
  enum?: string[];
  default?: string | boolean | number;
  description: string;
}

export interface CommandSpec {
  name: string;
  group: 'bootstrap' | 'discovery' | 'generator' | 'governance' | 'introspection';
  summary: string;
  args: ArgSchema[];
  flags: FlagSchema[];
  examples: string[];
}

export const GLOBAL_FLAGS: FlagSchema[] = [
  { name: 'json', type: 'boolean', default: false, description: 'Emit machine-readable JSON envelope on stdout' },
  {
    name: 'fw',
    type: 'string',
    enum: ['core', 'js', 'vanilla', 'svelte', 'vue', 'react', 'all'],
    default: 'core',
    description: 'Target Framework7 adapter (core/js/vanilla and svelte supported; all for sync/update)',
  },
  { name: 'ver', type: 'string', description: 'Registry version tag (default: current synced version)' },
  { name: 'fields', type: 'string', description: 'Comma-separated dot-path field projection for JSON data' },
  { name: 'max-tokens', type: 'number', description: 'Approximate token budget cap for response payload' },
  { name: 'cwd', type: 'string', description: 'Working directory override (default: process.cwd())' },
  { name: 'non-interactive', type: 'boolean', default: false, description: 'Never prompt for user input' },
  { name: 'no-color', type: 'boolean', default: false, description: 'Disable ANSI color formatting' },
  { name: 'quiet', alias: 'q', type: 'boolean', default: false, description: 'Suppress non-error human output' },
  { name: 'verbose', type: 'boolean', default: false, description: 'Verbose diagnostic output on stderr' },
  { name: 'help', alias: 'h', type: 'boolean', default: false, description: 'Show help' },
  { name: 'version', alias: 'v', type: 'boolean', default: false, description: 'Show f7kit version' },
];

const WRITE_FLAGS: FlagSchema[] = [
  { name: 'dry-run', type: 'boolean', default: false, description: 'Preview generated operations without writing files' },
  { name: 'diff', type: 'boolean', default: false, description: 'Include unified diff for file changes' },
  { name: 'force', type: 'boolean', default: false, description: 'Overwrite existing files' },
  { name: 'style', type: 'string', enum: ['f7', 'f7.html', 'plain'], description: 'Output template style' },
  { name: 'out', type: 'string', description: 'Custom output directory or file path' },
];

export const COMMAND_SPECS: CommandSpec[] = [
  {
    name: 'sync',
    group: 'bootstrap',
    summary: 'Fetch and compile upstream Framework7 docs, APIs, CSS vars, demos, and icons into local SQLite FTS5 registry',
    args: [],
    flags: [
      { name: 'from-source', type: 'boolean', default: false, description: 'Clone/update sparse upstream git repos and compile locally' },
      { name: 'from-release', type: 'boolean', default: false, description: 'Download pre-built registry tarball from GitHub Releases' },
      { name: 'ref', type: 'string', description: 'Git tag, branch, or SHA for framework7 repo (default: latest tag)' },
      { name: 'website-ref', type: 'string', description: 'Git tag, branch, or SHA for framework7-website repo' },
      { name: 'icons-ref', type: 'string', description: 'Git tag, branch, or SHA for framework7-icons repo' },
      { name: 'update-catalog', type: 'boolean', default: false, description: 'Also refresh skills/framework7-js/references/catalog.md' },
      { name: 'check', type: 'boolean', default: false, description: 'Check if upstream has newer commits/tags; exits 4 if stale' },
      { name: 'force', type: 'boolean', default: false, description: 'Force full recompile even if upstream SHAs match' },
    ],
    examples: ['f7kit sync --from-source --fw core --json', 'f7kit sync --check --json'],
  },
  {
    name: 'update',
    group: 'bootstrap',
    summary: 'Run sync and refresh project AGENTS.md passive index and installed skills',
    args: [],
    flags: [
      { name: 'from-source', type: 'boolean', default: true, description: 'Sync from upstream git repos' },
      { name: 'from-release', type: 'boolean', default: false, description: 'Sync from GitHub Release' },
      { name: 'ref', type: 'string', description: 'Target Framework7 git ref' },
      { name: 'force', type: 'boolean', default: false, description: 'Force rebuild' },
    ],
    examples: ['f7kit update --json'],
  },
  {
    name: 'init',
    group: 'bootstrap',
    summary: 'Auto-detect Framework7 project structure and write .f7kit.json',
    args: [],
    flags: [
      { name: 'style', type: 'string', enum: ['f7', 'f7.html', 'plain'], description: 'Override detected component style' },
      { name: 'force', type: 'boolean', default: false, description: 'Overwrite existing .f7kit.json' },
      { name: 'dry-run', type: 'boolean', default: false, description: 'Preview without writing' },
    ],
    examples: ['f7kit init --json'],
  },
  {
    name: 'boost',
    group: 'bootstrap',
    summary: 'Inject compressed passive index into AGENTS.md/CLAUDE.md and link project skills (Laravel Boost style)',
    args: [],
    flags: [
      { name: 'agent', type: 'string', default: 'agy', description: 'Comma-separated agents: agy,claude,cursor,all' },
      { name: 'dry-run', type: 'boolean', default: false, description: 'Preview without modifying files' },
      { name: 'diff', type: 'boolean', default: false, description: 'Show unified diff' },
      { name: 'force', type: 'boolean', default: false, description: 'Force overwrite skill files' },
    ],
    examples: ['f7kit boost --agent agy,claude --json'],
  },
  {
    name: 'doctor',
    group: 'bootstrap',
    summary: 'Check cache health, SQLite FTS5 index, version skew, icons, and global skills symlinks',
    args: [],
    flags: [],
    examples: ['f7kit doctor --json'],
  },
  {
    name: 'about',
    group: 'bootstrap',
    summary: 'Show f7kit version, detected project info, registry coverage, and upstream SHAs',
    args: [],
    flags: [],
    examples: ['f7kit about --json'],
  },
  {
    name: 'search',
    group: 'discovery',
    summary: 'Full-text BM25 search with UI alias expansion across docs, components, APIs, CSS vars, demos, and icons',
    args: [{ name: 'query', required: true, variadic: true, description: 'Search query or UI intent' }],
    flags: [
      { name: 'kind', type: 'string', enum: ['all', 'component', 'doc', 'api', 'css-var', 'demo', 'icon'], default: 'all', description: 'Filter result kind' },
      { name: 'limit', type: 'number', default: 15, description: 'Maximum results' },
    ],
    examples: ['f7kit search "bottom sheet" --json', 'f7kit search calendar --kind demo --json'],
  },
  {
    name: 'list',
    group: 'discovery',
    summary: 'List indexed components, modules, demos, docs, categories, icons, routes, or generators',
    args: [
      {
        name: 'target',
        required: false,
        description: 'components | wrappers | modules | demos | docs | categories | icons | routes | generators',
      },
    ],
    flags: [
      { name: 'category', type: 'string', description: 'Filter by category' },
      { name: 'kind', type: 'string', description: 'Filter by component kind' },
      { name: 'limit', type: 'number', default: 200, description: 'Maximum rows' },
    ],
    examples: ['f7kit list components --json', 'f7kit list routes --json'],
  },
  {
    name: 'get',
    group: 'discovery',
    summary: 'Retrieve structured component documentation, APIs, CSS variables, demos, and local annotations',
    args: [{ name: 'slug', required: true, description: 'Component or doc slug (e.g. sheet-modal, dialog, data-table)' }],
    flags: [
      { name: 'section', type: 'string', enum: ['all', 'docs', 'api', 'props', 'events', 'methods', 'css-vars', 'demo'], default: 'all', description: 'Return specific section' },
      { name: 'with-annotations', type: 'boolean', default: true, description: 'Include project-local .f7kit annotations' },
      { name: 'format', type: 'string', enum: ['md', 'json'], default: 'md', description: 'Format for human mode' },
    ],
    examples: ['f7kit get sheet-modal --json', 'f7kit get dialog --section api --json'],
  },
  {
    name: 'demo',
    group: 'discovery',
    summary: 'Retrieve Kitchen Sink or docs-demo source code, required modules, and used icons',
    args: [{ name: 'slug', required: true, description: 'Demo slug (e.g. sheet-modal, cards-expandable, action-sheet)' }],
    flags: [
      { name: 'variant', type: 'string', description: 'Filter/highlight a named variant block' },
      { name: 'raw', type: 'boolean', default: false, description: 'Output raw demo source only' },
    ],
    examples: ['f7kit demo sheet-modal --json', 'f7kit demo action-sheet --raw'],
  },
  {
    name: 'api',
    group: 'discovery',
    summary: 'Exact lookup for Framework7 parameters, methods, or events (e.g. sheet.create, router.navigate)',
    args: [{ name: 'symbol', required: true, description: 'Symbol name or component.symbol' }],
    flags: [
      { name: 'kind', type: 'string', description: 'Filter by API kind' },
      { name: 'limit', type: 'number', default: 25, description: 'Max matches' },
    ],
    examples: ['f7kit api sheet.create --json', 'f7kit api navigate --json'],
  },
  {
    name: 'vars',
    group: 'discovery',
    summary: 'Inspect --f7-* CSS custom properties for a component grouped by theme (root, ios, md, dark)',
    args: [{ name: 'component', required: true, description: 'Component slug or dir name' }],
    flags: [
      { name: 'theme', type: 'string', enum: ['all', 'root', 'ios', 'md', 'dark'], default: 'all', description: 'Theme filter' },
      { name: 'filter', type: 'string', description: 'Substring filter for variable name' },
    ],
    examples: ['f7kit vars navbar --theme ios --json'],
  },
  {
    name: 'icons',
    group: 'discovery',
    summary: 'Search official framework7-icons (1,252 unique icons across f7/sf) or verify icon names deterministically',
    args: [{ name: 'query', required: false, variadic: true, description: 'Icon keyword query' }],
    flags: [
      { name: 'verify', type: 'string', description: 'Comma-separated icon names to verify against official catalog' },
      { name: 'limit', type: 'number', default: 30, description: 'Max results' },
    ],
    examples: ['f7kit icons cart --json', 'f7kit icons --verify trash_fill,nonexistent --json'],
  },
  {
    name: 'recommend',
    group: 'discovery',
    summary: 'Recommend mature built-in Framework7 components, demo slugs, and generator commands for a UI requirement',
    args: [{ name: 'need', required: true, variadic: true, description: 'Natural-language UI requirement' }],
    flags: [{ name: 'limit', type: 'number', default: 8, description: 'Max recommendations' }],
    examples: ['f7kit recommend "filter produk mobile dari bawah" --json'],
  },
  {
    name: 'make:page',
    group: 'generator',
    summary: 'Generate an idiomatic Framework7 page (standard, tabs, searchbar, ptr, infinite, master-detail)',
    args: [{ name: 'name', required: true, description: 'Page name (kebab-case)' }],
    flags: [
      ...WRITE_FLAGS,
      { name: 'layout', type: 'string', enum: ['standard', 'tabs', 'searchbar', 'ptr', 'infinite', 'master-detail'], default: 'standard', description: 'Page layout template' },
      { name: 'title', type: 'string', description: 'Navbar title' },
      { name: 'back', type: 'boolean', default: true, description: 'Include back link in Navbar' },
      { name: 'route', type: 'string', description: 'Route path (default: /<name>/)' },
      { name: 'register-route', type: 'boolean', default: false, description: 'Patch routes.js automatically' },
    ],
    examples: ['f7kit make:page orders --layout searchbar --register-route --json'],
  },
  {
    name: 'make:component',
    group: 'generator',
    summary: 'Generate a reusable Framework7 component',
    args: [{ name: 'name', required: true, description: 'Component name (kebab-case)' }],
    flags: [...WRITE_FLAGS, { name: 'title', type: 'string', description: 'Display title' }],
    examples: ['f7kit make:component product-card --json'],
  },
  {
    name: 'make:sheet',
    group: 'generator',
    summary: 'Generate a Framework7 Sheet Modal component with lifecycle cleanup',
    args: [{ name: 'name', required: true, description: 'Sheet name (kebab-case)' }],
    flags: [
      ...WRITE_FLAGS,
      { name: 'variant', type: 'string', enum: ['default', 'push', 'swipe', 'swipe-step'], default: 'swipe', description: 'Sheet modal variant' },
      { name: 'title', type: 'string', description: 'Sheet header title' },
    ],
    examples: ['f7kit make:sheet product-filter --variant swipe --json'],
  },
  {
    name: 'make:popup',
    group: 'generator',
    summary: 'Generate a Framework7 Popup modal with lifecycle cleanup',
    args: [{ name: 'name', required: true, description: 'Popup name (kebab-case)' }],
    flags: [
      ...WRITE_FLAGS,
      { name: 'variant', type: 'string', enum: ['default', 'push', 'swipe'], default: 'push', description: 'Popup variant' },
      { name: 'title', type: 'string', description: 'Popup navbar title' },
    ],
    examples: ['f7kit make:popup detail-preview --variant push --json'],
  },
  {
    name: 'make:dialog',
    group: 'generator',
    summary: 'Generate a Framework7 Dialog helper module (alert, confirm, prompt, progress)',
    args: [{ name: 'name', required: true, description: 'Dialog helper name' }],
    flags: [...WRITE_FLAGS],
    examples: ['f7kit make:dialog confirm-actions --json'],
  },
  {
    name: 'make:actions',
    group: 'generator',
    summary: 'Generate a Framework7 Action Sheet component (groups, grid, popover-on-tablet)',
    args: [{ name: 'name', required: true, description: 'Action sheet name' }],
    flags: [
      ...WRITE_FLAGS,
      { name: 'variant', type: 'string', enum: ['groups', 'grid', 'popover'], default: 'groups', description: 'Action sheet variant' },
    ],
    examples: ['f7kit make:actions item-actions --variant groups --json'],
  },
  {
    name: 'make:popover',
    group: 'generator',
    summary: 'Generate a Framework7 Popover menu with lifecycle cleanup',
    args: [{ name: 'name', required: true, description: 'Popover name' }],
    flags: [...WRITE_FLAGS],
    examples: ['f7kit make:popover sort-menu --json'],
  },
  {
    name: 'make:form',
    group: 'generator',
    summary: 'Generate a Framework7 List Form from --fields DSL or --spec/--input JSON',
    args: [{ name: 'name', required: true, description: 'Form component/page name' }],
    flags: [
      ...WRITE_FLAGS,
      { name: 'fields', type: 'string', description: 'Field DSL: "name:text:required,role:smart-select,birth:calendar,active:toggle"' },
      { name: 'spec', type: 'string', description: 'Path to form-spec JSON file' },
      { name: 'input', type: 'string', description: 'Read JSON spec from stdin with "-"' },
      { name: 'title', type: 'string', description: 'Form title' },
    ],
    examples: ['f7kit make:form checkout --fields "name:text:required,method:smart-select,agree:toggle" --json'],
  },
  {
    name: 'make:list',
    group: 'generator',
    summary: 'Generate a Framework7 List View (simple, media, sortable, swipeout, accordion, contacts, virtual, cards)',
    args: [{ name: 'name', required: true, description: 'List page/component name' }],
    flags: [
      ...WRITE_FLAGS,
      { name: 'variant', type: 'string', enum: ['simple', 'media', 'sortable', 'swipeout', 'accordion', 'contacts', 'virtual', 'cards'], default: 'media', description: 'List variant' },
      { name: 'title', type: 'string', description: 'List title' },
    ],
    examples: ['f7kit make:list notifications --variant swipeout --json'],
  },
  {
    name: 'make:store',
    group: 'generator',
    summary: 'Generate a Framework7 createStore reactive state module',
    args: [{ name: 'name', required: true, description: 'Store module name' }],
    flags: [...WRITE_FLAGS],
    examples: ['f7kit make:store orders --json'],
  },
  {
    name: 'make:route',
    group: 'generator',
    summary: 'Register a route entry in Framework7 routes.js idempotently',
    args: [
      { name: 'path', required: true, description: 'Route URL path (e.g. /orders/)' },
      { name: 'page', required: true, description: 'Page filename or import path' },
    ],
    flags: [
      { name: 'dry-run', type: 'boolean', default: false, description: 'Preview without modifying routes.js' },
      { name: 'diff', type: 'boolean', default: false, description: 'Show unified diff' },
      { name: 'force', type: 'boolean', default: false, description: 'Replace existing route if path matches' },
    ],
    examples: ['f7kit make:route /orders/ ./pages/orders.f7 --json'],
  },
  {
    name: 'make:crud',
    group: 'generator',
    summary: 'Compound Artisan generator: list page + detail page + form sheet + store + routes',
    args: [{ name: 'resource', required: true, description: 'Resource name (e.g. product, order)' }],
    flags: [
      ...WRITE_FLAGS,
      { name: 'fields', type: 'string', description: 'Form fields DSL for create/edit sheet' },
      { name: 'register-route', type: 'boolean', default: false, description: 'Patch routes.js automatically' },
    ],
    examples: ['f7kit make:crud product --fields "name:text:required,price:number,active:toggle" --register-route --json'],
  },
  {
    name: 'add',
    group: 'generator',
    summary: 'Scaffold a cleaned Kitchen Sink demo into the project and report required Framework7.use() modules',
    args: [{ name: 'demo-slug', required: true, description: 'Demo slug from f7kit list demos' }],
    flags: [...WRITE_FLAGS],
    examples: ['f7kit add cards-expandable --json'],
  },
  {
    name: 'audit',
    group: 'governance',
    summary: 'Static AST/DOM audit for raw HTML anti-patterns, broken F7 DOM, invalid icons, unknown CSS vars, and missing .destroy()',
    args: [{ name: 'paths', required: false, variadic: true, description: 'Files or directories to audit' }],
    flags: [
      { name: 'staged', type: 'boolean', default: false, description: 'Fast path: audit git staged UI files only' },
      { name: 'strict', type: 'boolean', default: false, description: 'Exit 4 on any warning or error' },
    ],
    examples: ['f7kit audit --staged --json', 'f7kit audit src/ --strict --json'],
  },
  {
    name: 'annotate',
    group: 'governance',
    summary: 'Save a persistent project-local note for a component/demo slug (.f7kit/annotations.json)',
    args: [
      { name: 'slug', required: true, description: 'Component or demo slug' },
      { name: 'note', required: true, variadic: true, description: 'Annotation text' },
    ],
    flags: [],
    examples: ['f7kit annotate sheet-modal "Always pass swipeToClose: true on mobile" --json'],
  },
  {
    name: 'annotations',
    group: 'governance',
    summary: 'List or remove project-local annotations',
    args: [
      { name: 'action', required: false, description: 'list | rm' },
      { name: 'slug', required: false, description: 'Slug to remove when action=rm' },
    ],
    flags: [],
    examples: ['f7kit annotations list --json', 'f7kit annotations rm sheet-modal --json'],
  },
  {
    name: 'diff',
    group: 'governance',
    summary: 'Compare two locally synced Framework7 registry versions (added/removed components, modules, docs, demos, APIs, CSS vars, icons)',
    args: [
      { name: 'from-ver', required: true, description: 'Baseline version tag (e.g. v9.3.0)' },
      { name: 'to-ver', required: true, description: 'Target version tag (e.g. v9.4.0)' },
    ],
    flags: [
      { name: 'summary-only', type: 'boolean', default: false, description: 'Omit item lists and return summary counts only' },
    ],
    examples: ['f7kit diff v9.3.0 v9.4.0 --json', 'f7kit diff v9.3.0 v9.4.0 --summary-only --json'],
  },
  {
    name: 'schema',
    group: 'introspection',
    summary: 'Emit machine-readable JSON Schema for all CLI commands or a specific command',
    args: [{ name: 'command', required: false, description: 'Optional command name' }],
    flags: [],
    examples: ['f7kit schema --json', 'f7kit schema make:form --json'],
  },
  {
    name: 'export',
    group: 'introspection',
    summary: 'Export llms.txt, llms-full.txt, passive-index, or catalog.md from the synced registry',
    args: [
      {
        name: 'artifact',
        required: true,
        description: 'llms-txt | llms-full | passive-index | catalog',
      },
    ],
    flags: [{ name: 'out', type: 'string', description: 'Write output to file instead of stdout' }],
    examples: ['f7kit export catalog --out skills/framework7-js/references/catalog.md'],
  },
];

export function findCommandSpec(name: string): CommandSpec | undefined {
  return COMMAND_SPECS.find((c) => c.name === name);
}

export function buildCliSchemaJson(commandName?: string): unknown {
  if (commandName) {
    const spec = findCommandSpec(commandName);
    if (!spec) return null;
    return {
      $schema: 'http://json-schema.org/draft-07/schema#',
      title: `f7kit-${spec.name}`,
      name: spec.name,
      group: spec.group,
      summary: spec.summary,
      args: spec.args,
      flags: [...spec.flags, ...GLOBAL_FLAGS],
      examples: spec.examples,
    };
  }

  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    title: 'f7kit-cli-introspection',
    global_flags: GLOBAL_FLAGS,
    commands: COMMAND_SPECS.map((c) => ({
      name: c.name,
      group: c.group,
      summary: c.summary,
      args: c.args,
      flags: c.flags,
      examples: c.examples,
    })),
  };
}

export function renderHelp(commandName?: string): string {
  if (commandName) {
    const spec = findCommandSpec(commandName);
    if (!spec) return `Unknown command: ${commandName}\n`;
    const lines: string[] = [
      `f7kit ${spec.name} — ${spec.summary}`,
      '',
      `Usage: f7kit ${spec.name}${spec.args.map((a) => (a.required ? ` <${a.name}>` : ` [${a.name}]`)).join('')} [flags]`,
    ];
    if (spec.args.length) {
      lines.push('', 'Arguments:');
      for (const a of spec.args) {
        lines.push(`  ${a.name.padEnd(16)} ${a.description}${a.required ? ' (required)' : ''}`);
      }
    }
    if (spec.flags.length) {
      lines.push('', 'Flags:');
      for (const f of spec.flags) {
        const enumHint = f.enum ? ` [${f.enum.join('|')}]` : '';
        lines.push(`  --${f.name.padEnd(16)} ${f.description}${enumHint}`);
      }
    }
    if (spec.examples.length) {
      lines.push('', 'Examples:');
      for (const ex of spec.examples) lines.push(`  ${ex}`);
    }
    return lines.join('\n') + '\n';
  }

  const lines = [
    'f7kit — CLI-only, lightweight, agent-ready Framework7 docs compiler & generator',
    '',
    'Usage: f7kit <command> [args] [flags]',
    '',
  ];
  const groups: CommandSpec['group'][] = ['bootstrap', 'discovery', 'generator', 'governance', 'introspection'];
  for (const g of groups) {
    lines.push(`${g.toUpperCase()}:`);
    for (const c of COMMAND_SPECS.filter((s) => s.group === g)) {
      lines.push(`  ${c.name.padEnd(18)} ${c.summary}`);
    }
    lines.push('');
  }
  lines.push('GLOBAL FLAGS:');
  for (const f of GLOBAL_FLAGS) {
    const alias = f.alias ? `-${f.alias}, ` : '    ';
    lines.push(`  ${alias}--${f.name.padEnd(16)} ${f.description}`);
  }
  return lines.join('\n') + '\n';
}
