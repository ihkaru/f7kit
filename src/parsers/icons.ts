import fs from 'node:fs';
import path from 'node:path';
import type { IconRecord } from '../core/types.ts';

export function parseIconsCatalog(iconsRepoDir: string): IconRecord[] {
  const byName = new Map<string, IconRecord>();

  const sets: { set: 'f7' | 'sf'; dir: string }[] = [
    { set: 'f7', dir: path.join(iconsRepoDir, 'src/f7') },
    { set: 'sf', dir: path.join(iconsRepoDir, 'src/sf') },
  ];

  for (const { set, dir } of sets) {
    if (!fs.existsSync(dir)) continue;
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.svg'))
      .sort();

    for (const file of files) {
      const name = file.replace(/\.svg$/, '');
      if (byName.has(name)) continue;
      byName.set(name, {
        name,
        icon_set: set,
        tokens: name.replace(/[_-]+/g, ' '),
        source_path: `src/${set}/${file}`,
      });
    }
  }

  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}
