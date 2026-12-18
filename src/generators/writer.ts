import fs from 'node:fs';
import path from 'node:path';
import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import type { GeneratedFileOp } from '../core/types.ts';

export interface WriteOptions {
  cwd: string;
  dryRun?: boolean;
  diff?: boolean;
  force?: boolean;
}

export function computeUnifiedDiff(relPath: string, before: string, after: string): string {
  if (before === after) return '';
  const a = before ? before.split('\n') : [];
  const b = after ? after.split('\n') : [];
  const lines = [`--- a/${relPath}`, `+++ b/${relPath}`, `@@ -1,${a.length} +1,${b.length} @@`];
  for (const l of a) lines.push(`-${l}`);
  for (const l of b) lines.push(`+${l}`);
  return lines.join('\n') + '\n';
}

export function writeGeneratedFile(relPath: string, content: string, opts: WriteOptions): GeneratedFileOp {
  const absPath = path.resolve(opts.cwd, relPath);
  const exists = fs.existsSync(absPath);
  const before = exists ? fs.readFileSync(absPath, 'utf8') : '';

  if (exists && before === content) {
    return {
      path: relPath,
      action: 'skip',
      bytes: Buffer.byteLength(content, 'utf8'),
    };
  }

  if (exists && !opts.force) {
    throw new F7KitError(
      ExitCode.CONFLICT,
      'FILE_EXISTS',
      `Target file '${relPath}' already exists. Pass --force to overwrite.`,
      { path: relPath },
    );
  }

  const op: GeneratedFileOp = {
    path: relPath,
    action: exists ? 'update' : 'create',
    bytes: Buffer.byteLength(content, 'utf8'),
    ...(opts.diff ? { diff: computeUnifiedDiff(relPath, before, content) } : {}),
  };

  if (!opts.dryRun) {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, 'utf8');
  }

  return op;
}
