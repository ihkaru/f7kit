import fs from 'node:fs';
import path from 'node:path';
import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import type { GeneratedFileOp } from '../core/types.ts';
import { computeUnifiedDiff, type WriteOptions } from './writer.ts';

export function patchMarkedBlock(
  relPath: string,
  markerKey: string,
  blockContent: string,
  opts: WriteOptions,
): GeneratedFileOp {
  const startMarker = `<!-- ${markerKey}:start -->`;
  const endMarker = `<!-- ${markerKey}:end -->`;
  const wrapped = `${startMarker}\n${blockContent.trimEnd()}\n${endMarker}`;

  const absPath = path.resolve(opts.cwd, relPath);
  const exists = fs.existsSync(absPath);
  const before = exists ? fs.readFileSync(absPath, 'utf8') : '';

  let after: string;
  if (!exists || !before.trim()) {
    after = wrapped + '\n';
  } else if (before.includes(startMarker) && before.includes(endMarker)) {
    const startIdx = before.indexOf(startMarker);
    const endIdx = before.indexOf(endMarker, startIdx) + endMarker.length;
    after = before.slice(0, startIdx) + wrapped + before.slice(endIdx);
  } else {
    after = before.trimEnd() + '\n\n' + wrapped + '\n';
  }

  if (exists && before === after) {
    return { path: relPath, action: 'skip', bytes: Buffer.byteLength(after, 'utf8') };
  }

  const op: GeneratedFileOp = {
    path: relPath,
    action: exists ? 'update' : 'create',
    bytes: Buffer.byteLength(after, 'utf8'),
    ...(opts.diff ? { diff: computeUnifiedDiff(relPath, before, after) } : {}),
  };

  if (!opts.dryRun) {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, after, 'utf8');
  }
  return op;
}

export function patchRoutesJs(
  routesRelPath: string,
  entry: { routePath: string; componentRelPath: string; importName?: string },
  opts: WriteOptions,
): GeneratedFileOp {
  const absPath = path.resolve(opts.cwd, routesRelPath);
  const exists = fs.existsSync(absPath);

  const normalizedRoute = entry.routePath.startsWith('/') ? entry.routePath : `/${entry.routePath}`;
  const isF7Import =
    entry.componentRelPath.endsWith('.f7') ||
    entry.componentRelPath.endsWith('.f7.html') ||
    entry.componentRelPath.endsWith('.svelte');

  let before = exists ? fs.readFileSync(absPath, 'utf8') : '';
  if (!exists) {
    before = `var routes = [\n];\n\nexport default routes;\n`;
  }

  // Idempotent check
  if (before.includes(`'${normalizedRoute}'`) || before.includes(`"${normalizedRoute}"`)) {
    if (!opts.force) {
      return { path: routesRelPath, action: 'skip', bytes: Buffer.byteLength(before, 'utf8') };
    }
  }

  let after = before;
  let routeObjStr: string;

  if (isF7Import && entry.importName) {
    const importStmt = `import ${entry.importName} from '${entry.componentRelPath}';\n`;
    if (!after.includes(entry.componentRelPath)) {
      after = importStmt + after;
    }
    routeObjStr = `  {\n    path: '${normalizedRoute}',\n    component: ${entry.importName},\n  },`;
  } else {
    routeObjStr = `  {\n    path: '${normalizedRoute}',\n    componentUrl: '${entry.componentRelPath}',\n  },`;
  }

  const marker = '// f7kit:routes';
  if (after.includes(marker)) {
    after = after.replace(marker, `${routeObjStr}\n  ${marker}`);
  } else {
    const closeIdx = after.lastIndexOf('];');
    if (closeIdx < 0) {
      throw new F7KitError(
        ExitCode.RUNTIME_ERROR,
        'ROUTES_PARSE_FAILED',
        `Could not find closing '];' in ${routesRelPath}. Add '// f7kit:routes' marker inside the routes array.`,
      );
    }
    const prefix = after.slice(0, closeIdx).trimEnd();
    const needsNewline = !prefix.endsWith('[') && !prefix.endsWith('\n');
    after = `${prefix}${needsNewline ? '\n' : ''}${routeObjStr}\n${after.slice(closeIdx)}`;
  }

  const op: GeneratedFileOp = {
    path: routesRelPath,
    action: exists ? 'update' : 'create',
    bytes: Buffer.byteLength(after, 'utf8'),
    ...(opts.diff ? { diff: computeUnifiedDiff(routesRelPath, before, after) } : {}),
  };

  if (!opts.dryRun) {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, after, 'utf8');
  }
  return op;
}
