import fs from 'node:fs';

export interface MenuEntry {
  category: string;
  slug: string;
  label: string;
  order: number;
  href: string;
}

export async function parseDocsMenu(menuPugPath: string): Promise<MenuEntry[]> {
  const pug = (await import('pug')).default;
  const { parse } = await import('node-html-parser');

  // Compile _docs-menu.pug after stripping external includes (_docs-menu-frameworks, _docs-menu-sponsors)
  const raw = fs
    .readFileSync(menuPugPath, 'utf8')
    .replace(/include\s+_docs-menu-frameworks\s*/g, '')
    .replace(/include\s+_docs-menu-sponsors\s*/g, '');

  const html = pug.render(raw, { filename: menuPugPath });
  const root = parse(html);

  const entries: MenuEntry[] = [];
  let order = 0;

  // Top-level li elements contain .title and nested ul > li > a
  const topLis = root.querySelectorAll('.docs-nav-menu > ul > li');
  for (const li of topLis) {
    const titleEl = li.querySelector('.title');
    const category = titleEl ? titleEl.textContent.trim() : 'General';
    const links = li.querySelectorAll('ul li a');
    for (const a of links) {
      const href = (a.getAttribute('href') || '').trim();
      const label = a.textContent.trim();
      if (!href || !href.endsWith('.html')) continue;
      if (href.startsWith('/') || href.startsWith('http')) continue;
      const slug = href.replace(/\.html$/, '');
      entries.push({ category, slug, label, order: order++, href });
    }
  }

  return entries;
}
