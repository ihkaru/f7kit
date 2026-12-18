import fs from 'node:fs';
import path from 'node:path';

export interface PugRenderContext {
  websiteDir: string;
  f7Version: string;
  f7ReleaseDate: string;
  componentsWithCssVars: string[];
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function applyCodeFilter(content: string): string {
  // Mirror framework7-website/build/utils/create-code-filter.js
  return content.replace(/```([a-z]*)([^`]*)```/g, (_match, lang: string, code: string) => {
    return `:code(lang="${lang}")${code.trimEnd()}`;
  });
}

function applyInlineCodeTags(content: string): string {
  // Mirror framework7-website/build/utils/create-inline-code-tags.js while skipping :code blocks
  const lines = content.split('\n');
  let inCodeFilter = false;
  let codeIndent = 0;

  return lines
    .map((line) => {
      const trimmed = line.trim();
      const indent = line.search(/\S/);
      if (inCodeFilter) {
        if (trimmed === '' || (indent >= 0 && indent > codeIndent)) {
          return line;
        }
        inCodeFilter = false;
      }
      if (/^:(?:code|coreSource|svelteSource|vueSource|reactSource)\b/.test(trimmed)) {
        inCodeFilter = true;
        codeIndent = indent >= 0 ? indent : 0;
        return line;
      }
      return line.replace(/`([^\n`]*)`/g, (full, code: string) => {
        if (full.includes('${') || full.includes('` : $h`')) return full;
        const escaped = code.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return `<code>${escaped}</code>`;
      });
    })
    .join('\n');
}

export async function renderPugDoc(filePath: string, ctx: PugRenderContext): Promise<string> {
  const pug = (await import('pug')).default;
  const raw = fs.readFileSync(filePath, 'utf8');
  const preprocessed = applyInlineCodeTags(applyCodeFilter(raw));

  const codeFilter = (text: string, options?: { lang?: string }) => {
    const lang = options?.lang || 'html';
    return `<pre><code class="language-${escapeHtml(lang)}">${escapeHtml(text)}</code></pre>`;
  };

  const sourceFilter = (lang: string) => (text: string) => {
    return `<pre><code class="language-${lang}">${escapeHtml(text)}</code></pre>`;
  };

  const locals: Record<string, unknown> = {
    basedir: path.join(ctx.websiteDir, 'src/pug'),
    filename: filePath,
    pretty: false,
    filters: {
      code: codeFilter,
      code_inline: (text: string) => `<code>${escapeHtml(text)}</code>`,
      coreSource: sourceFilter('html'),
      svelteSource: sourceFilter('svelte'),
      vueSource: sourceFilter('html'),
      reactSource: sourceFilter('jsx'),
    },
    // Locals expected by _docs-template.pug, _mixins.pug, and docs/*.pug
    cssHash: '0',
    jsHash: '0',
    cdn: false,
    srcFileUrl: '',
    releaseVersion: ctx.f7Version,
    releaseDate: ctx.f7ReleaseDate,
    release: { version: ctx.f7Version, date: ctx.f7ReleaseDate },
    iconsManifest: [],
    componentsWithCssVars: ctx.componentsWithCssVars,
    inlineSvg: () => '',
    getJSONData: () => ({}),
    getYamlData: () => ({}),
    getSponsors: () => [],
    releaseNotes: () => '',
    cssVars: (component: string) => `<div data-f7kit-css-vars="${escapeHtml(String(component || ''))}"></div>`,
    examplePreview: (fw: string, src: string, url = '') =>
      `<div data-f7kit-demo="${escapeHtml(String(fw))}:${escapeHtml(String(src))}:${escapeHtml(String(url))}"></div>`,
  };

  try {
    return pug.render(preprocessed, locals);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Pug compile error in ${filePath}: ${msg}`);
  }
}
