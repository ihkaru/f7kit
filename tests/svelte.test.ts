import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { svelteAdapter } from '../src/adapters/svelte/index.ts';
import { parseFieldsDsl } from '../src/adapters/core/templates.ts';
import { UI_ALIASES } from '../src/core/aliases.ts';
import { F7Database } from '../src/core/db.ts';
import type { Manifest } from '../src/core/types.ts';
import { parseSvelteWrapperFile } from '../src/parsers/svelte-wrapper.ts';

const REPO_ROOT = path.resolve(import.meta.dir, '..');

describe('Svelte 5 Adapter, Wrapper Parser, Audit & Multi-FW DB', () => {
  test('parseSvelteWrapperFile extracts props, $bindable, events, snippets, and methods', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f7kit-sw-'));
    try {
      const svelteFile = path.join(tmp, 'sheet.svelte');
      fs.writeFileSync(
        svelteFile,
        `<script>
          let {
            class: className,
            opened = $bindable(false),
            swipeToClose = false,
            onSheetClosed = undefined,
            children,
            media,
            ...restProps
          } = $props();
          let f7Sheet;
          export function instance() { return f7Sheet; }
        </script>
        <div class="sheet-modal">
          {@render media?.()}
          {@render children?.()}
        </div>`,
      );
      const { wrapper, apis } = await parseSvelteWrapperFile(svelteFile, 'sheet-modal');
      expect(wrapper.name).toBe('Sheet');
      expect(wrapper.bindables).toEqual(['opened']);
      expect(wrapper.events).toEqual(['onSheetClosed']);
      expect(wrapper.methods).toEqual(['instance']);
      expect(wrapper.snippets).toEqual(['children', 'media']);
      expect(wrapper.props.some((p) => p.name === 'swipeToClose' && p.default_value === 'false')).toBe(true);
      expect(apis.some((a) => a.name === 'Sheet.swipeToClose' && a.kind === 'wrapper_prop')).toBe(true);

      const jsFile = path.join(tmp, 'skeleton-avatar.js');
      fs.writeFileSync(jsFile, "import { SkeletonAvatar } from 'skeleton-elements/svelte';\nexport default SkeletonAvatar;\n");
      const { wrapper: jsWrapper } = await parseSvelteWrapperFile(jsFile, 'skeleton');
      expect(jsWrapper.name).toBe('SkeletonAvatar');
      expect(jsWrapper.filename).toBe('skeleton-avatar.js');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('all Svelte generators emit valid Svelte 5 code with 0 Svelte 4 syntax and 0 audit issues', () => {
    const project = svelteAdapter.detectProject(os.tmpdir());
    const formSpec = {
      name: 'checkout',
      fields: parseFieldsDsl('email:email:required,role:smart-select,birth:calendar,qty:stepper,vol:range,agree:toggle'),
    };
    const artifacts = [
      ...['standard', 'tabs', 'searchbar', 'ptr', 'infinite', 'master-detail'].map((layout) =>
        svelteAdapter.renderPage({ name: `p-${layout}`, title: 'Page', layout, back: true, style: 'svelte' }),
      ),
      svelteAdapter.renderComponent({ name: 'c', title: 'Card', style: 'svelte' }),
      svelteAdapter.renderSheet({ name: 's', title: 'Sheet', variant: 'swipe', style: 'svelte' }),
      svelteAdapter.renderPopup({ name: 'p', title: 'Popup', variant: 'push', style: 'svelte' }),
      svelteAdapter.renderDialog({ name: 'd' }),
      svelteAdapter.renderActions({ name: 'a', variant: 'groups', style: 'svelte' }),
      svelteAdapter.renderPopover({ name: 'pop', style: 'svelte' }),
      svelteAdapter.renderForm(formSpec, 'svelte'),
      ...['simple', 'media', 'sortable', 'swipeout', 'accordion', 'contacts', 'virtual', 'cards'].map((variant) =>
        svelteAdapter.renderList({ name: `l-${variant}`, title: 'List', variant, style: 'svelte' }),
      ),
      svelteAdapter.renderStore({ name: 'st' }),
      ...svelteAdapter.renderCrud({ resource: 'order', fields: formSpec.fields, style: 'svelte' }),
    ];

    const mdPage = artifacts.find((a) => a.relPath === 'pages/p-master-detail.svelte')!;
    expect(mdPage.content).toContain('grid grid-cols-1 medium-grid-cols-2 grid-gap');

    for (const art of artifacts) {
      expect(art.content).not.toMatch(/\bexport\s+let\b/);
      expect(art.content).not.toMatch(/\bslot\s*=/);
      expect(art.content).not.toMatch(/\bon:click\b/);
      expect(art.content).not.toContain('<svelte:fragment');

      const scriptMatch = art.content.match(/<script>([\s\S]*?)<\/script>/);
      const js = scriptMatch ? scriptMatch[1] : art.content;
      const body = js
        .replace(/^\s*import\s+[\s\S]*?;\s*$/gm, '')
        .replace(/\bexport\s+default\b/, 'return')
        .replace(/\bexport\s+function\b/g, 'function')
        .replace(/\bexport\s+const\b/g, 'const');
      expect(() => new Function('$state', '$derived', '$props', '$bindable', body)).not.toThrow();

      const issues = svelteAdapter.auditFile(art.relPath, art.content, { db: null, project });
      expect(issues).toEqual([]);
    }
  });

  test('svelteAdapter.auditFile catches Svelte 4 syntax, raw <dialog>, and missing .destroy()', () => {
    const project = svelteAdapter.detectProject(os.tmpdir());
    const bad = `<script>
      import { f7, Page } from 'framework7-svelte';
      export let foo = 1;
      const s = f7.sheet.create({ el: '.s' });
    </script>
    <Page>
      <div slot="media">x</div>
      <button on:click={() => {}}>Click</button>
      <dialog open>Hi</dialog>
    </Page>`;
    const issues = svelteAdapter.auditFile('src/pages/bad.svelte', bad, { db: null, project });
    const rules = issues.map((i) => i.rule);
    expect(rules).toContain('f7-svelte/no-export-let');
    expect(rules).toContain('f7-svelte/no-svelte4-slot');
    expect(rules).toContain('f7-svelte/no-svelte4-event');
    expect(rules).toContain('f7-svelte/no-raw-html-control');
    expect(rules).toContain('f7-svelte/missing-destroy');
  });

  test('detectSvelteProject detects framework7-svelte from package.json', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f7kit-sveltedetect-'));
    try {
      fs.writeFileSync(
        path.join(tmp, 'package.json'),
        JSON.stringify({ dependencies: { 'framework7-svelte': '^9.4.0', svelte: '^5.0.0', vite: '^6.0.0' } }),
      );
      const cfg = svelteAdapter.detectProject(tmp);
      expect(cfg.fw).toBe('svelte');
      expect(cfg.style).toBe('svelte');
      expect(cfg.f7_version).toBe('9.4.0');
      expect(cfg.bundler).toBe('vite');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('multi-framework DB preserves core rows when upserting svelte and supports diff --fw svelte', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f7kit-multifw-'));
    try {
      const reg93 = path.join(tmp, 'registries/v9.3.0');
      const reg94 = path.join(tmp, 'registries/v9.4.0');
      fs.mkdirSync(reg93, { recursive: true });
      fs.mkdirSync(reg94, { recursive: true });

      const manifest: Manifest = {
        schema_version: 2,
        f7_version: '9.4.0',
        ref: 'HEAD',
        built_at: new Date().toISOString(),
        frameworks: ['core', 'svelte'],
        upstream_shas: {},
        coverage: {} as Manifest['coverage'],
        quality_gate: { passed: true, errors: [], warnings: [] },
      };

      const db94 = new F7Database(path.join(reg94, 'index.db'), false);
      db94.upsertFrameworkBundle(
        manifest,
        {
          fw: 'core',
          components: [
            {
              fw: 'core',
              slug: 'sheet-modal',
              name: 'Sheet Modal',
              dir_name: 'sheet',
              doc_slug: 'sheet-modal',
              kind: 'optional-js',
              category: 'Components',
              summary: 'Core sheet',
              has_js: true,
              import_name: 'Sheet',
              css_var_count: 1,
              demo_count: 0,
              related: [],
              source_path: 'src/core/components/sheet',
              source_hash: 'a',
            },
          ],
          docs: [],
          apis: [],
          demos: [],
        },
        { modules: [], cssVars: [], icons: [], aliases: UI_ALIASES },
      );
      db94.upsertFrameworkBundle(manifest, {
        fw: 'svelte',
        components: [
          {
            fw: 'svelte',
            slug: 'sheet-modal',
            name: 'Sheet Modal Svelte',
            dir_name: 'sheet',
            doc_slug: 'sheet-modal',
            kind: 'optional-js',
            category: 'Svelte Components',
            summary: 'Svelte sheet',
            has_js: true,
            import_name: 'Sheet',
            css_var_count: 1,
            demo_count: 0,
            related: [],
            source_path: 'src/core/components/sheet',
            source_hash: 'a',
          },
        ],
        docs: [],
        apis: [
          {
            fw: 'svelte',
            component_slug: 'sheet-modal',
            kind: 'wrapper_prop',
            name: 'Sheet.swipeToClose',
            signature: 'swipeToClose = false',
            type: 'any',
            default_value: 'false',
            description: 'Svelte prop',
            owner: 'Sheet',
          },
        ],
        demos: [],
        wrappers: [
          {
            fw: 'svelte',
            name: 'Sheet',
            filename: 'sheet.svelte',
            component_slug: 'sheet-modal',
            props: [{ name: 'swipeToClose', default_value: 'false', bindable: false }],
            snippets: ['children'],
            bindables: ['opened'],
            methods: ['instance'],
            events: [],
            source_path: 'src/svelte/components/sheet.svelte',
            source_hash: 'a',
          },
        ],
      });

      expect(db94.listComponents('core').length).toBe(1);
      expect(db94.listComponents('svelte').length).toBe(1);
      expect(db94.listWrappers('svelte').length).toBe(1);
      expect(db94.lookupApiSymbol('Sheet.swipeToClose', undefined, 5, 'svelte').length).toBe(1);
      db94.close();

      // Build v9.3.0 with an extra wrapper to verify diff --fw svelte detects removed wrapper
      const db93 = new F7Database(path.join(reg93, 'index.db'), false);
      db93.upsertFrameworkBundle(
        { ...manifest, f7_version: '9.3.0' },
        {
          fw: 'svelte',
          components: [],
          docs: [],
          apis: [],
          demos: [],
          wrappers: [
            {
              fw: 'svelte',
              name: 'OldWrapper',
              filename: 'old-wrapper.svelte',
              component_slug: 'app',
              props: [],
              snippets: [],
              bindables: [],
              methods: [],
              events: [],
              source_path: 'src/svelte/components/old-wrapper.svelte',
              source_hash: 'x',
            },
          ],
        },
        { modules: [], cssVars: [], icons: [], aliases: UI_ALIASES },
      );
      db93.close();

      const proc = Bun.spawn(
        ['bun', 'run', path.join(REPO_ROOT, 'bin/f7kit.ts'), 'diff', 'v9.3.0', 'v9.4.0', '--fw', 'svelte', '--json'],
        {
          cwd: REPO_ROOT,
          env: { ...process.env, F7KIT_CACHE_DIR: tmp },
          stdout: 'pipe',
          stderr: 'pipe',
        },
      );
      const [stdout, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
      expect(code).toBe(0);
      const parsed = JSON.parse(stdout);
      expect(parsed.data.has_breaking_removals).toBe(true);
      expect(parsed.data.diff.wrappers.removed).toEqual(['OldWrapper']);
      expect(parsed.data.diff.wrappers.added).toEqual(['Sheet']);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
