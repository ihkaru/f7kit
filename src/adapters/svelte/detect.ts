import fs from 'node:fs';
import path from 'node:path';
import type { ProjectConfig } from '../../core/types.ts';

function firstExisting(cwd: string, candidates: string[]): string | null {
  for (const rel of candidates) {
    if (fs.existsSync(path.join(cwd, rel))) return rel;
  }
  return null;
}

export function detectSvelteProject(cwd: string): ProjectConfig {
  const root = path.resolve(cwd);
  let f7Version: string | null = null;
  let bundler: ProjectConfig['bundler'] = 'none';

  const pkgPath = path.join(root, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      const rawVer = deps['framework7-svelte'] || deps.framework7;
      if (typeof rawVer === 'string') {
        f7Version = rawVer.replace(/^[\^~>=<]+/, '');
      }
      if (deps.vite) bundler = 'vite';
      else if (deps.webpack) bundler = 'webpack';
    } catch {
      // ignore invalid package.json
    }
  }

  const srcDir = firstExisting(root, ['src', 'app']) || 'src';
  const pagesDir = firstExisting(root, [`${srcDir}/pages`, 'pages']) || `${srcDir}/pages`;
  const componentsDir = firstExisting(root, [`${srcDir}/components`, 'components']) || `${srcDir}/components`;
  const routesFile = firstExisting(root, [
    `${srcDir}/js/routes.js`,
    `${srcDir}/js/routes.ts`,
    `${srcDir}/routes.js`,
    `${srcDir}/routes.ts`,
  ]);
  const storeFile = firstExisting(root, [
    `${srcDir}/js/store.js`,
    `${srcDir}/js/store.ts`,
    `${srcDir}/store.js`,
    `${srcDir}/store.ts`,
  ]);
  const appFile = firstExisting(root, [
    `${srcDir}/js/app.js`,
    `${srcDir}/js/app.ts`,
    `${srcDir}/app.js`,
    `${srcDir}/main.js`,
  ]);

  let bundleMode: ProjectConfig['bundle_mode'] = 'unknown';
  if (appFile) {
    const appContent = fs.readFileSync(path.join(root, appFile), 'utf8');
    if (appContent.includes('framework7/lite')) bundleMode = 'lite';
    else if (appContent.includes('framework7/bundle') || appContent.includes("'framework7'") || appContent.includes('"framework7"')) {
      bundleMode = 'bundle';
    }
  }

  return {
    fw: 'svelte',
    f7_version: f7Version,
    bundle_mode: bundleMode,
    bundler,
    style: 'svelte',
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
