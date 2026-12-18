import { F7Database } from './db.ts';
import { expandQueryAliases } from './aliases.ts';
import type { FrameworkId, NextAction } from './types.ts';

export interface RecommendationItem {
  slug: string;
  name: string;
  kind: string;
  reason: string;
  demos: string[];
  suggested_command: string;
}

interface RecipeHeuristic {
  keywords: string[];
  components: { slug: string; reason: string; cmd?: string }[];
}

const RECIPES: RecipeHeuristic[] = [
  {
    keywords: ['filter', 'sort', 'facet'],
    components: [
      { slug: 'sheet-modal', reason: 'Mobile bottom sheet for filter controls', cmd: 'f7kit make:sheet filter --variant swipe' },
      { slug: 'smart-select', reason: 'Built-in searchable single/multi-select overlay' },
      { slug: 'chips', reason: 'Active filter pills with delete button' },
      { slug: 'searchbar', reason: 'Live search bar with expandable/backdrop support' },
    ],
  },
  {
    keywords: ['login', 'auth', 'signin', 'register'],
    components: [
      { slug: 'login-screen', reason: 'Dedicated Login Screen modal/page pattern' },
      { slug: 'inputs', reason: 'Floating/inline labels, validation, clear button' },
      { slug: 'button', reason: 'Fill/tonal/large CTA buttons + preloader state' },
      { slug: 'toast', reason: 'Auth feedback notifications' },
    ],
  },
  {
    keywords: ['crud', 'admin', 'table', 'manage'],
    components: [
      { slug: 'list-view', reason: 'Media/swipeout list for mobile records', cmd: 'f7kit make:crud item' },
      { slug: 'data-table', reason: 'Sortable/selectable/paginated tabular view' },
      { slug: 'sheet-modal', reason: 'Create/edit form sheet' },
      { slug: 'dialog', reason: 'Delete confirmation dialog' },
      { slug: 'floating-action-button', reason: 'Primary + create action button' },
    ],
  },
  {
    keywords: ['chat', 'messaging', 'comment'],
    components: [
      { slug: 'messages', reason: 'Bubble message thread with avatars & grouping' },
      { slug: 'messagebar', reason: 'Auto-growing composer + attachments' },
    ],
  },
  {
    keywords: ['dashboard', 'analytics', 'report', 'statistik'],
    components: [
      { slug: 'cards', reason: 'Styled/expandable metric cards' },
      { slug: 'area-chart', reason: 'Responsive SVG area/line chart' },
      { slug: 'pie-chart', reason: 'Interactive SVG pie/donut chart' },
      { slug: 'gauge', reason: 'Circular/semicircular KPI gauge' },
    ],
  },
];

const GENERATOR_MAP: Record<string, string> = {
  'sheet-modal': 'f7kit make:sheet <name> --variant swipe',
  popup: 'f7kit make:popup <name> --variant push',
  dialog: 'f7kit make:dialog <name>',
  'action-sheet': 'f7kit make:actions <name>',
  popover: 'f7kit make:popover <name>',
  'list-view': 'f7kit make:list <name> --variant media',
  inputs: 'f7kit make:form <name> --fields "name:text:required"',
  form: 'f7kit make:form <name>',
  page: 'f7kit make:page <name>',
};

export function recommendComponents(
  db: F7Database,
  need: string,
  fw: FrameworkId = 'core',
  limit = 8,
): {
  query: string;
  expanded_aliases: string[];
  components: RecommendationItem[];
  next_actions: NextAction[];
} {
  const lower = need.toLowerCase();
  const { matchedTargets, matchedAliases } = expandQueryAliases(need);
  const { hits } = db.search(need, { fw, kind: 'all', limit: 24 });

  const candidates = new Map<string, RecommendationItem>();

  // 1. Curated recipe matches
  for (const recipe of RECIPES) {
    if (recipe.keywords.some((kw) => lower.includes(kw))) {
      for (const rc of recipe.components) {
        const comp = db.getComponent(rc.slug, fw);
        if (!comp) continue;
        const demos = db.listDemos(fw, comp.slug, 5).map((d) => d.slug);
        candidates.set(comp.slug, {
          slug: comp.slug,
          name: comp.name,
          kind: comp.kind,
          reason: rc.reason,
          demos,
          suggested_command: rc.cmd ?? GENERATOR_MAP[comp.slug] ?? `f7kit add ${demos[0] ?? comp.slug}`,
        });
      }
    }
  }

  // 2. Alias target matches
  for (const target of matchedTargets) {
    if (candidates.has(target)) continue;
    const comp = db.getComponent(target, fw);
    if (!comp) continue;
    const demos = db.listDemos(fw, comp.slug, 5).map((d) => d.slug);
    const aliasNote = matchedAliases.find((a) => a.targets.includes(target))?.note;
    candidates.set(comp.slug, {
      slug: comp.slug,
      name: comp.name,
      kind: comp.kind,
      reason: aliasNote || comp.summary.slice(0, 120),
      demos,
      suggested_command: GENERATOR_MAP[comp.slug] ?? `f7kit add ${demos[0] ?? comp.slug}`,
    });
  }

  // 3. FTS5 search fallback
  for (const hit of hits) {
    if (candidates.size >= limit) break;
    const comp =
      hit.kind === 'component'
        ? db.getComponent(hit.slug, fw)
        : hit.kind === 'demo'
          ? (() => {
              const dm = db.getDemo(hit.slug, fw);
              return dm ? db.getComponent(dm.component_slug, fw) : null;
            })()
          : db.getComponent(hit.slug, fw);
    if (!comp || candidates.has(comp.slug)) continue;
    const demos = db.listDemos(fw, comp.slug, 5).map((d) => d.slug);
    candidates.set(comp.slug, {
      slug: comp.slug,
      name: comp.name,
      kind: comp.kind,
      reason: comp.summary.slice(0, 120) || hit.snippet.slice(0, 120),
      demos,
      suggested_command: GENERATOR_MAP[comp.slug] ?? `f7kit add ${demos[0] ?? comp.slug}`,
    });
  }

  const components = [...candidates.values()].slice(0, limit);
  const nextActions: NextAction[] = components.slice(0, 3).map((c) => ({
    command: c.demos[0] ? `f7kit demo ${c.demos[0]} --json` : `f7kit get ${c.slug} --json`,
    reason: `Inspect mature built-in ${c.name} pattern before writing code`,
  }));

  return {
    query: need,
    expanded_aliases: matchedAliases.map((a) => `${a.alias} -> ${a.targets.join(', ')}`),
    components,
    next_actions: nextActions,
  };
}
