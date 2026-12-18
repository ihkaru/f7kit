import { describe, expect, test } from 'bun:test';
import { runQualityGate } from '../src/core/quality-gate.ts';
import type { ComponentRecord, DocRecord, DemoRecord, ModuleRecord } from '../src/core/types.ts';

function makeFixture() {
  const components: ComponentRecord[] = [
    {
      fw: 'core',
      slug: 'sheet-modal',
      name: 'Sheet Modal',
      dir_name: 'sheet',
      doc_slug: 'sheet-modal',
      kind: 'optional-js',
      category: 'Components',
      summary: 'Sheet modal',
      has_js: true,
      import_name: 'Sheet',
      css_var_count: 1,
      demo_count: 1,
      related: [],
      source_path: 'src/core/components/sheet',
      source_hash: 'abc',
    },
  ];
  const modules: ModuleRecord[] = [
    { name: 'router', summary: 'Router', has_dts: true, exports: [], source_path: 'src/core/modules/router', source_hash: 'abc' },
  ];
  const docs: DocRecord[] = [
    {
      fw: 'core',
      slug: 'sheet-modal',
      title: 'Sheet Modal',
      category: 'Components',
      menu_order: 1,
      summary: 'Sheet',
      markdown: '# Sheet Modal\n\nClean markdown.\n',
      sections: [],
      props_tables: [],
      code_blocks: [],
      source_path: 'src/pug/docs/sheet-modal.pug',
      source_hash: 'abc',
    },
  ];
  const demos: DemoRecord[] = [
    {
      fw: 'core',
      slug: 'sheet-modal',
      title: 'Sheet Modal',
      component_slug: 'sheet-modal',
      origin: 'kitchen-sink',
      filename: 'sheet-modal.html',
      route_path: '/sheet-modal/',
      source: '<div class="page"></div>',
      f7_modules: ['sheet'],
      icons: [],
      classes: ['page'],
      variants: [],
      source_path: 'kitchen-sink/core/pages/sheet-modal.html',
      source_hash: 'abc',
    },
  ];

  return {
    expectedComponentDirs: ['sheet'],
    expectedModuleDirs: ['router'],
    expectedDocSlugs: ['sheet-modal'],
    expectedMenuDocSlugs: ['sheet-modal'],
    expectedDemoSlugs: ['sheet-modal'],
    expectedCssVarDirs: ['sheet'],
    parsedCssVarDirs: ['sheet'],
    components,
    modules,
    docs,
    demos,
    cssVars: [{ component_slug: 'sheet-modal', theme: 'root' as const, name: '--f7-sheet-bg-color', value: '#fff' }],
    apisCount: 10,
    iconsCount: 2500,
    passiveIndex: 'COMPONENTS: sheet-modal\n',
  };
}

describe('Quality Gate', () => {
  test('passes when 100% of components, docs, demos, css vars, and passive index match', () => {
    const gate = runQualityGate(makeFixture());
    expect(gate.passed).toBe(true);
    expect(gate.errors).toEqual([]);
  });

  test('fails if any component dir is missing', () => {
    const fx = makeFixture();
    fx.expectedComponentDirs.push('dialog');
    const gate = runQualityGate(fx);
    expect(gate.passed).toBe(false);
    expect(gate.coverage.components_missing).toEqual(['dialog']);
  });

  test('fails if raw Pug mixin leaks into markdown', () => {
    const fx = makeFixture();
    fx.docs[0].markdown += '\n+cssVars("sheet")\n';
    const gate = runQualityGate(fx);
    expect(gate.passed).toBe(false);
    expect(gate.coverage.leaked_mixins.length).toBeGreaterThan(0);
  });

  test('fails if passive-index drops a component slug', () => {
    const fx = makeFixture();
    fx.passiveIndex = 'COMPONENTS: none\n';
    const gate = runQualityGate(fx);
    expect(gate.passed).toBe(false);
    expect(gate.coverage.passive_index_missing_components).toEqual(['sheet-modal']);
  });

  test('fails if a non-internal component has doc_slug=null or an unmapped Components doc exists', () => {
    const fx = makeFixture();
    fx.components[0].doc_slug = null;
    const gate1 = runQualityGate(fx);
    expect(gate1.passed).toBe(false);
    expect(gate1.coverage.unlinked_components).toEqual(['sheet-modal']);

    const fx2 = makeFixture();
    fx2.docs.push({
      ...fx2.docs[0],
      slug: 'orphan-comp',
      title: 'Orphan Comp',
      category: 'Components',
    });
    fx2.expectedDocSlugs.push('orphan-comp');
    const gate2 = runQualityGate(fx2);
    expect(gate2.passed).toBe(false);
    expect(gate2.coverage.unmapped_component_docs).toEqual(['orphan-comp']);
  });

  test('fails if apisCount falls below minApis floor', () => {
    const fx = makeFixture();
    const gate = runQualityGate({ ...fx, apisCount: 5, minApis: 50 });
    expect(gate.passed).toBe(false);
  });
});
