import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DemoRecord, FrameworkId } from '../core/types.ts';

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

function cleanDocsDemoSource(raw: string): string {
  let source = raw;
  const match = source.match(/<!-- source start -->([\s\S]*?)<!-- source end -->/);
  if (match && match[1]) {
    const templateContent = match[1]
      .replace(/^\n/, '')
      .split('\n')
      .map((line) => {
        const leadingSpaces = line.match(/^ */)?.[0].length ?? 0;
        return leadingSpaces > 4 ? line.slice(4) : line;
      })
      .join('\n');
    const afterTemplate = source.split('</template>')[1]?.trim() || '';
    source = `<template>\n${templateContent}</template>\n${afterTemplate}`.replace(/[ ]*<\/template>/, '</template>');
    if (!source.includes('<script>') && !source.includes('<style>')) {
      const inner = source.split('<template>')[1]?.split('</template>')[0] || '';
      source = inner.trim();
    }
  }
  if (source.includes('// SKIP SOURCE START') && source.includes('// SKIP SOURCE END')) {
    source = source.split('// SKIP SOURCE START')[0] + source.split('// SKIP SOURCE END')[1];
  }
  return source.trim() + '\n';
}

function parseRoutesMap(routesJsPath: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!fs.existsSync(routesJsPath)) return map;
  const content = fs.readFileSync(routesJsPath, 'utf8');
  const entryRegex = /path:\s*['"]([^'"]+)['"][\s\S]*?componentUrl:\s*['"]\.\/pages\/([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = entryRegex.exec(content)) !== null) {
    const slug = m[2].replace(/\.html$/, '');
    if (!map.has(slug)) map.set(slug, m[1]);
  }
  return map;
}

export function extractDemoMetadata(
  source: string,
  knownModuleNames: Set<string>,
): { f7_modules: string[]; icons: string[]; classes: string[]; variants: string[] } {
  const f7Modules = new Set<string>();
  const icons = new Set<string>();
  const classes = new Set<string>();
  const variants: string[] = [];

  // Detect $f7.<mod> or f7.<mod>
  const apiCallRegex = /(?:\$f7|f7)\.([a-zA-Z0-9_]+)/g;
  let m: RegExpExecArray | null;
  while ((m = apiCallRegex.exec(source)) !== null) {
    const mod = m[1].replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    if (knownModuleNames.has(mod)) f7Modules.add(mod);
  }

  // Detect icons: <i class="icon f7-icons">name</i> or f7:name
  const f7IconTag = /<i[^>]*class="[^"]*f7-icons[^"]*"[^>]*>([^<]+)<\/i>/g;
  while ((m = f7IconTag.exec(source)) !== null) {
    const name = m[1].trim();
    if (name && !name.includes('${')) icons.add(name);
  }
  const f7Prefix = /f7:([a-z0-9_]+)/g;
  while ((m = f7Prefix.exec(source)) !== null) {
    icons.add(m[1]);
  }

  // Detect component classes
  const classAttrRegex = /class="([^"]+)"/g;
  while ((m = classAttrRegex.exec(source)) !== null) {
    for (const cls of m[1].split(/\s+/)) {
      if (!cls || cls.includes('$')) continue;
      classes.add(cls);
      const base = cls.split('-')[0];
      if (knownModuleNames.has(cls)) f7Modules.add(cls);
      else if (knownModuleNames.has(base)) f7Modules.add(base);
    }
  }

  // Extract variant titles from .block-title or .navbar .title
  const titleRegex = /<div[^>]*class="[^"]*block-title[^"]*"[^>]*>([^<]+)<\/div>/g;
  while ((m = titleRegex.exec(source)) !== null) {
    const txt = m[1].replace(/\s+/g, ' ').trim();
    if (txt && !txt.includes('${') && !variants.includes(txt)) {
      variants.push(txt);
    }
  }

  return {
    f7_modules: [...f7Modules].sort(),
    icons: [...icons].sort(),
    classes: [...classes].sort().slice(0, 80),
    variants: variants.slice(0, 20),
  };
}

export function parseCoreDemos(
  f7RepoDir: string,
  websiteDir: string,
  resolveComponentSlug: (demoSlug: string) => string,
  knownModuleNames: Set<string>,
  fw: FrameworkId = 'core',
): DemoRecord[] {
  const routesMap = parseRoutesMap(path.join(f7RepoDir, 'kitchen-sink/core/js/routes.js'));
  const demosBySlug = new Map<string, DemoRecord>();

  // 1. Kitchen Sink pages (primary)
  const ksDir = path.join(f7RepoDir, 'kitchen-sink/core/pages');
  const ksFiles = fs
    .readdirSync(ksDir)
    .filter((f) => f.endsWith('.html'))
    .sort();

  for (const filename of ksFiles) {
    const slug = filename.replace(/\.html$/, '');
    const fullPath = path.join(ksDir, filename);
    const source = fs.readFileSync(fullPath, 'utf8');
    const meta = extractDemoMetadata(source, knownModuleNames);

    const navTitleMatch = source.match(/<div[^>]*class="[^"]*\btitle\b[^"]*"[^>]*>([^<]+)<\/div>/);
    const title = navTitleMatch ? navTitleMatch[1].trim() : kebabToTitle(slug);

    demosBySlug.set(slug, {
      fw,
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
      source_path: `kitchen-sink/core/pages/${filename}`,
      source_hash: sha256(source),
    });
  }

  // 2. Additional docs-demos/core/*.f7.html
  const docsDemosDir = path.join(websiteDir, 'src/pug/docs-demos/core');
  if (fs.existsSync(docsDemosDir)) {
    const ddFiles = fs
      .readdirSync(docsDemosDir)
      .filter((f) => f.endsWith('.f7.html') && !f.startsWith('_'))
      .sort();

    for (const filename of ddFiles) {
      const slug = filename.replace(/\.f7\.html$/, '');
      if (demosBySlug.has(slug)) continue;
      const fullPath = path.join(docsDemosDir, filename);
      const raw = fs.readFileSync(fullPath, 'utf8');
      const source = cleanDocsDemoSource(raw);
      const meta = extractDemoMetadata(source, knownModuleNames);

      demosBySlug.set(slug, {
        fw,
        slug,
        title: kebabToTitle(slug),
        component_slug: resolveComponentSlug(slug),
        origin: 'docs-demos',
        filename,
        route_path: null,
        source,
        f7_modules: meta.f7_modules,
        icons: meta.icons,
        classes: meta.classes,
        variants: meta.variants,
        source_path: `src/pug/docs-demos/core/${filename}`,
        source_hash: sha256(raw),
      });
    }
  }

  return [...demosBySlug.values()].sort((a, b) => a.slug.localeCompare(b.slug));
}
