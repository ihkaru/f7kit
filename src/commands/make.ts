import fs from 'node:fs';
import path from 'node:path';
import { getAdapter } from '../adapters/index.ts';
import { parseFieldsDsl } from '../adapters/core/templates.ts';
import type { FormSpec, GeneratedArtifact } from '../adapters/types.ts';
import { emitSuccess } from '../cli/envelope.ts';
import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import { loadProjectConfig } from '../core/config.ts';
import type { GeneratedFileOp, GlobalFlags, ProjectConfig } from '../core/types.ts';
import { patchRoutesJs } from '../generators/patcher.ts';
import { writeGeneratedFile } from '../generators/writer.ts';
import { requireRegistry } from './helpers.ts';

function resolveProject(flags: GlobalFlags, cmdFlags: Record<string, string | boolean | number>): ProjectConfig {
  const adapter = getAdapter(flags.fw);
  const cfg = loadProjectConfig(flags.cwd)?.config ?? adapter.detectProject(flags.cwd);
  if (typeof cmdFlags.style === 'string') {
    cfg.style = cmdFlags.style as ProjectConfig['style'];
  }
  return cfg;
}

function targetRelPath(project: ProjectConfig, artifactRelPath: string, customOut?: string): string {
  if (customOut) {
    return customOut.endsWith('.f7') || customOut.endsWith('.html') || customOut.endsWith('.js')
      ? customOut
      : path.join(customOut, path.basename(artifactRelPath));
  }
  const srcDir = project.paths.srcDir || 'src';
  if (artifactRelPath.startsWith('pages/')) {
    return path.join(project.paths.pagesDir || path.join(srcDir, 'pages'), artifactRelPath.slice(6));
  }
  if (artifactRelPath.startsWith('components/')) {
    return path.join(project.paths.componentsDir || path.join(srcDir, 'components'), artifactRelPath.slice(11));
  }
  return path.join(srcDir, artifactRelPath);
}

function toPascal(kebab: string): string {
  return kebab
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join('');
}

async function readStdinText(): Promise<string> {
  return await new Response(Bun.stdin.stream()).text();
}

export async function handleMake(
  command: string,
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const adapter = getAdapter(flags.fw);
  const project = resolveProject(flags, cmdFlags);
  const writeOpts = {
    cwd: flags.cwd,
    dryRun: Boolean(cmdFlags['dry-run']),
    diff: Boolean(cmdFlags.diff),
    force: Boolean(cmdFlags.force),
  };
  const customOut = typeof cmdFlags.out === 'string' ? cmdFlags.out : undefined;

  if (command === 'make:route') {
    const routePath = positionals[0];
    const pageArg = positionals[1];
    if (!routePath || !pageArg) {
      throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_ARGS', 'Usage: f7kit make:route <path> <page>');
    }
    const routesRel = project.paths.routesFile || path.join(project.paths.srcDir || 'src', 'js/routes.js');
    const baseName = path.basename(pageArg).replace(/\.(f7\.html|f7|html)$/, '');
    const op = patchRoutesJs(
      routesRel,
      { routePath, componentRelPath: pageArg, importName: `${toPascal(baseName)}Page` },
      writeOpts,
    );
    emitSuccess(command, flags, { dry_run: writeOpts.dryRun, ops: [op] });
    return ExitCode.OK;
  }

  const name = positionals[0]?.trim();
  if (!name) {
    throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_NAME', `Usage: f7kit ${command} <name>`);
  }

  let artifacts: GeneratedArtifact[] = [];
  const title = typeof cmdFlags.title === 'string' ? cmdFlags.title : '';

  switch (command) {
    case 'make:page':
      artifacts = [
        adapter.renderPage({
          name,
          title,
          layout: typeof cmdFlags.layout === 'string' ? cmdFlags.layout : 'standard',
          back: cmdFlags.back !== false,
          style: project.style,
        }),
      ];
      break;
    case 'make:component':
      artifacts = [adapter.renderComponent({ name, title, style: project.style })];
      break;
    case 'make:sheet':
      artifacts = [
        adapter.renderSheet({
          name,
          title,
          variant: typeof cmdFlags.variant === 'string' ? cmdFlags.variant : 'swipe',
          style: project.style,
        }),
      ];
      break;
    case 'make:popup':
      artifacts = [
        adapter.renderPopup({
          name,
          title,
          variant: typeof cmdFlags.variant === 'string' ? cmdFlags.variant : 'push',
          style: project.style,
        }),
      ];
      break;
    case 'make:dialog':
      artifacts = [adapter.renderDialog({ name })];
      break;
    case 'make:actions':
      artifacts = [
        adapter.renderActions({
          name,
          variant: typeof cmdFlags.variant === 'string' ? cmdFlags.variant : 'groups',
          style: project.style,
        }),
      ];
      break;
    case 'make:popover':
      artifacts = [adapter.renderPopover({ name, style: project.style })];
      break;
    case 'make:form': {
      let spec: FormSpec;
      if (cmdFlags.input === '-') {
        const raw = await readStdinText();
        try {
          spec = JSON.parse(raw) as FormSpec;
          spec.name = spec.name || name;
        } catch (err) {
          throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'INVALID_JSON_SPEC', `Invalid stdin JSON: ${String(err)}`);
        }
      } else if (typeof cmdFlags.spec === 'string') {
        const raw = fs.readFileSync(path.resolve(flags.cwd, cmdFlags.spec), 'utf8');
        spec = JSON.parse(raw) as FormSpec;
        spec.name = spec.name || name;
      } else {
        const dsl = typeof cmdFlags.fields === 'string' ? cmdFlags.fields : 'name:text:required';
        spec = { name, title: title || undefined, fields: parseFieldsDsl(dsl) };
      }
      if (!Array.isArray(spec.fields) || spec.fields.length === 0) {
        throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'EMPTY_FORM_FIELDS', 'Form spec must contain at least one field.');
      }
      artifacts = [adapter.renderForm(spec, spec.style || project.style)];
      break;
    }
    case 'make:list':
      artifacts = [
        adapter.renderList({
          name,
          title,
          variant: typeof cmdFlags.variant === 'string' ? cmdFlags.variant : 'media',
          style: project.style,
        }),
      ];
      break;
    case 'make:store':
      artifacts = [adapter.renderStore({ name })];
      break;
    case 'make:crud': {
      const fields = typeof cmdFlags.fields === 'string' ? parseFieldsDsl(cmdFlags.fields) : [];
      artifacts = adapter.renderCrud({ resource: name, fields, style: project.style });
      break;
    }
    default:
      throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'UNKNOWN_GENERATOR', `Unknown generator '${command}'.`);
  }

  const ops: GeneratedFileOp[] = [];
  const requiredModules = new Set<string>();

  for (const art of artifacts) {
    const destRel = targetRelPath(project, art.relPath, artifacts.length === 1 ? customOut : undefined);
    ops.push(writeGeneratedFile(destRel, art.content, writeOpts));
    for (const m of art.requiredModules ?? []) requiredModules.add(m);

    if (cmdFlags['register-route'] && art.relPath.startsWith('pages/')) {
      const routesRel = project.paths.routesFile || path.join(project.paths.srcDir || 'src', 'js/routes.js');
      const pageBase = path.basename(destRel).replace(/\.(f7\.html|f7|html)$/, '');
      const routePath =
        typeof cmdFlags.route === 'string' && artifacts.length === 1 ? cmdFlags.route : `/${pageBase}/`;
      const rel = path.relative(path.dirname(routesRel), destRel).replace(/\\/g, '/');
      const componentRelPath = rel.startsWith('.') ? rel : `./${rel}`;
      ops.push(
        patchRoutesJs(
          routesRel,
          { routePath, componentRelPath, importName: `${toPascal(pageBase)}Page` },
          writeOpts,
        ),
      );
    }
  }

  const warnings: string[] = [];
  if (project.bundle_mode === 'lite' && requiredModules.size > 0) {
    warnings.push(
      `Project uses framework7/lite. Ensure modules are registered in ${project.paths.appFile || 'app.js'}: ${[...requiredModules].join(', ')}`,
    );
  }

  emitSuccess(
    command,
    flags,
    { dry_run: writeOpts.dryRun, style: project.style, ops, required_modules: [...requiredModules] },
    {
      warnings,
      nextActions: [{ command: 'f7kit audit --staged --json', reason: 'Audit generated files before commit' }],
      humanRender: (d) =>
        d.ops.map((o) => `${d.dry_run ? '[dry-run] ' : ''}${o.action}: ${o.path} (${o.bytes} bytes)`).join('\n'),
    },
  );
  return ExitCode.OK;
}

export async function handleAdd(
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const demoSlug = positionals[0]?.trim();
  if (!demoSlug) {
    throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_DEMO_SLUG', 'Usage: f7kit add <demo-slug>');
  }

  const { db, f7Version } = requireRegistry(flags);
  try {
    const demo = db.getDemo(demoSlug, flags.fw);
    if (!demo) {
      throw new F7KitError(ExitCode.NOT_FOUND, 'DEMO_NOT_FOUND', `Demo '${demoSlug}' not found.`);
    }

    const project = resolveProject(flags, cmdFlags);
    const ext =
      project.style === 'svelte' || flags.fw === 'svelte'
        ? '.svelte'
        : project.style === 'f7.html'
          ? '.f7.html'
          : project.style === 'plain'
            ? '.html'
            : '.f7';
    const destRel =
      typeof cmdFlags.out === 'string'
        ? cmdFlags.out
        : path.join(project.paths.pagesDir || 'src/pages', `${demo.slug}${ext}`);

    const cleanedSource = demo.source.replace(/https:\/\/cdn\.framework7\.io\/placeholder\//g, '/assets/placeholder/');
    const op = writeGeneratedFile(destRel, cleanedSource, {
      cwd: flags.cwd,
      dryRun: Boolean(cmdFlags['dry-run']),
      diff: Boolean(cmdFlags.diff),
      force: Boolean(cmdFlags.force),
    });

    const warnings: string[] = [];
    if (project.bundle_mode === 'lite' && demo.f7_modules.length > 0) {
      warnings.push(`framework7/lite detected: register modules [${demo.f7_modules.join(', ')}] in ${project.paths.appFile || 'app.js'}`);
    }

    emitSuccess(
      'add',
      flags,
      {
        demo_slug: demo.slug,
        origin: demo.origin,
        dry_run: Boolean(cmdFlags['dry-run']),
        op,
        required_modules: demo.f7_modules,
        icons_used: demo.icons,
      },
      {
        f7Version,
        warnings,
        nextActions: [{ command: 'f7kit audit --staged --json', reason: 'Verify added component integrates cleanly' }],
      },
    );
    return ExitCode.OK;
  } finally {
    db.close();
  }
}
