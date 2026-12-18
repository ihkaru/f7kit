import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { htmlToDocMarkdown } from '../src/parsers/html-to-md.ts';
import { parseComponentDts } from '../src/parsers/dts.ts';
import { extractDemoMetadata } from '../src/parsers/demo.ts';

describe('Parsers (HTML->MD, .d.ts, Demo metadata)', () => {
  test('htmlToDocMarkdown extracts title, summary, params table, and strips scripts', async () => {
    const html = `
      <div class="docs-content">
        <h1>Sheet Modal</h1>
        <script>console.log('noise')</script>
        <p>Sheet Modal is a special overlay type which is similar to Picker/Calendar overlay.</p>
        <h2>Sheet Parameters</h2>
        <table class="params-table">
          <thead><tr><th>Parameter</th><th>Type</th><th>Default</th><th>Description</th></tr></thead>
          <tbody><tr><td><code>swipeToClose</code></td><td>boolean</td><td>false</td><td>Close on swipe</td></tr></tbody>
        </table>
        <div data-f7kit-css-vars="sheet"></div>
        <div data-f7kit-demo="core:sheet-modal.html:sheet-modal"></div>
      </div>
    `;
    const parsed = await htmlToDocMarkdown(html);
    expect(parsed.title).toBe('Sheet Modal');
    expect(parsed.markdown).not.toContain('console.log');
    expect(parsed.markdown).toContain('f7kit vars sheet');
    expect(parsed.markdown).toContain('f7kit demo sheet-modal');
    expect(parsed.props_tables.length).toBe(1);
    expect(parsed.props_tables[0].rows[0][0]).toContain('swipeToClose');
  });

  test('parseComponentDts extracts parameters, events, and instance methods', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'f7kit-dts-'));
    const dtsPath = path.join(tmpDir, 'sheet.d.ts');
    fs.writeFileSync(
      dtsPath,
      `
      export namespace Sheet {
        export interface Parameters {
          /** Enable swipe to close (default false) */
          swipeToClose?: boolean;
        }
        export interface Events {
          /** Event will be fired when Sheet starts opening */
          open?: (sheet: Sheet) => void;
        }
        export interface Sheet {
          /** Open sheet */
          open(animate?: boolean): void;
        }
      }
      `,
      'utf8',
    );
    try {
      const { apis } = await parseComponentDts(dtsPath, 'sheet-modal');
      expect(apis.some((a) => a.kind === 'parameter' && a.name === 'swipeToClose' && a.default_value === 'false')).toBe(true);
      expect(apis.some((a) => a.kind === 'event' && a.name === 'open')).toBe(true);
      expect(apis.some((a) => a.kind === 'instance_method' && a.name === 'open')).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('extractDemoMetadata finds modules, icons, and variants', () => {
    const source = `
      <div class="page">
        <div class="block-title">Swipe Sheet</div>
        <i class="icon f7-icons">trash_fill</i>
        <i class="icon f7-icons">plus_circle</i>
      </div>
      <script>
        const s = $f7.sheet.create({ el: '.my-sheet' });
      </script>
    `;
    const meta = extractDemoMetadata(source, new Set(['sheet', 'dialog']));
    expect(meta.f7_modules).toContain('sheet');
    expect(meta.icons).toEqual(['plus_circle', 'trash_fill']);
    expect(meta.variants).toContain('Swipe Sheet');
  });
});
