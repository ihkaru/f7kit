import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UI_ALIASES } from '../src/core/aliases.ts';
import { F7Database, type RegistryBundle } from '../src/core/db.ts';

const REPO_ROOT = path.resolve(import.meta.dir, '..');

function writeMiniRegistry(cacheDir: string, ver: string, extraComp: boolean, includeApi: boolean) {
  const regDir = path.join(cacheDir, 'registries', ver);
  fs.mkdirSync(regDir, { recursive: true });
  const db = new F7Database(path.join(regDir, 'index.db'), false);
  const bundle: RegistryBundle = {
    manifest: {
      schema_version: 1,
      f7_version: ver.replace(/^v/, ''),
      ref: ver,
      built_at: new Date().toISOString(),
      frameworks: ['core'],
      upstream_shas: {},
      coverage: {} as RegistryBundle['manifest']['coverage'],
      quality_gate: { passed: true, errors: [], warnings: [] },
    },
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
        summary: 'Sheet',
        has_js: true,
        import_name: 'Sheet',
        css_var_count: 1,
        demo_count: 0,
        related: [],
        source_path: 'src/core/components/sheet',
        source_hash: 'a',
      },
      ...(extraComp
        ? [
            {
              fw: 'core' as const,
              slug: 'new-widget',
              name: 'New Widget',
              dir_name: 'new-widget',
              doc_slug: 'new-widget',
              kind: 'optional-js' as const,
              category: 'Components',
              summary: 'New',
              has_js: true,
              import_name: 'NewWidget',
              css_var_count: 0,
              demo_count: 0,
              related: [],
              source_path: 'src/core/components/new-widget',
              source_hash: 'b',
            },
          ]
        : []),
    ],
    modules: [],
    docs: [],
    apis: includeApi
      ? [
          {
            component_slug: 'sheet-modal',
            kind: 'parameter',
            name: 'oldProp',
            signature: 'oldProp?: boolean',
            type: 'boolean',
            default_value: null,
            description: 'Old prop',
            owner: 'Sheet.Parameters',
          },
        ]
      : [],
    cssVars: extraComp
      ? [{ component_slug: 'sheet-modal', theme: 'root', name: '--f7-new-var', value: '1px' }]
      : [],
    demos: [],
    icons: [],
    aliases: UI_ALIASES,
  };
  db.rebuildFromBundle(bundle);
  db.close();
}

describe('f7kit diff', () => {
  test('detects added components/vars and removed APIs between two registry versions', async () => {
    const tmpCache = fs.mkdtempSync(path.join(os.tmpdir(), 'f7kit-diff-'));
    try {
      writeMiniRegistry(tmpCache, 'v9.3.0', false, true);
      writeMiniRegistry(tmpCache, 'v9.4.0', true, false);

      const proc = Bun.spawn(
        ['bun', 'run', path.join(REPO_ROOT, 'bin/f7kit.ts'), 'diff', 'v9.3.0', 'v9.4.0', '--json'],
        {
          cwd: REPO_ROOT,
          env: { ...process.env, F7KIT_CACHE_DIR: tmpCache },
          stdout: 'pipe',
          stderr: 'pipe',
        },
      );
      const [stdout, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
      expect(code).toBe(0);
      const parsed = JSON.parse(stdout);
      expect(parsed.ok).toBe(true);
      expect(parsed.data.has_changes).toBe(true);
      expect(parsed.data.has_breaking_removals).toBe(true);
      expect(parsed.data.diff.components.added).toEqual(['new-widget']);
      expect(parsed.data.diff.css_vars.added).toEqual(['sheet-modal:root:--f7-new-var']);
      expect(parsed.data.diff.apis.removed).toEqual(['sheet-modal:parameter:oldProp']);

      // Missing version exits 3
      const missingProc = Bun.spawn(
        ['bun', 'run', path.join(REPO_ROOT, 'bin/f7kit.ts'), 'diff', 'v9.3.0', 'v9.9.9', '--json'],
        {
          cwd: REPO_ROOT,
          env: { ...process.env, F7KIT_CACHE_DIR: tmpCache },
          stdout: 'pipe',
          stderr: 'pipe',
        },
      );
      const missingCode = await missingProc.exited;
      expect(missingCode).toBe(3);
    } finally {
      fs.rmSync(tmpCache, { recursive: true, force: true });
    }
  });
});
