import fs from 'node:fs';
import path from 'node:path';
import { emitSuccess } from '../cli/envelope.ts';
import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import { COMMAND_SPECS } from '../cli/registry.ts';
import { getAnnotationsForSlug } from '../core/annotations.ts';
import { recommendComponents } from '../core/recommender.ts';
import type { GlobalFlags } from '../core/types.ts';
import { dirToComponentSlug } from '../adapters/core/crosswalk.ts';
import { svelteSlugToCoreDir } from '../adapters/svelte/crosswalk.ts';
import { requireRegistry } from './helpers.ts';

export async function handleSearch(
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const query = positionals.join(' ').trim();
  if (!query) {
    throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_QUERY', 'Usage: f7kit search <query>');
  }
  const { db, f7Version } = requireRegistry(flags);
  try {
    const kind = typeof cmdFlags.kind === 'string' ? cmdFlags.kind : 'all';
    const limit = typeof cmdFlags.limit === 'number' ? cmdFlags.limit : 15;
    const { hits, expandedTargets } = db.search(query, { fw: flags.fw, kind, limit });

    emitSuccess(
      'search',
      flags,
      { query, expanded_targets: expandedTargets, total: hits.length, results: hits },
      {
        f7Version,
        nextActions: hits.slice(0, 2).map((h) => ({
          command: h.kind === 'demo' ? `f7kit demo ${h.slug} --json` : `f7kit get ${h.slug.split('.')[0]} --json`,
          reason: `Inspect ${h.kind} '${h.slug}'`,
        })),
        humanRender: (d) =>
          d.results.length === 0
            ? `No results for '${d.query}'.`
            : d.results.map((r) => `[${r.kind}] ${r.slug} — ${r.title} (score ${r.score})`).join('\n'),
      },
    );
    return ExitCode.OK;
  } finally {
    db.close();
  }
}

export async function handleList(
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const target = (positionals[0] || 'components').toLowerCase();
  const limit = typeof cmdFlags.limit === 'number' ? cmdFlags.limit : 200;

  if (target === 'generators') {
    const generators = COMMAND_SPECS.filter((c) => c.group === 'generator').map((c) => ({
      name: c.name,
      summary: c.summary,
    }));
    emitSuccess('list', flags, { target, total: generators.length, items: generators });
    return ExitCode.OK;
  }

  if (target === 'routes') {
    const routesCandidates = [
      path.join(flags.cwd, 'src/js/routes.js'),
      path.join(flags.cwd, 'src/routes.js'),
      path.join(flags.cwd, 'js/routes.js'),
      path.join(flags.cwd, 'routes.js'),
    ];
    const found = routesCandidates.find((p) => fs.existsSync(p));
    if (!found) {
      emitSuccess('list', flags, { target: 'routes', file: null, total: 0, items: [] });
      return ExitCode.OK;
    }
    const content = fs.readFileSync(found, 'utf8');
    const items: { path: string; target: string }[] = [];
    const regex = /path:\s*['"]([^'"]+)['"][\s\S]*?(?:componentUrl:\s*['"]([^'"]+)['"]|component:\s*([a-zA-Z0-9_]+))/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(content)) !== null) {
      items.push({ path: m[1], target: m[2] || m[3] });
    }
    emitSuccess('list', flags, {
      target: 'routes',
      file: path.relative(flags.cwd, found),
      total: items.length,
      items,
    });
    return ExitCode.OK;
  }

  const { db, f7Version } = requireRegistry(flags);
  try {
    if (target === 'components') {
      const items = db.listComponents(flags.fw, {
        category: typeof cmdFlags.category === 'string' ? cmdFlags.category : undefined,
        kind: typeof cmdFlags.kind === 'string' ? cmdFlags.kind : undefined,
        limit,
      });
      emitSuccess('list', flags, { target, total: items.length, items }, { f7Version });
    } else if (target === 'wrappers') {
      const items = db.listWrappers(flags.fw).map((w) => ({
        name: w.name,
        filename: w.filename,
        component_slug: w.component_slug,
        props_count: w.props.length,
        snippets: w.snippets,
        methods: w.methods,
      }));
      emitSuccess('list', flags, { target, total: items.length, items }, { f7Version });
    } else if (target === 'modules') {
      const items = db.listModules();
      emitSuccess('list', flags, { target, total: items.length, items }, { f7Version });
    } else if (target === 'demos') {
      const items = db.listDemos(flags.fw, undefined, limit).map((d) => ({
        slug: d.slug,
        title: d.title,
        component_slug: d.component_slug,
        origin: d.origin,
        filename: d.filename,
        route_path: d.route_path,
      }));
      emitSuccess('list', flags, { target, total: items.length, items }, { f7Version });
    } else if (target === 'docs') {
      const items = db
        .listDocs(flags.fw, typeof cmdFlags.category === 'string' ? cmdFlags.category : undefined, limit)
        .map((d) => ({ slug: d.slug, title: d.title, category: d.category, summary: d.summary }));
      emitSuccess('list', flags, { target, total: items.length, items }, { f7Version });
    } else if (target === 'categories') {
      const docs = db.listDocs(flags.fw, undefined, 500);
      const counts = new Map<string, number>();
      for (const d of docs) counts.set(d.category, (counts.get(d.category) ?? 0) + 1);
      const items = [...counts.entries()].map(([category, count]) => ({ category, count }));
      emitSuccess('list', flags, { target, total: items.length, items }, { f7Version });
    } else if (target === 'icons') {
      const items = db.searchIcons(undefined, limit);
      emitSuccess('list', flags, { target, total: items.length, items }, { f7Version });
    } else {
      throw new F7KitError(
        ExitCode.USAGE_OR_VALIDATION_ERROR,
        'UNKNOWN_LIST_TARGET',
        `Unknown list target '${target}'. Expected: components, modules, demos, docs, categories, icons, routes, generators.`,
      );
    }
    return ExitCode.OK;
  } finally {
    db.close();
  }
}

export async function handleGet(
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const slug = positionals[0]?.trim();
  if (!slug) {
    throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_SLUG', 'Usage: f7kit get <slug>');
  }
  const section = typeof cmdFlags.section === 'string' ? cmdFlags.section : 'all';
  const withAnnotations = cmdFlags['with-annotations'] !== false;
  const { db, f7Version } = requireRegistry(flags);

  try {
    const comp = db.getComponent(slug, flags.fw);
    const doc = db.getDoc(comp?.doc_slug || slug, flags.fw) || db.getDoc(slug, flags.fw);
    if (!comp && !doc) {
      throw new F7KitError(
        ExitCode.NOT_FOUND,
        'SLUG_NOT_FOUND',
        `No component or doc found for '${slug}'.`,
        { slug },
        [`Run: f7kit search "${slug}" --json`],
      );
    }

    const apiSlugs = [...new Set([slug, comp?.slug, comp?.dir_name, doc?.slug].filter(Boolean) as string[])];
    const cssSlugs = [
      ...new Set([
        ...apiSlugs,
        ...(comp?.dir_name ? [dirToComponentSlug(comp.dir_name)] : []),
        dirToComponentSlug(svelteSlugToCoreDir(slug)),
      ]),
    ];
    const apis = section === 'all' || ['api', 'props', 'events', 'methods'].includes(section) ? db.getApis(apiSlugs, undefined, flags.fw) : [];
    const filteredApis =
      section === 'props'
        ? apis.filter((a) => a.kind === 'parameter' || a.kind === 'app_param' || a.kind === 'wrapper_prop')
        : section === 'events'
          ? apis.filter((a) => a.kind === 'event' || a.kind === 'dom_event' || a.kind === 'app_event' || a.kind === 'wrapper_event')
          : section === 'methods'
            ? apis.filter((a) => a.kind === 'instance_method' || a.kind === 'app_method' || a.kind === 'wrapper_method')
            : apis;

    const cssVars = section === 'all' || section === 'css-vars' ? db.getCssVars(cssSlugs) : [];
    const demos = section === 'all' || section === 'demo' ? db.listDemos(flags.fw, comp?.slug || slug, 20) : [];
    const wrappers = flags.fw === 'svelte' ? db.listWrappers('svelte', comp?.slug || slug) : [];
    const annotations = withAnnotations ? getAnnotationsForSlug(flags.cwd, comp?.slug || slug) : [];

    const payload: Record<string, unknown> = {
      slug: comp?.slug || doc?.slug || slug,
      component: comp,
    };
    if (section === 'all' || section === 'docs') payload.doc = doc;
    if (wrappers.length > 0 && (section === 'all' || section === 'props' || section === 'api')) payload.wrappers = wrappers;
    if (section === 'all' || ['api', 'props', 'events', 'methods'].includes(section)) payload.apis = filteredApis;
    if (section === 'all' || section === 'css-vars') payload.css_vars = cssVars;
    if (section === 'all' || section === 'demo') payload.demos = demos.map((d) => ({ slug: d.slug, title: d.title, origin: d.origin, filename: d.filename }));
    if (withAnnotations) payload.annotations = annotations;

    emitSuccess('get', flags, payload, {
      f7Version,
      nextActions: demos.length
        ? [{ command: `f7kit demo ${demos[0].slug} --json`, reason: 'Read full Kitchen Sink demo source' }]
        : [],
      humanRender: () => {
        if (section === 'docs' && doc) return doc.markdown;
        return JSON.stringify(payload, null, 2);
      },
    });
    return ExitCode.OK;
  } finally {
    db.close();
  }
}

export async function handleDemo(
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const slug = positionals[0]?.trim();
  if (!slug) {
    throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_SLUG', 'Usage: f7kit demo <slug>');
  }
  const { db, f7Version } = requireRegistry(flags);
  try {
    const demo = db.getDemo(slug, flags.fw);
    if (!demo) {
      const suggestions = db.search(slug, { fw: flags.fw, kind: 'demo', limit: 3 }).hits.map((h) => `f7kit demo ${h.slug}`);
      throw new F7KitError(ExitCode.NOT_FOUND, 'DEMO_NOT_FOUND', `Demo '${slug}' not found.`, { slug }, suggestions);
    }

    if (cmdFlags.raw && !flags.json) {
      process.stdout.write(demo.source);
      return ExitCode.OK;
    }

    emitSuccess('demo', flags, demo, {
      f7Version,
      nextActions: [{ command: `f7kit add ${demo.slug} --dry-run --json`, reason: 'Preview scaffolding this demo into your project' }],
      humanRender: (d) => d.source,
    });
    return ExitCode.OK;
  } finally {
    db.close();
  }
}

export async function handleApi(
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const symbol = positionals[0]?.trim();
  if (!symbol) {
    throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_SYMBOL', 'Usage: f7kit api <symbol>');
  }
  const { db, f7Version } = requireRegistry(flags);
  try {
    const kind = typeof cmdFlags.kind === 'string' ? cmdFlags.kind : undefined;
    const limit = typeof cmdFlags.limit === 'number' ? cmdFlags.limit : 25;
    const matches = db.lookupApiSymbol(symbol, kind, limit, flags.fw);
    if (matches.length === 0) {
      throw new F7KitError(ExitCode.NOT_FOUND, 'API_SYMBOL_NOT_FOUND', `No API symbol matching '${symbol}'.`);
    }
    emitSuccess('api', flags, { symbol, total: matches.length, matches }, { f7Version });
    return ExitCode.OK;
  } finally {
    db.close();
  }
}

export async function handleVars(
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const comp = positionals[0]?.trim();
  if (!comp) {
    throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_COMPONENT', 'Usage: f7kit vars <component>');
  }
  const { db, f7Version } = requireRegistry(flags);
  try {
    const foundComp = db.getComponent(comp, flags.fw);
    const slugs = [
      ...new Set([
        comp,
        foundComp?.slug,
        foundComp?.dir_name,
        ...(foundComp?.dir_name ? [dirToComponentSlug(foundComp.dir_name)] : []),
        dirToComponentSlug(svelteSlugToCoreDir(comp)),
      ].filter(Boolean) as string[]),
    ];
    const theme = typeof cmdFlags.theme === 'string' ? cmdFlags.theme : 'all';
    const filter = typeof cmdFlags.filter === 'string' ? cmdFlags.filter : undefined;
    const vars = db.getCssVars(slugs, theme, filter);
    emitSuccess('vars', flags, { component: foundComp?.slug || comp, total: vars.length, vars }, { f7Version });
    return ExitCode.OK;
  } finally {
    db.close();
  }
}

export async function handleIcons(
  flags: GlobalFlags,
  positionals: string[],
  cmdFlags: Record<string, string | boolean | number>,
): Promise<ExitCode> {
  const { db, f7Version } = requireRegistry(flags);
  try {
    if (typeof cmdFlags.verify === 'string') {
      const names = cmdFlags.verify.split(',').map((s) => s.trim()).filter(Boolean);
      const result = db.verifyIcons(names);
      emitSuccess('icons', flags, { mode: 'verify', ...result }, { f7Version });
      return ExitCode.OK;
    }
    const query = positionals.join(' ').trim();
    const limit = typeof cmdFlags.limit === 'number' ? cmdFlags.limit : 30;
    const items = db.searchIcons(query || undefined, limit);
    emitSuccess('icons', flags, { mode: 'search', query, total: items.length, items }, { f7Version });
    return ExitCode.OK;
  } finally {
    db.close();
  }
}

export async function handleRecommend(flags: GlobalFlags, positionals: string[], cmdFlags: Record<string, string | boolean | number>): Promise<ExitCode> {
  const need = positionals.join(' ').trim();
  if (!need) {
    throw new F7KitError(ExitCode.USAGE_OR_VALIDATION_ERROR, 'MISSING_NEED', 'Usage: f7kit recommend "<ui need>"');
  }
  const { db, f7Version } = requireRegistry(flags);
  try {
    const limit = typeof cmdFlags.limit === 'number' ? cmdFlags.limit : 8;
    const rec = recommendComponents(db, need, flags.fw, limit);
    emitSuccess('recommend', flags, rec, {
      f7Version,
      nextActions: rec.next_actions,
      humanRender: (d) =>
        d.components
          .map((c) => `- ${c.slug} (${c.kind}): ${c.reason}\n  demos: ${c.demos.join(', ') || 'none'} | cmd: ${c.suggested_command}`)
          .join('\n'),
    });
    return ExitCode.OK;
  } finally {
    db.close();
  }
}
