import fs from 'node:fs';
import path from 'node:path';
import type { FrameworkAdapter } from '../adapters/types.ts';
import type { F7Database } from '../core/db.ts';
import type { AuditIssue, ProjectConfig } from '../core/types.ts';

const AUDIT_EXTS = ['.html', '.f7', '.f7.html', '.svelte', '.js', '.ts', '.css', '.less'];

function collectFiles(targetPath: string, out: string[]): void {
  if (!fs.existsSync(targetPath)) return;
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    if (AUDIT_EXTS.some((e) => targetPath.endsWith(e))) out.push(targetPath);
    return;
  }
  if (!stat.isDirectory()) return;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') continue;
    collectFiles(path.join(targetPath, entry.name), out);
  }
}

async function getStagedFiles(cwd: string): Promise<string[]> {
  const proc = Bun.spawn(['git', 'diff', '--cached', '--name-only', '--diff-filter=ACMR'], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  if (code !== 0) return [];
  return stdout
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && AUDIT_EXTS.some((e) => l.endsWith(e)))
    .map((rel) => path.resolve(cwd, rel))
    .filter((abs) => fs.existsSync(abs));
}

export async function runAudit(opts: {
  cwd: string;
  paths: string[];
  staged: boolean;
  adapter: FrameworkAdapter;
  project: ProjectConfig;
  db: F7Database | null;
}): Promise<{ files_checked: number; issues: AuditIssue[]; errors: number; warnings: number }> {
  let files: string[] = [];

  if (opts.staged) {
    files = await getStagedFiles(opts.cwd);
  } else if (opts.paths.length > 0) {
    for (const p of opts.paths) {
      collectFiles(path.resolve(opts.cwd, p), files);
    }
  } else {
    const defaultDir = path.resolve(opts.cwd, opts.project.paths.srcDir || 'src');
    collectFiles(fs.existsSync(defaultDir) ? defaultDir : opts.cwd, files);
  }

  const projectResolved: ProjectConfig = {
    ...opts.project,
    paths: {
      ...opts.project.paths,
      appFile: opts.project.paths.appFile ? path.resolve(opts.cwd, opts.project.paths.appFile) : null,
    },
  };

  const issues: AuditIssue[] = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(opts.cwd, file) || file;
    const found = opts.adapter.auditFile(rel, content, { db: opts.db, project: projectResolved });
    issues.push(...found);
  }

  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warn').length;
  return { files_checked: files.length, issues, errors, warnings };
}
