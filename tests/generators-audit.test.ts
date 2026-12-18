import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { coreAdapter } from '../src/adapters/core/index.ts';
import { parseFieldsDsl } from '../src/adapters/core/templates.ts';
import { runAudit } from '../src/audit/runner.ts';
import { patchMarkedBlock, patchRoutesJs } from '../src/generators/patcher.ts';
import { writeGeneratedFile } from '../src/generators/writer.ts';

describe('Generators, Patcher & Static Audit', () => {
  test('patchMarkedBlock is idempotent on repeated boost runs', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f7kit-boost-'));
    try {
      const op1 = patchMarkedBlock('AGENTS.md', 'f7kit', '[Framework7 Index v9.4.0]', { cwd: tmp });
      expect(op1.action).toBe('create');
      const op2 = patchMarkedBlock('AGENTS.md', 'f7kit', '[Framework7 Index v9.4.0]', { cwd: tmp });
      expect(op2.action).toBe('skip');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('patchRoutesJs adds route and skips duplicate route idempotently', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f7kit-routes-'));
    try {
      const op1 = patchRoutesJs(
        'src/js/routes.js',
        { routePath: '/orders/', componentRelPath: '../pages/orders.f7', importName: 'OrdersPage' },
        { cwd: tmp },
      );
      expect(op1.action).toBe('create');
      const content = fs.readFileSync(path.join(tmp, 'src/js/routes.js'), 'utf8');
      expect(content).toContain("path: '/orders/'");
      expect(content).toContain('component: OrdersPage');

      const op2 = patchRoutesJs(
        'src/js/routes.js',
        { routePath: '/orders/', componentRelPath: '../pages/orders.f7', importName: 'OrdersPage' },
        { cwd: tmp },
      );
      expect(op2.action).toBe('skip');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('writeGeneratedFile respects --dry-run and throws conflict without --force', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f7kit-write-'));
    try {
      const dry = writeGeneratedFile('src/pages/test.f7', '<template></template>', { cwd: tmp, dryRun: true, diff: true });
      expect(dry.action).toBe('create');
      expect(dry.diff).toContain('+');
      expect(fs.existsSync(path.join(tmp, 'src/pages/test.f7'))).toBe(false);

      writeGeneratedFile('src/pages/test.f7', 'v1', { cwd: tmp });
      expect(() => writeGeneratedFile('src/pages/test.f7', 'v2', { cwd: tmp })).toThrow();
      const forced = writeGeneratedFile('src/pages/test.f7', 'v2', { cwd: tmp, force: true });
      expect(forced.action).toBe('update');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('generated page, sheet, and form pass static audit with 0 issues', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f7kit-audit-clean-'));
    try {
      const project = coreAdapter.detectProject(tmp);
      const page = coreAdapter.renderPage({ name: 'orders', title: 'Orders', layout: 'searchbar', back: true, style: 'f7' });
      const sheet = coreAdapter.renderSheet({ name: 'filter', title: 'Filter', variant: 'swipe', style: 'f7' });
      const form = coreAdapter.renderForm(
        { name: 'checkout', fields: parseFieldsDsl('name:text:required,method:smart-select,birth:calendar,agree:toggle') },
        'f7',
      );
      fs.mkdirSync(path.join(tmp, 'src/pages'), { recursive: true });
      fs.mkdirSync(path.join(tmp, 'src/components'), { recursive: true });
      fs.writeFileSync(path.join(tmp, 'src', page.relPath), page.content);
      fs.writeFileSync(path.join(tmp, 'src', sheet.relPath), sheet.content);
      fs.writeFileSync(path.join(tmp, 'src', form.relPath), form.content);

      const res = await runAudit({
        cwd: tmp,
        paths: ['src'],
        staged: false,
        adapter: coreAdapter,
        project,
        db: null,
      });
      expect(res.issues).toEqual([]);

      // Verify valid F7 v9 component syntax (no invalid export const inside function, no $onBeforeRemove)
      const popup = coreAdapter.renderPopup({ name: 'preview', title: 'Preview', variant: 'push', style: 'f7' });
      const actions = coreAdapter.renderActions({ name: 'item', variant: 'groups', style: 'f7' });
      const popover = coreAdapter.renderPopover({ name: 'menu', style: 'f7' });
      const masterDetail = coreAdapter.renderPage({
        name: 'detail',
        title: 'Detail',
        layout: 'master-detail',
        back: true,
        style: 'f7',
      });
      expect(masterDetail.content).toContain('grid-cols-1 medium-grid-cols-2');
      expect(masterDetail.content).not.toContain('col-100');
      expect(masterDetail.content).not.toContain('medium-40');

      const swipeoutList = coreAdapter.renderList({ name: 'orders', title: 'Orders', variant: 'swipeout', style: 'f7' });
      expect(swipeoutList.content).toContain('list-dividers-ios');
      expect(swipeoutList.content).not.toContain(' dividers-ios');
      expect(swipeoutList.content).toContain('const items =');

      const allArtifacts = [
        ...['standard', 'tabs', 'searchbar', 'ptr', 'infinite', 'master-detail'].map((layout) =>
          coreAdapter.renderPage({ name: `p-${layout}`, title: 'P', layout, back: true, style: 'f7' }),
        ),
        coreAdapter.renderComponent({ name: 'c', title: 'C', style: 'f7' }),
        sheet,
        popup,
        coreAdapter.renderDialog({ name: 'd' }),
        actions,
        popover,
        form,
        ...['simple', 'media', 'sortable', 'swipeout', 'accordion', 'contacts', 'virtual', 'cards'].map((variant) =>
          coreAdapter.renderList({ name: `l-${variant}`, title: 'L', variant, style: 'f7' }),
        ),
        coreAdapter.renderStore({ name: 's' }),
        ...coreAdapter.renderCrud({ resource: 'item', fields: [], style: 'f7' }),
      ];

      for (const art of allArtifacts) {
        expect(art.content).not.toContain('$onBeforeRemove');
        if (art.relPath.endsWith('.f7') || art.relPath.endsWith('.f7.html')) {
          expect(art.content).not.toContain('export const ');
        }
        const scriptMatch = art.content.match(/<script>([\s\S]*?)<\/script>/);
        const js = scriptMatch ? scriptMatch[1] : art.content;
        const body = js
          .replace(/^\s*import\s+[\s\S]*?;\s*$/gm, '')
          .replace(/\bexport\s+default\b/, 'return')
          .replace(/\bexport\s+function\b/g, 'function')
          .replace(/\bexport\s+const\b/g, 'const');
        expect(() => new Function('$render', '$h', body)).not.toThrow();
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('audit catches raw <dialog>, broken .page, direct <li> in .list, deprecated v8 classes, and missing .destroy()', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f7kit-audit-bad-'));
    try {
      const project = coreAdapter.detectProject(tmp);
      fs.mkdirSync(path.join(tmp, 'src/pages'), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, 'src/pages/bad.f7'),
        `<template><div class="page"><dialog open>Hi</dialog><div class="row no-gap"><div class="col-100 medium-40"></div></div><div class="list dividers-ios"><li>bad</li></div></div></template>
         <script>const s = $f7.sheet.create({ el: '.s' });</script>`,
      );
      const res = await runAudit({ cwd: tmp, paths: ['src'], staged: false, adapter: coreAdapter, project, db: null });
      const rules = res.issues.map((i) => i.rule);
      expect(rules).toContain('f7/no-raw-html-control');
      expect(rules).toContain('f7/broken-dom-structure');
      expect(rules).toContain('f7/missing-destroy');
      expect(rules).toContain('f7/deprecated-v8-class');
      expect(res.issues.some((i) => i.message.includes('direct <li>'))).toBe(true);
      expect(res.issues.some((i) => i.message.includes("'col-100'"))).toBe(true);
      expect(res.issues.some((i) => i.message.includes("'dividers-ios'"))).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
