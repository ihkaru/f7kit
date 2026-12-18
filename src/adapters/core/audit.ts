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

export function auditCoreFile(
  filePath: string,
  content: string,
  ctx: { db: F7Database | null; project: ProjectConfig },
): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const isMarkup = filePath.endsWith('.html') || filePath.endsWith('.f7') || filePath.endsWith('.f7.html');
  const isStyle = filePath.endsWith('.css') || filePath.endsWith('.less') || isMarkup;
  const isScript = filePath.endsWith('.js') || filePath.endsWith('.ts') || isMarkup;

  if (isMarkup) {
    // 1. Raw <dialog>
    let m: RegExpExecArray | null;
    const dialogRegex = /<dialog\b[^>]*>/gi;
    while ((m = dialogRegex.exec(content)) !== null) {
      const pos = lineColAt(content, m.index);
      issues.push({
        rule: 'f7/no-raw-html-control',
        severity: 'error',
        file: filePath,
        ...pos,
        message: 'Raw <dialog> element detected instead of Framework7 Dialog / Popup / Sheet Modal.',
        fix_hint: 'Run `f7kit recommend "dialog modal"` or `f7kit make:sheet` / `f7kit make:dialog`.',
      });
    }

    // 2. Raw <button> without Framework7 classes
    const buttonRegex = /<button\b([^>]*)>/gi;
    while ((m = buttonRegex.exec(content)) !== null) {
      const attrs = m[1] || '';
      const clsMatch = attrs.match(/class\s*=\s*["']([^"']*)["']/i);
      const cls = clsMatch ? clsMatch[1] : '';
      if (!/\b(button|link|tab-link|fab|col|accordion-item-toggle)\b/.test(cls)) {
        const pos = lineColAt(content, m.index);
        issues.push({
          rule: 'f7/no-raw-html-control',
          severity: 'warn',
          file: filePath,
          ...pos,
          message: 'Bare <button> without Framework7 .button/.link class.',
          fix_hint: 'Use class="button button-fill" (see `f7kit demo buttons`).',
        });
      }
    }

    // 3. Raw <table> outside .data-table
    const tableRegex = /<table\b([^>]*)>/gi;
    while ((m = tableRegex.exec(content)) !== null) {
      const before = content.slice(Math.max(0, m.index - 200), m.index);
      if (!before.includes('data-table')) {
        const pos = lineColAt(content, m.index);
        issues.push({
          rule: 'f7/no-raw-html-control',
          severity: 'warn',
          file: filePath,
          ...pos,
          message: '<table> is not wrapped in a Framework7 .data-table container.',
          fix_hint: 'Wrap in <div class="data-table"> (see `f7kit demo data-table`).',
        });
      }
    }

    // 4. Broken DOM structure: .page without .page-content
    if (/class="[^"]*\bpage\b[^"]*"/.test(content) && !/\bpage-content\b/.test(content)) {
      issues.push({
        rule: 'f7/broken-dom-structure',
        severity: 'error',
        file: filePath,
        line: 1,
        column: 1,
        message: 'Page component has .page without .page-content.',
        fix_hint: 'Ensure <div class="page"> contains <div class="page-content"> (or .tabs with .page-content.tab).',
      });
    }

    // 5. .navbar without .navbar-inner
    if (/class="[^"]*\bnavbar\b[^"]*"/.test(content) && !/\bnavbar-inner\b/.test(content)) {
      issues.push({
        rule: 'f7/broken-dom-structure',
        severity: 'error',
        file: filePath,
        line: 1,
        column: 1,
        message: 'Navbar component has .navbar without .navbar-inner.',
        fix_hint: 'Wrap navbar contents inside <div class="navbar-inner">.',
      });
    }

    // 5b. .list with direct <li> without <ul>
    const listDirectLi = content.match(/<(?:div|form)[^>]*class="[^"]*\blist\b[^"]*"[^>]*>\s*<li\b/i);
    if (listDirectLi && listDirectLi.index !== undefined) {
      const pos = lineColAt(content, listDirectLi.index);
      issues.push({
        rule: 'f7/broken-dom-structure',
        severity: 'error',
        file: filePath,
        ...pos,
        message: '.list container has direct <li> without wrapping <ul>.',
        fix_hint: 'Wrap list items inside <ul>...</ul> inside .list.',
      });
    }

    // 6. Invalid f7-icons against SQLite icons catalog
    if (ctx.db) {
      const iconNames: { name: string; index: number }[] = [];
      const f7IconTag = /<i[^>]*class="[^"]*f7-icons[^"]*"[^>]*>([a-z0-9_]+)<\/i>/gi;
      while ((m = f7IconTag.exec(content)) !== null) {
        iconNames.push({ name: m[1].trim(), index: m.index });
      }
      const f7Prefix = /f7:([a-z0-9_]+)/g;
      while ((m = f7Prefix.exec(content)) !== null) {
        iconNames.push({ name: m[1].trim(), index: m.index });
      }
      if (iconNames.length > 0) {
        const verified = ctx.db.verifyIcons(iconNames.map((i) => i.name));
        for (const inv of verified.invalid) {
          const hit = iconNames.find((i) => i.name === inv.name);
          const pos = hit ? lineColAt(content, hit.index) : { line: 1, column: 1 };
          issues.push({
            rule: 'f7/invalid-icon',
            severity: 'error',
            file: filePath,
            ...pos,
            message: `Icon '${inv.name}' does not exist in official framework7-icons.`,
            fix_hint: inv.suggestions.length
              ? `Try one of: ${inv.suggestions.join(', ')} (or run \`f7kit icons ${inv.name}\`).`
              : `Search valid icons via \`f7kit icons <query>\`.`,
          });
        }
      }
    }
  }

  // 6b. Deprecated Framework7 v7/v8 layout classes
  if (isMarkup) {
    const classRegex = /class\s*=\s*["']([^"']+)["']/gi;
    let cm: RegExpExecArray | null;
    while ((cm = classRegex.exec(content)) !== null) {
      const tokens = cm[1].split(/\s+/).filter(Boolean);
      const pos = lineColAt(content, cm.index);
      for (const tok of tokens) {
        if (/^col-(?:\d+|auto)$/.test(tok)) {
          issues.push({
            rule: 'f7/deprecated-v8-class',
            severity: 'warn',
            file: filePath,
            ...pos,
            message: `Deprecated v7/v8 grid class '${tok}'.`,
            fix_hint: "Use v9 CSS Grid (.grid .grid-cols-* .grid-gap). See 'f7kit demo grid'.",
          });
        } else if (/^(?:xsmall|small|medium|large|xlarge)-\d+$/.test(tok)) {
          issues.push({
            rule: 'f7/deprecated-v8-class',
            severity: 'warn',
            file: filePath,
            ...pos,
            message: `Deprecated v7/v8 responsive column class '${tok}'.`,
            fix_hint: "Use v9 '.medium-grid-cols-*' on '.grid'. See 'f7kit demo grid'.",
          });
        } else if (tok === 'no-gap') {
          issues.push({
            rule: 'f7/deprecated-v8-class',
            severity: 'warn',
            file: filePath,
            ...pos,
            message: "Deprecated v7/v8 class 'no-gap'.",
            fix_hint: "Omit 'grid-gap' on '.grid' in Framework7 v9.",
          });
        } else if (tok === 'dividers-ios') {
          issues.push({
            rule: 'f7/deprecated-v8-class',
            severity: 'warn',
            file: filePath,
            ...pos,
            message: "Use 'list-dividers-ios' instead of 'dividers-ios' in Framework7 v9.",
            fix_hint: "Replace 'dividers-ios' with 'list-dividers-ios'.",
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
      const varName = m[1];
      if (!ctx.db.hasCssVarName(varName)) {
        const pos = lineColAt(content, m.index);
        issues.push({
          rule: 'f7/unknown-css-var',
          severity: 'warn',
          file: filePath,
          ...pos,
          message: `CSS variable '${varName}' was not found in indexed Framework7 theme variables.`,
          fix_hint: 'Verify variable name via `f7kit vars <component>`.',
        });
      }
    }
  }

  // 8. Missing .destroy() on modal/widget instances
  if (isScript) {
    const createRegex =
      /(?:\$f7|f7)\.(sheet|popup|popover|actions|loginScreen|photoBrowser|calendar|picker|colorPicker|autocomplete|searchbar|tooltip|toast|notification)\.create\(/g;
    let m: RegExpExecArray | null;
    while ((m = createRegex.exec(content)) !== null) {
      const hasDestroy =
        content.includes('.destroy()') ||
        content.includes('destroyOnClose: true') ||
        content.includes('destroyOnClose:true');
      if (!hasDestroy) {
        const pos = lineColAt(content, m.index);
        issues.push({
          rule: 'f7/missing-destroy',
          severity: 'warn',
          file: filePath,
          ...pos,
          message: `Created Framework7 '${m[1]}' instance without .destroy() or destroyOnClose: true.`,
          fix_hint: "Call instance.destroy() inside $on('pageBeforeRemove', ...) to prevent memory leaks.",
        });
      }
    }

    // 9. Lite mode missing module check
    if (ctx.project.bundle_mode === 'lite' && ctx.project.paths.appFile) {
      const appPath = path.resolve(ctx.project.paths.appFile);
      const appSrc = fs.existsSync(appPath) ? fs.readFileSync(appPath, 'utf8') : '';
      const modRegex = /(?:\$f7|f7)\.(sheet|popup|popover|actions|dialog|toast|calendar|picker|autocomplete|photoBrowser)\.create\(/g;
      while ((m = modRegex.exec(content)) !== null) {
        const kebab = m[1].replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
        if (appSrc && !appSrc.includes(`framework7/components/${kebab}`)) {
          const pos = lineColAt(content, m.index);
          issues.push({
            rule: 'f7/lite-missing-module',
            severity: 'error',
            file: filePath,
            ...pos,
            message: `Project uses framework7/lite, but '${kebab}' is not imported/registered in ${ctx.project.paths.appFile}.`,
            fix_hint: `Import from 'framework7/components/${kebab}' and pass it to Framework7.use([...]).`,
          });
        }
      }
    }
  }

  return issues;
}
