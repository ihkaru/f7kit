import type { ComponentRecord, DemoRecord, DocRecord, ModuleRecord, WrapperRecord } from './types.ts';

export interface EmitterInput {
  f7Version: string;
  fw: string;
  components: ComponentRecord[];
  modules: ModuleRecord[];
  docs: DocRecord[];
  demos: DemoRecord[];
  wrappers?: WrapperRecord[];
}

export function buildPassiveIndex(input: EmitterInput, maxBytes = 8192): string {
  const allSlugs = input.components.map((c) => c.slug).sort();
  const optionalJs = input.components.filter((c) => c.kind === 'optional-js').map((c) => c.slug).sort();
  const cssOnly = input.components.filter((c) => c.kind === 'css-only' || c.kind === 'pattern').map((c) => c.slug).sort();
  const coreBuiltin = input.components.filter((c) => c.kind === 'core-builtin' || c.kind === 'internal-base').map((c) => c.slug).sort();
  const modules = input.modules.map((m) => m.name).sort();

  const isSvelte = input.fw === 'svelte';
  const header = isSvelte
    ? [
        `[Framework7 v${input.f7Version} (svelte - Svelte 5) Passive Index]`,
        `RULE: NEVER hand-roll UI primitives (<dialog>, raw <button>, raw <table>, raw <input>, custom modals/tabs/drawers). ALWAYS use built-in framework7-svelte components & Svelte Kitchen Sink patterns.`,
        `SVELTE5_ONLY: Use $state, $derived, $props(), $bindable(), {#snippet name()}...{/snippet}, onClick/onChange/onSubmit. FORBIDDEN: export let, slot="...", on:click.`,
        `WORKFLOW: f7kit recommend "<ui need>" --fw svelte --json -> f7kit demo <slug> --fw svelte --json -> f7kit make:<type> --fw svelte / f7kit add <slug> --fw svelte -> f7kit audit --staged --json`,
        `CLI: search <q> | get <slug> | list wrappers | demo <slug> | api <Comp.prop> | vars <comp> | icons --verify <names> | make:page|component|sheet|popup|dialog|actions|popover|form|list|store|route|crud | add <demo>`,
      ]
    : [
        `[Framework7 v${input.f7Version} (${input.fw}) Passive Index]`,
        `RULE: NEVER hand-roll UI primitives (<dialog>, raw <button>, raw <table>, raw <input>, custom modals/tabs/drawers). ALWAYS use built-in Framework7 components & Kitchen Sink patterns.`,
        `WORKFLOW: f7kit recommend "<ui need>" --json -> f7kit demo <slug> --json -> f7kit make:<type> / f7kit add <slug> -> f7kit audit --staged --json`,
        `CLI: search <q> | get <slug> | demo <slug> | api <sym> | vars <comp> | icons --verify <names> | make:page|component|sheet|popup|dialog|actions|popover|form|list|store|route|crud | add <demo>`,
      ];

  const categories = new Map<string, string[]>();
  for (const c of input.components) {
    const cat = c.category || 'Components';
    const arr = categories.get(cat) ?? [];
    arr.push(c.slug);
    categories.set(cat, arr);
  }

  const lintLine = isSvelte
    ? `LINT_INVARIANTS: Svelte 5 runes/snippets only | valid framework7-svelte imports | f7:icon verified via f7kit icons | f7.*.create() requires onDestroy(() => .destroy())`
    : `LINT_INVARIANTS: .page>.page-content | .navbar>.navbar-inner | .list>ul>li | f7:icon verified via f7kit icons | modal.create() requires .destroy() on $on('pageBeforeRemove', ...)`;

  const detailedBody = [
    `CORE_BUILTIN(${coreBuiltin.length}): ${coreBuiltin.join(', ')}`,
    `OPTIONAL_JS(${optionalJs.length}, need Framework7.use in lite): ${optionalJs.join(', ')}`,
    `CSS_AND_PATTERNS(${cssOnly.length}): ${cssOnly.join(', ')}`,
    ...(isSvelte && input.wrappers ? [`WRAPPERS(${input.wrappers.length}): see \`f7kit list wrappers --fw svelte\``] : []),
    `MODULES(${modules.length}): ${modules.join(', ')}`,
    `ALIASES: bottom-sheet->sheet-modal | drawer->panel | modal->popup,dialog,sheet-modal | dropdown->smart-select,popover,picker | snackbar->toast | spinner->preloader,skeleton | switch->toggle | slider->range-slider,swiper | fab->floating-action-button | datepicker->calendar | table->data-table | chat->messages,messagebar`,
    lintLine,
  ];

  const full = [...header, ...detailedBody].join('\n');
  if (Buffer.byteLength(full, 'utf8') <= maxBytes) {
    return full + '\n';
  }

  // Fallback compact mode: guarantees 100% of component slugs remain verbatim within maxBytes
  const compact = [
    ...header,
    `ALL_COMPONENTS(${allSlugs.length}): ${allSlugs.join(', ')}`,
    `MODULES(${modules.length}): ${modules.join(', ')}`,
    `OPTIONAL_JS_NOTE: ${optionalJs.join(', ')}`,
  ].join('\n');

  if (Buffer.byteLength(compact, 'utf8') <= maxBytes) {
    return compact + '\n';
  }

  // Ultra-compact fallback still keeping every component slug
  return (
    [
      `[Framework7 v${input.f7Version} (${input.fw})] Use f7kit CLI before coding UI.`,
      `COMPONENTS(${allSlugs.length}): ${allSlugs.join(',')}`,
      `MODULES(${modules.length}): ${modules.join(',')}`,
    ].join('\n') + '\n'
  );
}

export function buildCatalogMarkdown(input: EmitterInput): string {
  const demosByComp = new Map<string, DemoRecord[]>();
  for (const d of input.demos) {
    const arr = demosByComp.get(d.component_slug) ?? [];
    arr.push(d);
    demosByComp.set(d.component_slug, arr);
  }

  const lines: string[] = [
    `# Framework7 ${input.fw.toUpperCase()} Component & Kitchen Sink Catalog (v${input.f7Version})`,
    '',
    `> Generated by \`f7kit\`. Total components: **${input.components.length}**, modules: **${input.modules.length}**, docs: **${input.docs.length}**, demos: **${input.demos.length}**.`,
    '',
    '## Components',
    '',
    '| Slug | Kind | Import (`lite`) | CSS Vars | Demos | Key Demo Slugs |',
    '| :--- | :--- | :--- | ---: | ---: | :--- |',
  ];

  for (const c of [...input.components].sort((a, b) => a.slug.localeCompare(b.slug))) {
    const demos = (demosByComp.get(c.slug) ?? []).map((d) => `\`${d.slug}\``).slice(0, 4);
    lines.push(
      `| \`${c.slug}\` | ${c.kind} | ${c.import_name ? `\`${c.import_name}\`` : '—'} | ${c.css_var_count} | ${c.demo_count} | ${demos.join(', ') || '—'} |`,
    );
  }

  lines.push('', '## Core Modules', '');
  for (const m of [...input.modules].sort((a, b) => a.name.localeCompare(b.name))) {
    lines.push(`- \`${m.name}\`${m.exports.length ? ` (exports: ${m.exports.map((e) => `\`${e}\``).join(', ')})` : ''}`);
  }

  if (input.wrappers && input.wrappers.length > 0) {
    lines.push(
      '',
      `## Exported ${input.fw.toUpperCase()} Wrapper Components (${input.wrappers.length})`,
      '',
      '| Export Name | File | Parent Slug | Props | Snippets |',
      '| :--- | :--- | :--- | ---: | :--- |',
    );
    for (const w of input.wrappers) {
      lines.push(
        `| \`${w.name}\` | \`${w.filename}\` | \`${w.component_slug}\` | ${w.props.length} | ${w.snippets.map((s) => `\`#${s}\``).join(', ') || '—'} |`,
      );
    }
  }

  const generalDemos = demosByComp.get('general') ?? [];
  if (generalDemos.length > 0) {
    lines.push('', '## General & Layout Kitchen Sink Pages', '');
    for (const d of generalDemos) {
      lines.push(`- \`${d.slug}\` (${d.origin}: \`${d.filename}\`)`);
    }
  }

  return lines.join('\n') + '\n';
}

export function buildLlmsTxt(input: EmitterInput): string {
  const lines: string[] = [
    `# Framework7 (${input.fw}) v${input.f7Version}`,
    '',
    '> Comprehensive mobile HTML/JS framework for building iOS & Android apps.',
    '> Generated offline by f7kit from official Framework7 repositories.',
    '',
    '## Docs',
    '',
  ];

  for (const d of [...input.docs].sort((a, b) => a.menu_order - b.menu_order || a.slug.localeCompare(b.slug))) {
    lines.push(`- [${d.title}](docs/${d.slug}.md): ${d.summary.slice(0, 140)}`);
  }

  lines.push('', '## Kitchen Sink & Docs Demos', '');
  for (const dm of [...input.demos].sort((a, b) => a.slug.localeCompare(b.slug))) {
    lines.push(`- [${dm.title}](demos/${dm.slug}.json) (${dm.component_slug}, ${dm.origin})`);
  }

  return lines.join('\n') + '\n';
}

export function buildLlmsFullTxt(input: EmitterInput): string {
  const chunks: string[] = [
    `# Framework7 (${input.fw}) v${input.f7Version} — Full Reference`,
    '',
  ];
  for (const d of [...input.docs].sort((a, b) => a.menu_order - b.menu_order || a.slug.localeCompare(b.slug))) {
    chunks.push(`---\n\n<!-- doc: ${d.slug} -->\n\n${d.markdown.trim()}\n`);
  }
  return chunks.join('\n');
}
