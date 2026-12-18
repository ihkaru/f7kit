import fs from 'node:fs';
import path from 'node:path';
import type { ProjectConfig } from '../../core/types.ts';

function firstExisting(cwd: string, candidates: string[]): string | null {
  for (const rel of candidates) {
    if (fs.existsSync(path.join(cwd, rel))) return rel;
  }
  return null;
}

function scanFilesShallow(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  const stack = [dir];
  let visited = 0;
  while (stack.length > 0 && visited < 200) {
    const cur = stack.pop()!;
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (exts.some((e) => entry.name.endsWith(e))) {
        results.push(full);
        visited++;
      }
    }
  }
  return results;
}

export function detectCoreProject(cwd: string): ProjectConfig {
  const root = path.resolve(cwd);
  let f7Version: string | null = null;
  let bundler: ProjectConfig['bundler'] = 'none';

  const pkgPath = path.join(root, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (typeof deps.framework7 === 'string') {
        f7Version = deps.framework7.replace(/^[\^~>=<]+/, '');
      }
      if (deps.vite) bundler = 'vite';
      else if (deps.webpack) bundler = 'webpack';
    } catch {
      // ignore invalid package.json
    }
  }

  const srcDir = firstExisting(root, ['src', 'www', 'app']) || 'src';
  const pagesDir =
    firstExisting(root, [`${srcDir}/pages`, 'pages', 'src/pages']) || `${srcDir}/pages`;
  const componentsDir =
    firstExisting(root, [`${srcDir}/components`, 'components', 'src/components']) || `${srcDir}/components`;
  const routesFile = firstExisting(root, [
    `${srcDir}/js/routes.js`,
    `${srcDir}/js/routes.ts`,
    `${srcDir}/routes.js`,
    'js/routes.js',
    'routes.js',
  ]);
  const storeFile = firstExisting(root, [
    `${srcDir}/js/store.js`,
    `${srcDir}/js/store.ts`,
    `${srcDir}/store.js`,
    'js/store.js',
  ]);
  const appFile = firstExisting(root, [
    `${srcDir}/js/app.js`,
    `${srcDir}/js/app.ts`,
    `${srcDir}/app.js`,
    `${srcDir}/main.js`,
    'js/app.js',
  ]);

  let bundleMode: ProjectConfig['bundle_mode'] = 'unknown';
  if (appFile) {
    const appContent = fs.readFileSync(path.join(root, appFile), 'utf8');
    if (appContent.includes('framework7/lite')) bundleMode = 'lite';
    else if (appContent.includes('framework7/bundle') || appContent.includes("'framework7'") || appContent.includes('"framework7"')) {
      bundleMode = 'bundle';
    }
  }

  // Detect style (.f7 vs .f7.html vs plain)
  let style: ProjectConfig['style'] = 'f7';
  const pagesFull = path.join(root, pagesDir);
  const files = scanFilesShallow(pagesFull, ['.f7', '.f7.html', '.html']);
  if (files.some((f) => f.endsWith('.f7.html'))) style = 'f7.html';
  else if (files.some((f) => f.endsWith('.f7'))) style = 'f7';
  else if (files.some((f) => f.endsWith('.html'))) style = 'plain';

  return {
    fw: 'core',
    f7_version: f7Version,
    bundle_mode: bundleMode,
    bundler,
    style,
    paths: {
      srcDir,
      pagesDir,
      componentsDir,
      routesFile,
      storeFile,
      appFile,
    },
  };
}
