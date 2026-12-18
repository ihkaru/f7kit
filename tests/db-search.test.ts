import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UI_ALIASES } from '../src/core/aliases.ts';
import { F7Database, type RegistryBundle } from '../src/core/db.ts';
import { recommendComponents } from '../src/core/recommender.ts';

function buildTempDb(): { dir: string; db: F7Database } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f7kit-db-'));
  const dbPath = path.join(dir, 'index.db');
  const db = new F7Database(dbPath, false);

  const bundle: RegistryBundle = {
    manifest: {
      schema_version: 1,
      f7_version: '9.4.0',
      ref: 'HEAD',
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
        summary: 'Bottom sheet overlay modal for mobile actions and filters.',
        has_js: true,
        import_name: 'Sheet',
        css_var_count: 1,
        demo_count: 1,
        related: [],
        source_path: 'src/core/components/sheet',
        source_hash: 'a',
      },
      {
        fw: 'core',
        slug: 'panel',
        name: 'Panel / Side Panels',
        dir_name: 'panel',
        doc_slug: 'panel',
        kind: 'optional-js',
        category: 'Components',
        summary: 'Side navigation drawer (left/right panel).',
        has_js: true,
        import_name: 'Panel',
        css_var_count: 0,
        demo_count: 0,
        related: [],
        source_path: 'src/core/components/panel',
        source_hash: 'b',
      },
    ],
    modules: [],
    docs: [],
    apis: [],
    cssVars: [{ component_slug: 'sheet-modal', theme: 'root', name: '--f7-sheet-bg-color', value: '#fff' }],
    demos: [
      {
        fw: 'core',
        slug: 'sheet-modal',
        title: 'Sheet Modal',
        component_slug: 'sheet-modal',
        origin: 'kitchen-sink',
        filename: 'sheet-modal.html',
        route_path: '/sheet-modal/',
        source: '<div class="sheet-modal"></div>',
        f7_modules: ['sheet'],
        icons: ['trash_fill'],
        classes: ['sheet-modal'],
        variants: ['Swipe To Close'],
        source_path: 'kitchen-sink/core/pages/sheet-modal.html',
        source_hash: 'a',
      },
    ],
    icons: [
      { name: 'trash_fill', icon_set: 'f7', tokens: 'trash fill', source_path: 'src/f7/trash_fill.svg' },
      { name: 'cart_fill', icon_set: 'f7', tokens: 'cart fill', source_path: 'src/f7/cart_fill.svg' },
    ],
    aliases: UI_ALIASES,
  };

  db.rebuildFromBundle(bundle);
  return { dir, db };
}

describe('SQLite FTS5 Search, Aliases, Recommender & Icons', () => {
  test('alias expansion ranks sheet-modal #1 for "bottom sheet"', () => {
    const { dir, db } = buildTempDb();
    try {
      const { hits, expandedTargets } = db.search('bottom sheet', { fw: 'core', kind: 'all', limit: 5 });
      expect(expandedTargets).toContain('sheet-modal');
      expect(hits[0].slug).toBe('sheet-modal');
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('recommendComponents suggests sheet-modal for mobile bottom filter', () => {
    const { dir, db } = buildTempDb();
    try {
      const rec = recommendComponents(db, 'filter produk drawer bawah', 'core', 5);
      expect(rec.components.some((c) => c.slug === 'sheet-modal')).toBe(true);
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('verifyIcons distinguishes valid vs invalid icons', () => {
    const { dir, db } = buildTempDb();
    try {
      const res = db.verifyIcons(['trash_fill', 'definitely_not_real']);
      expect(res.valid).toEqual(['trash_fill']);
      expect(res.invalid.length).toBe(1);
      expect(res.invalid[0].name).toBe('definitely_not_real');
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
