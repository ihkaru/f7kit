import fs from 'node:fs';
import path from 'node:path';
import type { CssVarRecord } from '../core/types.ts';

function parseCssToVariables(css: string, componentSlug: string): CssVarRecord[] {
  const vars: CssVarRecord[] = [];
  const seen = new Set<string>();
  const ruleRegex = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;

  while ((match = ruleRegex.exec(css)) !== null) {
    const selector = match[1].trim();
    const body = match[2].trim();
    if (!body) continue;

    let theme: CssVarRecord['theme'] = 'root';
    if (selector.includes('.dark')) {
      theme = 'dark';
    } else if (selector.includes('.ios')) {
      theme = 'ios';
    } else if (selector.includes('.md')) {
      theme = 'md';
    }

    const varRegex = /(--[\w-]+)\s*:\s*([^;]+);/g;
    let varMatch: RegExpExecArray | null;
    while ((varMatch = varRegex.exec(body)) !== null) {
      const name = varMatch[1].trim();
      const value = varMatch[2].trim();
      const key = `${theme}:${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      vars.push({ component_slug: componentSlug, theme, name, value });
    }
  }

  return vars;
}

export async function parseAllCssVars(
  coreDir: string,
  websiteDir: string,
  dirNames: string[],
  dirToSlug: (dir: string) => string,
): Promise<{
  cssVars: CssVarRecord[];
  nonEmptyFiles: string[];
  parsedFiles: string[];
  missingFiles: string[];
  componentsWithCssVars: string[];
}> {
  const less = (await import('less')).default;
  const lessMixinsPath = path.join(websiteDir, 'build/utils/less-mixins.js');
  let lessMixins = '';
  if (fs.existsSync(lessMixinsPath)) {
    try {
      const mod = await import(lessMixinsPath);
      lessMixins = typeof mod.default === 'string' ? mod.default : String(mod || '');
    } catch {
      lessMixins = '';
    }
  }

  const cssVars: CssVarRecord[] = [];
  const nonEmptyFiles: string[] = [];
  const parsedFiles: string[] = [];
  const missingFiles: string[] = [];
  const componentsWithCssVars: string[] = [];

  for (const dir of dirNames) {
    const varsFile = path.join(coreDir, 'components', dir, `${dir}-vars.less`);
    if (!fs.existsSync(varsFile)) continue;
    const raw = fs.readFileSync(varsFile, 'utf8');
    if (!raw.trim()) continue;
    nonEmptyFiles.push(dir);
    componentsWithCssVars.push(dir);

    try {
      const output = await less.render(`${lessMixins}\n${raw}`, {
        paths: [path.join(coreDir, 'less'), path.dirname(varsFile)],
      });
      const parsed = parseCssToVariables(output.css || '', dirToSlug(dir));
      if (parsed.length > 0) {
        cssVars.push(...parsed);
        parsedFiles.push(dir);
      } else {
        missingFiles.push(dir);
      }
    } catch {
      missingFiles.push(dir);
    }
  }

  // Also check global vars in src/core/less/vars.less if present
  const globalVarsFile = path.join(coreDir, 'less/vars.less');
  if (fs.existsSync(globalVarsFile)) {
    const raw = fs.readFileSync(globalVarsFile, 'utf8');
    if (raw.trim()) {
      try {
        const output = await less.render(`${lessMixins}\n${raw}`, {
          paths: [path.join(coreDir, 'less')],
        });
        const parsed = parseCssToVariables(output.css || '', 'app');
        cssVars.push(...parsed);
      } catch {
        // non-fatal for global vars
      }
    }
  }

  return { cssVars, nonEmptyFiles, parsedFiles, missingFiles, componentsWithCssVars };
}
