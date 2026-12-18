import fs from 'node:fs';
import path from 'node:path';
import type { F7Database } from '../../core/db.ts';
import type { AuditIssue, ProjectConfig } from '../../core/types.ts';

function lineColAt(content: string, index: number): { line: number; column: number } {
  const slice = content.slice(0, index);
  const lines = slice.split('\n');
  return {
    line: lines.length,
    column: lines[lines.length - 1].length + 1,
  };
}

const VALID_NON_COMPONENT_IMPORTS = new Set([
  'f7',
  'f7ready',
  'theme',
  'useStore',
  'app',
  'Framework7Svelte',
]);

export function auditSvelteFile(
  filePath: string,
  content: string,
  ctx: { db: F7Database | null; project: ProjectConfig },
): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const isSvelte = filePath.endsWith('.svelte');
  const isStyle = filePath.endsWith('.css') || filePath.endsWith('.less') || isSvelte;
  const isScript = filePath.endsWith('.js') || filePath.endsWith('.ts') || isSvelte;

  if (isSvelte) {
    const scriptMatch = content.match(/<script[^>]*>([\s\S]*?)<\/script>/);
    const scriptBody = scriptMatch ? scriptMatch[1] : '';
    const scriptOffset = scriptMatch && scriptMatch.index !== undefined ? scriptMatch.index : 0;
    const templateOnly = content
      .replace(/<script[^>]*>[\s\S]*?<\/script>/g, (m) => ' '.repeat(m.length))
      .replace(/<style[^>]*>[\s\S]*?<\/style>/g, (m) => ' '.repeat(m.length));

    let m: RegExpExecArray | null;

    // 1. Svelte 4 slot="..." or <svelte:fragment>
    const slotRegex = /\bslot\s*=\s*["'][^"']+["']|<svelte:fragment\b/g;
    while ((m = slotRegex.exec(templateOnly)) !== null) {
      issues.push({
        rule: 'f7-svelte/no-svelte4-slot',
        severity: 'error',
        file: filePath,
        ...lineColAt(content, m.index),
        message: 'Svelte 4 slot syntax detected; framework7-svelte v9 requires Svelte 5 snippets.',
        fix_hint: 'Use `{#snippet name()}...{/snippet}` instead of `slot="name"`.',
      });
    }

    // 2. Svelte 4 on:* event directives
    const onDirRegex =
      /\bon:(click|change|input|submit|focus|blur|keydown|keyup|page[a-z]*|sheet[a-z]*|popup[a-z]*|popover[a-z]*|actions[a-z]*|tab[a-z]*|ptr[a-z]*|infinite|searchbar[a-z]*|toggle[a-z]*|range[a-z]*|stepper[a-z]*|swipeout[a-z]*)\b/gi;
    while ((m = onDirRegex.exec(templateOnly)) !== null) {
      const camel = 'on' + m[1][0].toUpperCase() + m[1].slice(1);
      issues.push({
        rule: 'f7-svelte/no-svelte4-event',
        severity: 'error',
        file: filePath,
        ...lineColAt(content, m.index),
        message: `Svelte 4 'on:${m[1]}' directive detected.`,
        fix_hint: `Use Svelte 5 camelCase prop '${camel}={...}'.`,
      });
    }

    // 3. Svelte 4 `export let`
    const exportLetRegex = /^\s*export\s+let\s+([a-zA-Z0-9_]+)/gm;
    while ((m = exportLetRegex.exec(scriptBody)) !== null) {
      issues.push({
        rule: 'f7-svelte/no-export-let',
        severity: 'error',
        file: filePath,
        ...lineColAt(content, scriptOffset + m.index),
        message: `Svelte 4 'export let ${m[1]}' detected.`,
        fix_hint: 'Use Svelte 5 `let { ... } = $props();` (and `$bindable()` if two-way bound).',
      });
    }

    // 4. Verify imports from 'framework7-svelte' against indexed wrappers
    if (ctx.db) {
      const wrappers = new Set(ctx.db.listWrappers('svelte').map((w) => w.name));
      if (wrappers.size > 0) {
        const impRegex = /import\s*\{([^}]+)\}\s*from\s*['"]framework7-svelte['"]/g;
        while ((m = impRegex.exec(scriptBody)) !== null) {
          for (const spec of m[1].split(',')) {
            const sym = spec.trim().split(/\s+as\s+/)[0]?.trim();
            if (!sym) continue;
            if (!VALID_NON_COMPONENT_IMPORTS.has(sym) && !wrappers.has(sym)) {
              issues.push({
                rule: 'f7-svelte/unknown-component-import',
                severity: 'error',
                file: filePath,
                ...lineColAt(content, scriptOffset + m.index),
                message: `'${sym}' is not an exported framework7-svelte component or helper.`,
                fix_hint: 'Check valid Svelte wrappers via `f7kit list wrappers --fw svelte`.',
              });
            }
          }
        }
      }
    }

    // 5. Raw HTML controls instead of framework7-svelte components
    const dialogRegex = /<dialog\b[^>]*>/g;
    while ((m = dialogRegex.exec(templateOnly)) !== null) {
      issues.push({
        rule: 'f7-svelte/no-raw-html-control',
        severity: 'error',
        file: filePath,
        ...lineColAt(content, m.index),
        message: 'Raw <dialog> element detected instead of Framework7 Sheet/Popup/Dialog.',
        fix_hint: 'Use `<Sheet>`, `<Popup>`, or `f7.dialog` (see `f7kit recommend "dialog" --fw svelte`).',
      });
    }

    const buttonRegex = /<button\b([^>]*)>/g;
    while ((m = buttonRegex.exec(templateOnly)) !== null) {
      const clsMatch = (m[1] || '').match(/class\s*=\s*["']([^"']*)["']/i);
      const cls = clsMatch ? clsMatch[1] : '';
      if (!/\b(button|link|tab-link|fab)\b/.test(cls)) {
        issues.push({
          rule: 'f7-svelte/no-raw-html-control',
          severity: 'warn',
          file: filePath,
          ...lineColAt(content, m.index),
          message: 'Bare <button> detected instead of <Button> from framework7-svelte.',
          fix_hint: 'Use `<Button fill>...</Button>` (see `f7kit demo buttons --fw svelte`).',
        });
      }
    }

    const tableRegex = /<table\b[^>]*>/g;
    while ((m = tableRegex.exec(templateOnly)) !== null) {
      const before = templateOnly.slice(Math.max(0, m.index - 200), m.index);
      if (!before.includes('data-table')) {
        issues.push({
          rule: 'f7-svelte/no-raw-html-control',
          severity: 'warn',
          file: filePath,
          ...lineColAt(content, m.index),
          message: 'Bare <table> outside .data-table container.',
          fix_hint: 'Wrap inside `<div class="data-table">` (see `f7kit demo data-table --fw svelte`).',
        });
      }
    }

    // 6. Invalid f7 icons
    if (ctx.db) {
      const iconNames: { name: string; index: number }[] = [];
      const f7Prefix = /f7:([a-z0-9_]+)/g;
      while ((m = f7Prefix.exec(templateOnly)) !== null) iconNames.push({ name: m[1], index: m.index });
      const f7Attr = /\bf7=["']([a-z0-9_]+)["']/g;
      while ((m = f7Attr.exec(templateOnly)) !== null) iconNames.push({ name: m[1], index: m.index });
      const f7Tag = /<i[^>]*class="[^"]*f7-icons[^"]*"[^>]*>([a-z0-9_]+)<\/i>/gi;
      while ((m = f7Tag.exec(templateOnly)) !== null) iconNames.push({ name: m[1].trim(), index: m.index });

      if (iconNames.length > 0) {
        const verified = ctx.db.verifyIcons(iconNames.map((i) => i.name));
        for (const inv of verified.invalid) {
          const hit = iconNames.find((i) => i.name === inv.name);
          issues.push({
            rule: 'f7-svelte/invalid-icon',
            severity: 'error',
            file: filePath,
            ...(hit ? lineColAt(content, hit.index) : { line: 1, column: 1 }),
            message: `Icon '${inv.name}' does not exist in official framework7-icons.`,
            fix_hint: inv.suggestions.length
              ? `Try: ${inv.suggestions.join(', ')} (or run \`f7kit icons ${inv.name}\`).`
              : 'Search valid icons via `f7kit icons <query>`.',
          });
        }
      }
    }
  }

  // 7. Unknown --f7-* / --skeleton-* CSS variables
  if (isStyle && ctx.db) {
    const cssVarRegex = /(--(?:f7|skeleton)-[a-z0-9-]+)\s*:/gi;
    let m: RegExpExecArray | null;
    while ((m = cssVarRegex.exec(content)) !== null) {
      if (!ctx.db.hasCssVarName(m[1])) {
        issues.push({
          rule: 'f7-svelte/unknown-css-var',
          severity: 'warn',
          file: filePath,
          ...lineColAt(content, m.index),
          message: `CSS variable '${m[1]}' was not found in indexed Framework7 theme variables.`,
          fix_hint: 'Verify variable name via `f7kit vars <component> --fw svelte`.',
        });
      }
    }
  }

  // 8. Missing .destroy() & lite missing module
  if (isScript) {
    const createRegex =
      /\bf7\.(sheet|popup|popover|actions|loginScreen|photoBrowser|calendar|picker|colorPicker|autocomplete|searchbar|tooltip|toast|notification)\.create\(/g;
    let m: RegExpExecArray | null;
    while ((m = createRegex.exec(content)) !== null) {
      if (!content.includes('.destroy()') && !content.includes('destroyOnClose: true')) {
        issues.push({
          rule: 'f7-svelte/missing-destroy',
          severity: 'warn',
          file: filePath,
          ...lineColAt(content, m.index),
          message: `Created Framework7 '${m[1]}' instance without .destroy() or destroyOnClose: true.`,
          fix_hint: 'Call instance?.destroy() inside `onDestroy(() => ...)` to prevent memory leaks.',
        });
      }
    }

    if (ctx.project.bundle_mode === 'lite' && ctx.project.paths.appFile) {
      const appPath = path.resolve(ctx.project.paths.appFile);
      const appSrc = fs.existsSync(appPath) ? fs.readFileSync(appPath, 'utf8') : '';
      const modRegex = /\bf7\.(sheet|popup|popover|actions|dialog|toast|calendar|picker|autocomplete|photoBrowser)\.create\(/g;
      while ((m = modRegex.exec(content)) !== null) {
        const kebab = m[1].replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
        if (appSrc && !appSrc.includes(`framework7/components/${kebab}`)) {
          issues.push({
            rule: 'f7-svelte/lite-missing-module',
            severity: 'error',
            file: filePath,
            ...lineColAt(content, m.index),
            message: `Project uses framework7/lite, but '${kebab}' is not imported/registered in ${ctx.project.paths.appFile}.`,
            fix_hint: `Import from 'framework7/components/${kebab}' and pass it to Framework7.use([...]).`,
          });
        }
      }
    }
  }

  return issues;
}
