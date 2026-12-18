import type { DocSection, PropsTable } from '../core/types.ts';

export interface ParsedDocHtml {
  title: string;
  summary: string;
  markdown: string;
  sections: DocSection[];
  props_tables: PropsTable[];
  code_blocks: { lang: string; code: string }[];
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function htmlToDocMarkdown(html: string): Promise<ParsedDocHtml> {
  const { parse } = await import('node-html-parser');
  const root = parse(html);
  const content = root.querySelector('.docs-content') || root.querySelector('main') || root;

  // Strip non-content elements
  for (const sel of [
    '.docs-nav',
    '.docs-index',
    '.improve-docs-link',
    'script',
    'style',
    '.with-device',
    'f7-motion-badge',
  ]) {
    for (const el of content.querySelectorAll(sel)) {
      el.remove();
    }
  }
  for (const el of content.querySelectorAll('*')) {
    if (el.tagName && el.tagName.toLowerCase().startsWith('f7-motion-')) {
      el.remove();
    }
  }

  const h1 = content.querySelector('h1');
  const title = decodeEntities((h1?.textContent || '').trim()) || 'Untitled';
  const sections: DocSection[] = [];
  const propsTables: PropsTable[] = [];
  const codeBlocks: { lang: string; code: string }[] = [];

  type HtmlNode = ReturnType<typeof parse>;

  function inlineMd(node: HtmlNode): string {
    if (node.nodeType === 3) {
      return decodeEntities(node.rawText).replace(/\s+/g, ' ');
    }
    const tag = (node.tagName || '').toLowerCase();
    if (!tag) {
      return node.childNodes.map((c) => inlineMd(c as HtmlNode)).join('');
    }
    if (tag === 'code') {
      const txt = decodeEntities(node.textContent).trim();
      return `\`${txt.replace(/`/g, '\\`')}\``;
    }
    if (tag === 'strong' || tag === 'b') {
      const inner = node.childNodes.map((c) => inlineMd(c as HtmlNode)).join('').trim();
      return inner ? `**${inner}**` : '';
    }
    if (tag === 'em' || tag === 'i') {
      const inner = node.childNodes.map((c) => inlineMd(c as HtmlNode)).join('').trim();
      return inner ? `*${inner}*` : '';
    }
    if (tag === 'a') {
      const href = node.getAttribute('href') || '';
      const inner = node.childNodes.map((c) => inlineMd(c as HtmlNode)).join('').trim();
      if (!inner) return '';
      return href ? `[${inner}](${href})` : inner;
    }
    if (tag === 'br') return '  \n';
    return node.childNodes.map((c) => inlineMd(c as HtmlNode)).join('');
  }

  function tableToMd(tableEl: HtmlNode): string {
    const isParamsTable = (tableEl.getAttribute('class') || '').includes('params-table');
    const headers: string[] = [];
    const ths = tableEl.querySelectorAll('thead th');
    for (const th of ths) {
      headers.push(decodeEntities(th.textContent).replace(/\s+/g, ' ').trim());
    }

    const rows: string[][] = [];
    const trs = tableEl.querySelectorAll('tbody tr');
    for (const tr of trs) {
      const cells = tr.querySelectorAll('th, td');
      if (cells.length === 1 && (cells[0].getAttribute('colspan') || Number(cells[0].getAttribute('colspan')) > 1)) {
        const groupLabel = decodeEntities(cells[0].textContent).replace(/\s+/g, ' ').trim();
        if (groupLabel) {
          rows.push([`**${groupLabel}**`, ...Array(Math.max(0, headers.length - 1)).fill('')]);
        }
        continue;
      }
      const row = cells.map((c) =>
        inlineMd(c as HtmlNode)
          .replace(/\|/g, '\\|')
          .replace(/\s+/g, ' ')
          .trim(),
      );
      if (row.some((cell) => cell.length > 0)) rows.push(row);
    }

    if (headers.length === 0 && rows.length === 0) return '';
    const effectiveHeaders = headers.length > 0 ? headers : rows[0].map((_, idx) => `Col ${idx + 1}`);
    if (isParamsTable) {
      propsTables.push({ title, headers: effectiveHeaders, rows });
    }

    const mdLines = [
      `| ${effectiveHeaders.join(' | ')} |`,
      `| ${effectiveHeaders.map(() => '---').join(' | ')} |`,
      ...rows.map((r) => {
        const padded = effectiveHeaders.map((_, idx) => r[idx] ?? '');
        return `| ${padded.join(' | ')} |`;
      }),
    ];
    return mdLines.join('\n');
  }

  function blockMd(node: HtmlNode): string {
    if (node.nodeType === 3) {
      const txt = decodeEntities(node.rawText).trim();
      return txt;
    }
    const tag = (node.tagName || '').toLowerCase();
    if (!tag) {
      return node.childNodes.map((c) => blockMd(c as HtmlNode)).filter(Boolean).join('\n\n');
    }

    const cssVarsAttr = node.getAttribute('data-f7kit-css-vars');
    if (cssVarsAttr !== undefined) {
      return `> CSS Variables: see \`f7kit vars ${cssVarsAttr || 'app'}\``;
    }
    const demoAttr = node.getAttribute('data-f7kit-demo');
    if (demoAttr !== undefined) {
      const [, src, url] = demoAttr.split(':');
      const slug = (url || src || '').replace(/\.(f7\.html|html|svelte|vue|jsx)$/, '');
      return `> Live Demo: \`f7kit demo ${slug}\` (\`${src}\`)`;
    }

    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag.slice(1));
      const text = decodeEntities(node.textContent).replace(/\s+/g, ' ').trim();
      if (!text) return '';
      sections.push({ id: slugify(text), level, title: text });
      return `${'#'.repeat(level)} ${text}`;
    }

    if (tag === 'p') {
      const text = inlineMd(node).replace(/\s+/g, ' ').trim();
      return text;
    }

    if (tag === 'pre') {
      const codeEl = node.querySelector('code');
      const cls = codeEl?.getAttribute('class') || '';
      const langMatch = cls.match(/language-([a-z0-9_-]+)/i);
      const lang = langMatch ? langMatch[1] : 'html';
      const code = decodeEntities((codeEl ? codeEl.textContent : node.textContent) || '').trimEnd();
      if (!code.trim()) return '';
      codeBlocks.push({ lang, code });
      return `\`\`\`${lang}\n${code}\n\`\`\``;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items: string[] = [];
      let idx = 1;
      for (const child of node.childNodes) {
        const el = child as HtmlNode;
        if ((el.tagName || '').toLowerCase() === 'li') {
          const prefix = tag === 'ol' ? `${idx++}. ` : '- ';
          const text = inlineMd(el).replace(/\s+/g, ' ').trim();
          if (text) items.push(prefix + text);
        }
      }
      return items.join('\n');
    }

    if (tag === 'table') {
      return tableToMd(node);
    }

    if (tag === 'blockquote' || (node.getAttribute('class') || '').includes('important-note')) {
      const inner = node.childNodes
        .map((c) => blockMd(c as HtmlNode))
        .filter(Boolean)
        .join('\n')
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n');
      return inner;
    }

    return node.childNodes.map((c) => blockMd(c as HtmlNode)).filter(Boolean).join('\n\n');
  }

  const markdown = content.childNodes
    .map((c) => blockMd(c as HtmlNode))
    .filter(Boolean)
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // First non-heading paragraph as summary
  let summary = '';
  for (const line of markdown.split('\n\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('```') || trimmed.startsWith('|') || trimmed.startsWith('>')) {
      continue;
    }
    summary = trimmed.slice(0, 240);
    break;
  }

  return {
    title,
    summary: summary || title,
    markdown: markdown + '\n',
    sections,
    props_tables: propsTables,
    code_blocks: codeBlocks,
  };
}
