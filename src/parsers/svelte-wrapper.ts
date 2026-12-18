import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ApiRecord, WrapperProp, WrapperRecord } from '../core/types.ts';

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function toPascalCase(kebab: string): string {
  return kebab
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');
}

export async function parseSvelteWrapperFile(
  filePath: string,
  componentSlug: string,
): Promise<{ wrapper: WrapperRecord; apis: ApiRecord[] }> {
  const filename = path.basename(filePath);
  const fileBase = filename.replace(/\.(svelte|js)$/, '');
  const name = toPascalCase(fileBase);
  const raw = fs.readFileSync(filePath, 'utf8');
  const sourcePath = `src/svelte/components/${filename}`;
  const sourceHash = sha256(raw);

  if (filename.endsWith('.js')) {
    return {
      wrapper: {
        fw: 'svelte',
        name,
        filename,
        component_slug: componentSlug,
        props: [],
        snippets: [],
        bindables: [],
        methods: [],
        events: [],
        source_path: sourcePath,
        source_hash: sourceHash,
      },
      apis: [],
    };
  }

  const ts = await import('typescript');
  const scriptMatch = raw.match(/<script[^>]*>([\s\S]*?)<\/script>/);
  const script = scriptMatch ? scriptMatch[1] : '';
  const template = raw
    .replace(/<script[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');

  const props: WrapperProp[] = [];
  const bindables: string[] = [];
  const events: string[] = [];
  const methods: string[] = [];

  if (script) {
    const sf = ts.createSourceFile(`${fileBase}.ts`, script, ts.ScriptTarget.Latest, true);

    const visit = (node: import('typescript').Node) => {
      // Find `let { ... } = $props();`
      if (
        ts.isVariableDeclaration(node) &&
        ts.isObjectBindingPattern(node.name) &&
        node.initializer &&
        node.initializer.getText(sf).includes('$props')
      ) {
        for (const el of node.name.elements) {
          if (el.dotDotDotToken) continue;
          const propName = el.propertyName
            ? el.propertyName.getText(sf).replace(/['"]/g, '')
            : el.name.getText(sf);
          if (!propName) continue;

          const initText = el.initializer ? el.initializer.getText(sf).replace(/\s+/g, ' ').trim() : null;
          const isBindable = Boolean(initText && initText.startsWith('$bindable('));
          let defaultValue: string | null = initText;
          if (isBindable && initText) {
            const inner = initText.slice('$bindable('.length, -1).trim();
            defaultValue = inner || null;
          }
          if (defaultValue === 'undefined') defaultValue = null;
          if (defaultValue && defaultValue.length > 120) {
            defaultValue = defaultValue.slice(0, 117) + '...';
          }

          props.push({ name: propName, default_value: defaultValue, bindable: isBindable });
          if (isBindable) bindables.push(propName);
          if (/^on[A-Z]/.test(propName)) events.push(propName);
        }
      }

      // Find `export function instance(...)` or other exported functions
      if (
        ts.isFunctionDeclaration(node) &&
        node.name &&
        node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      ) {
        methods.push(node.name.text);
      }

      ts.forEachChild(node, visit);
    };

    ts.forEachChild(sf, visit);
  }

  // Extract Svelte 5 `{@render snippetName?.()}`
  const snippetSet = new Set<string>();
  const renderRegex = /\{@render\s+([a-zA-Z0-9_]+)\s*\??\.?\(/g;
  let rm: RegExpExecArray | null;
  while ((rm = renderRegex.exec(template)) !== null) {
    snippetSet.add(rm[1]);
  }
  const snippets = [...snippetSet].sort();

  const wrapper: WrapperRecord = {
    fw: 'svelte',
    name,
    filename,
    component_slug: componentSlug,
    props,
    snippets,
    bindables,
    methods,
    events,
    source_path: sourcePath,
    source_hash: sourceHash,
  };

  const apis: ApiRecord[] = [];
  for (const p of props) {
    const isEvent = /^on[A-Z]/.test(p.name);
    apis.push({
      fw: 'svelte',
      component_slug: componentSlug,
      kind: isEvent ? 'wrapper_event' : 'wrapper_prop',
      name: `${name}.${p.name}`,
      signature: `${p.name}${p.bindable ? ' (bindable)' : ''}${p.default_value ? ` = ${p.default_value}` : ''}`,
      type: isEvent ? 'function' : 'any',
      default_value: p.default_value,
      description: `Svelte 5 ${isEvent ? 'event callback' : 'prop'} on <${name}> (${filename})`,
      owner: name,
    });
  }
  for (const s of snippets) {
    apis.push({
      fw: 'svelte',
      component_slug: componentSlug,
      kind: 'wrapper_snippet',
      name: `${name}.#${s}`,
      signature: `{#snippet ${s}()}...{/snippet}`,
      type: 'Snippet',
      default_value: null,
      description: `Svelte 5 snippet slot on <${name}> (${filename})`,
      owner: name,
    });
  }
  for (const m of methods) {
    apis.push({
      fw: 'svelte',
      component_slug: componentSlug,
      kind: 'wrapper_method',
      name: `${name}.${m}`,
      signature: `${m}()`,
      type: 'method',
      default_value: null,
      description: `Exported component method on <${name}> (${filename})`,
      owner: name,
    });
  }

  return { wrapper, apis };
}

export async function parseAllSvelteWrappers(
  svelteComponentsDir: string,
  resolveParentSlug: (fileBase: string) => string,
): Promise<{ wrappers: WrapperRecord[]; apis: ApiRecord[]; filenames: string[] }> {
  const filenames = fs
    .readdirSync(svelteComponentsDir)
    .filter((f) => (f.endsWith('.svelte') || f.endsWith('.js')) && !f.startsWith('.'))
    .sort();

  const wrappers: WrapperRecord[] = [];
  const apis: ApiRecord[] = [];

  for (const file of filenames) {
    const base = file.replace(/\.(svelte|js)$/, '');
    const parentSlug = resolveParentSlug(base);
    const { wrapper, apis: wApis } = await parseSvelteWrapperFile(path.join(svelteComponentsDir, file), parentSlug);
    wrappers.push(wrapper);
    apis.push(...wApis);
  }

  return { wrappers, apis, filenames };
}
