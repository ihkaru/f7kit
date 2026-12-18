import fs from 'node:fs';
import path from 'node:path';
import type { ProjectConfig } from './types.ts';

export const CONFIG_FILENAME = '.f7kit.json';

export function findConfigPath(startDir: string): string | null {
  let dir = path.resolve(startDir);
  for (let i = 0; i < 12; i++) {
    const candidate = path.join(dir, CONFIG_FILENAME);
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export function loadProjectConfig(cwd: string): { path: string; config: ProjectConfig } | null {
  const cfgPath = findConfigPath(cwd);
  if (!cfgPath) return null;
  const raw = fs.readFileSync(cfgPath, 'utf8');
  return { path: cfgPath, config: JSON.parse(raw) as ProjectConfig };
}

export function writeProjectConfig(cwd: string, config: ProjectConfig): string {
  const cfgPath = path.join(path.resolve(cwd), CONFIG_FILENAME);
  fs.writeFileSync(cfgPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
  return cfgPath;
}
