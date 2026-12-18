import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DemoRecord } from '../core/types.ts';

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function kebabToTitle(slug: string): string {
  return slug
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

function pascalToKebab(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
}

function parseSvelteRoutesMap(routesJsPath: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!fs.existsSync(routesJsPath)) return map;
  const content = fs.readFileSync(routesJsPath, 'utf8');

  const importMap = new Map<string, string>();
  const impRegex = /import\s+(\w+)\s+from\s+['"]\.\/pages\/([^'"]+\.svelte)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = impRegex.exec(content)) !== null) {
    importMap.set(m[1], m[2].replace(/\.svelte$/, ''));
  }

  const routeRegex = /path:\s*['"]([^'"]+)['"][\s\S]*?component:\s*(\w+)/g;
  while ((m = routeRegex.exec(content)) !== null) {
    const slug = importMap.get(m[2]);
    if (slug && !map.has(slug)) map.set(slug, m[1]);
  }
  return map;
}

export function extractSvelteDemoMetadata(
  source: string,
  knownModuleNames: Set<string>,
): { f7_modules: string[]; icons: string[]; classes: string[]; variants: string[] } {
  const f7Modules = new Set<string>();
  const icons = new Set<string>();
  const classes = new Set<string>();
  const variants: string[] = [];

  // 1. Detect f7.<mod> calls
  const apiCallRegex = /\bf7\.([a-zA-Z0-9_]+)/g;
  let m: RegExpExecArray | null;
  while ((m = apiCallRegex.exec(source)) !== null) {
    const mod = m[1].replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    if (knownModuleNames.has(mod)) f7Modules.add(mod);
  }

  // 2. Detect imported Framework7 Svelte components
  const impRegex = /import\s*\{([^}]+)\}\s*from\s*['"]framework7-svelte['"]/g;
  while ((m = impRegex.exec(source)) !== null) {
    for (const rawSpec of m[1].split(',')) {
      const sym = rawSpec.trim().split(/\s+as\s+/)[0]?.trim();
      if (!sym) continue;
      classes.add(sym);
      const kebab = pascalToKebab(sym);
      if (knownModuleNames.has(kebab)) f7Modules.add(kebab);
    }
  }

  // 3. Detect icons: f7:name, f7="name", <i class="icon f7-icons">name</i>
  const f7Prefix = /f7:([a-z0-9_]+)/g;
  while ((m = f7Prefix.exec(source)) !== null) icons.add(m[1]);
  const f7Attr = /\bf7=["']([a-z0-9_]+)["']/g;
  while ((m = f7Attr.exec(source)) !== null) icons.add(m[1]);
  const f7IconTag = /<i[^>]*class="[^"]*f7-icons[^"]*"[^>]*>([^<]+)<\/i>/g;
  while ((m = f7IconTag.exec(source)) !== null) {
    const name = m[1].trim();
    if (name && !name.includes('{')) icons.add(name);
  }

  // 4. Extract <BlockTitle>...</BlockTitle> variants
  const btRegex = /<BlockTitle[^>]*>([^<{]+)<\/BlockTitle>/g;
  while ((m = btRegex.exec(source)) !== null) {
    const txt = m[1].replace(/\s+/g, ' ').trim();
    if (txt && !variants.includes(txt)) variants.push(txt);
  }

  return {
    f7_modules: [...f7Modules].sort(),
    icons: [...icons].sort(),
    classes: [...classes].sort().slice(0, 80),
    variants: variants.slice(0, 20),
  };
}

export function parseSvelteDemos(
  f7RepoDir: string,
  resolveComponentSlug: (demoSlug: string) => string,
  knownModuleNames: Set<string>,
): DemoRecord[] {
  const routesMap = parseSvelteRoutesMap(path.join(f7RepoDir, 'kitchen-sink/svelte/src/routes.js'));
  const ksDir = path.join(f7RepoDir, 'kitchen-sink/svelte/src/pages');
  const files = fs
    .readdirSync(ksDir)
    .filter((f) => f.endsWith('.svelte'))
    .sort();

  return files.map((filename) => {
    const slug = filename.replace(/\.svelte$/, '');
    const fullPath = path.join(ksDir, filename);
    const source = fs.readFileSync(fullPath, 'utf8');
    const meta = extractSvelteDemoMetadata(source, knownModuleNames);

    const navTitleMatch = source.match(/<Navbar[^>]*title=["']([^"']+)["']/);
    const title = navTitleMatch ? navTitleMatch[1].trim() : kebabToTitle(slug);

    return {
      fw: 'svelte',
      slug,
      title,
      component_slug: resolveComponentSlug(slug),
      origin: 'kitchen-sink',
      filename,
      route_path: routesMap.get(slug) ?? `/${slug}/`,
      source,
      f7_modules: meta.f7_modules,
      icons: meta.icons,
      classes: meta.classes,
      variants: meta.variants,
      source_path: `kitchen-sink/svelte/src/pages/${filename}`,
      source_hash: sha256(source),
    };
  });
}
