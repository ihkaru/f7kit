import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ComponentKind, ModuleRecord } from '../core/types.ts';

export interface ScannedComponentDir {
  dirName: string;
  hasJs: boolean;
  hasDts: boolean;
  kind: ComponentKind;
  importName: string | null;
  sourcePath: string;
  sourceHash: string;
}

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function toPascalCase(kebab: string): string {
  return kebab
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');
}

export function scanCoreInventory(coreDir: string): {
  componentDirs: ScannedComponentDir[];
  modules: ModuleRecord[];
} {
  const f7JsPath = path.join(coreDir, 'framework7.js');
  const f7Js = fs.existsSync(f7JsPath) ? fs.readFileSync(f7JsPath, 'utf8') : '';

  const coreBuiltinSet = new Set<string>(['app']);
  const importRegex = /import\s+(\w+)\s+from\s+['"]\.\/components\/([^/]+)\//g;
  const importNameByDir = new Map<string, string>();
  let m: RegExpExecArray | null;
  while ((m = importRegex.exec(f7Js)) !== null) {
    importNameByDir.set(m[2], m[1]);
    if (m[2] !== 'modal') coreBuiltinSet.add(m[2]);
  }

  const componentsRoot = path.join(coreDir, 'components');
  const dirs = fs
    .readdirSync(componentsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort();

  const componentDirs: ScannedComponentDir[] = dirs.map((dirName) => {
    const compPath = path.join(componentsRoot, dirName);
    const jsFile = path.join(compPath, `${dirName}.js`);
    const appClassFile = path.join(compPath, 'app-class.js');
    const jsRaw = fs.existsSync(jsFile) ? fs.readFileSync(jsFile, 'utf8') : '';
    const isStubJs =
      jsRaw.length > 0 &&
      jsRaw.split('\n').length <= 15 &&
      !/\b(create|params|instance|on:|proto|methods|clicks|static)\b/.test(jsRaw);
    const hasJs = (fs.existsSync(jsFile) && !isStubJs) || fs.existsSync(appClassFile);
    const dtsFile = path.join(compPath, `${dirName}.d.ts`);
    const dtsClassFile = path.join(compPath, `${dirName}-class.d.ts`);
    const hasDts = fs.existsSync(dtsFile) || fs.existsSync(dtsClassFile);

    let kind: ComponentKind = 'css-only';
    if (dirName === 'modal') {
      kind = 'internal-base';
    } else if (coreBuiltinSet.has(dirName)) {
      kind = 'core-builtin';
    } else if (hasJs) {
      kind = 'optional-js';
    }

    const importName = hasJs ? importNameByDir.get(dirName) || toPascalCase(dirName) : null;
    const hashSource = jsRaw || (fs.existsSync(dtsFile) ? fs.readFileSync(dtsFile, 'utf8') : dirName);

    return {
      dirName,
      hasJs,
      hasDts,
      kind,
      importName,
      sourcePath: `src/core/components/${dirName}`,
      sourceHash: sha256(hashSource),
    };
  });

  // Scan src/core/modules/*
  const modulesRoot = path.join(coreDir, 'modules');
  const modEntries = fs
    .readdirSync(modulesRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort();

  const modules: ModuleRecord[] = modEntries.map((name) => {
    const modDir = path.join(modulesRoot, name);
    const jsFile = path.join(modDir, `${name}.js`);
    const dtsFile = path.join(modDir, `${name}.d.ts`);
    const hasDts = fs.existsSync(dtsFile);
    const content = fs.existsSync(jsFile) ? fs.readFileSync(jsFile, 'utf8') : '';
    const exports: string[] = [];
    const expRegex = /export\s+(?:default\s+|const\s+|function\s+|class\s+|async\s+function\s+)(\w+)/g;
    let em: RegExpExecArray | null;
    while ((em = expRegex.exec(content)) !== null) {
      if (!exports.includes(em[1])) exports.push(em[1]);
    }
    return {
      name,
      summary: `Framework7 core module '${name}'`,
      has_dts: hasDts,
      exports,
      source_path: `src/core/modules/${name}`,
      source_hash: sha256(content || name),
    };
  });

  return { componentDirs, modules };
}
