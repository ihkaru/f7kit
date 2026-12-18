import { F7Database, openRegistryDb } from '../core/db.ts';
import { getRegistryDir } from '../core/paths.ts';
import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import type { GlobalFlags } from '../core/types.ts';

export function requireRegistry(flags: GlobalFlags): { registryDir: string; db: F7Database; f7Version: string | null } {
  const registryDir = getRegistryDir(flags.ver);
  if (!registryDir) {
    throw new F7KitError(
      ExitCode.NOT_FOUND,
      'REGISTRY_NOT_SYNCED',
      'No synced Framework7 registry found in local cache.',
      { requestedVer: flags.ver ?? 'current' },
      [
        'Run: f7kit sync --from-source --fw core',
        'Or:  f7kit sync --from-release --fw core',
      ],
    );
  }
  const db = openRegistryDb(registryDir);
  const manifest = db.getManifest();
  return { registryDir, db, f7Version: manifest?.f7_version ?? null };
}
