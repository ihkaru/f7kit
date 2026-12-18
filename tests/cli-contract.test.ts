import { describe, expect, test } from 'bun:test';
import path from 'node:path';
import { COMMAND_SPECS, buildCliSchemaJson } from '../src/cli/registry.ts';
import { projectFields, truncateByTokens } from '../src/cli/envelope.ts';

const REPO_ROOT = path.resolve(import.meta.dir, '..');

async function runBin(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const proc = Bun.spawn(['bun', 'run', path.join(REPO_ROOT, 'bin/f7kit.ts'), ...args], {
    cwd: REPO_ROOT,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, stdout, stderr };
}

describe('CLI contract & schema introspection', () => {
  test('never exposes an mcp command (strictly CLI-only)', () => {
    const names = COMMAND_SPECS.map((c) => c.name);
    expect(names).not.toContain('mcp');
  });

  test('schema --json returns valid JSON Schema with all commands', async () => {
    const res = await runBin(['schema', '--json']);
    expect(res.code).toBe(0);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.ok).toBe(true);
    expect(parsed.data.title).toBe('f7kit-cli-introspection');
    expect(Array.isArray(parsed.data.commands)).toBe(true);
    expect(parsed.data.commands.length).toBe(COMMAND_SPECS.length);
  });

  test('schema make:form --json returns command-specific schema', () => {
    const s = buildCliSchemaJson('make:form') as Record<string, unknown>;
    expect(s.name).toBe('make:form');
    expect(Array.isArray(s.flags)).toBe(true);
  });

  test('unknown flag returns JSON error envelope on stdout with exit code 2', async () => {
    const res = await runBin(['search', 'sheet', '--definitely-invalid-flag', '--json']);
    expect(res.code).toBe(2);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('UNKNOWN_FLAG');
    expect(parsed.error.exit_code).toBe(2);
  });

  test('unknown command returns JSON error with suggestions and exit code 2', async () => {
    const res = await runBin(['serch', '--json']);
    expect(res.code).toBe(2);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('UNKNOWN_COMMAND');
    expect(parsed.error.suggestions.some((s: string) => s.includes('search'))).toBe(true);
  });

  test('projectFields & truncateByTokens work deterministically', () => {
    const projected = projectFields({ a: 1, nested: { b: 2, c: 3 } }, ['a', 'nested.b']) as Record<string, unknown>;
    expect(projected).toEqual({ a: 1, nested: { b: 2 } });

    const trunc = truncateByTokens({ results: Array.from({ length: 50 }, (_, i) => ({ id: i, text: 'x'.repeat(50) })) }, 100);
    expect(trunc.truncated).toBe(true);
    expect((trunc.data as { results: unknown[] }).results.length).toBeLessThan(50);
  });

  test('make:form --fields routes to commandFlags instead of global --fields projection', async () => {
    const res = await runBin(['make:form', 'checkout', '--fields', 'email:email:required,active:toggle', '--dry-run', '--diff', '--json']);
    expect(res.code).toBe(0);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.ok).toBe(true);
    expect(Array.isArray(parsed.data.ops)).toBe(true);
    expect(parsed.data.ops[0].diff).toContain('name="email"');
    expect(parsed.data.ops[0].diff).toContain('toggle-init');
  });
});
