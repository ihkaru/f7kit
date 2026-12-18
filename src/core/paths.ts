import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let cachedRepoRoot: string | null = null;

export function getRepoRoot(): string {
  if (cachedRepoRoot) return cachedRepoRoot;
  let dir = import.meta.dir;
  for (let i = 0; i < 8; i++) {
    const pkgPath = path.join(dir, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        if (pkg?.name === 'f7kit') {
          cachedRepoRoot = dir;
          return dir;
        }
      } catch {
        // ignore invalid package.json while walking up
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  cachedRepoRoot = path.resolve(import.meta.dir, '../..');
  return cachedRepoRoot;
}

export function getPackageVersion(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(getRepoRoot(), 'package.json'), 'utf8'));
    return String(pkg.version || '0.1.0');
  } catch {
    return '0.1.0';
  }
}

export function getCacheDir(): string {
  const override = process.env.F7KIT_CACHE_DIR?.trim();
  if (override) return path.resolve(override);
  const xdg = process.env.XDG_CACHE_HOME?.trim();
  const base = xdg || path.join(os.homedir(), '.cache');
  return path.join(base, 'f7kit');
}

export function getUpstreamDir(): string {
  return path.join(getCacheDir(), 'upstream');
}

export function getRegistriesDir(): string {
  return path.join(getCacheDir(), 'registries');
}

export function resolveCurrentVersion(requestedVer?: string): string | null {
  const registriesDir = getRegistriesDir();
  if (!fs.existsSync(registriesDir)) return null;

  if (requestedVer && requestedVer !== 'latest' && requestedVer !== 'current') {
    const direct = path.join(registriesDir, requestedVer);
    if (fs.existsSync(path.join(direct, 'index.db'))) return requestedVer;
    const withV = requestedVer.startsWith('v') ? requestedVer : `v${requestedVer}`;
    if (fs.existsSync(path.join(registriesDir, withV, 'index.db'))) return withV;
    return null;
  }

  const pointerPath = path.join(registriesDir, 'current.txt');
  if (fs.existsSync(pointerPath)) {
    const ver = fs.readFileSync(pointerPath, 'utf8').trim();
    if (ver && fs.existsSync(path.join(registriesDir, ver, 'index.db'))) return ver;
  }

  const currentLink = path.join(registriesDir, 'current');
  if (fs.existsSync(currentLink)) {
    try {
      const resolved = fs.realpathSync(currentLink);
      const base = path.basename(resolved);
      if (fs.existsSync(path.join(resolved, 'index.db'))) return base;
    } catch {
      // ignore broken symlink
    }
  }

  const entries = fs
    .readdirSync(registriesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)
    .filter((name) => fs.existsSync(path.join(registriesDir, name, 'index.db')))
    .sort()
    .reverse();

  return entries[0] ?? null;
}

export function getRegistryDir(requestedVer?: string): string | null {
  const ver = resolveCurrentVersion(requestedVer);
  if (!ver) return null;
  return path.join(getRegistriesDir(), ver);
}
