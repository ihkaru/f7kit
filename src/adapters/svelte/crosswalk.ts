export const SVELTE_DIR_TO_DOC_SLUG: Record<string, string | null> = {
  actions: 'action-sheet',
  card: 'cards',
  chip: 'chips',
  fab: 'floating-action-button',
  input: 'inputs',
  list: 'list-view',
  range: 'range-slider',
  sheet: 'sheet-modal',
  sortable: 'sortable',
  toolbar: 'toolbar-tabbar',
  'touch-highlight': null,
  'touch-ripple': null,
  modal: null,
};

export const SVELTE_DOC_SLUG_TO_DIR: Record<string, string> = Object.fromEntries(
  Object.entries(SVELTE_DIR_TO_DOC_SLUG)
    .filter(([, docSlug]) => docSlug !== null)
    .map(([dir, docSlug]) => [docSlug as string, dir]),
);

export const SVELTE_EXTRA_COMPONENTS: {
  slug: string;
  name: string;
  parentSlug: string;
  summary: string;
}[] = [
  {
    slug: 'list-item',
    name: 'List Item',
    parentSlug: 'list-view',
    summary: 'ListItem Svelte component for list rows, links, media, and swipeouts.',
  },
  {
    slug: 'segmented',
    name: 'Segmented',
    parentSlug: 'button',
    summary: 'Segmented control (button group) Svelte component.',
  },
  {
    slug: 'list-button',
    name: 'List Button',
    parentSlug: 'list-view',
    summary: 'ListButton Svelte component for full-width list action buttons.',
  },
  {
    slug: 'menu-list',
    name: 'Menu List',
    parentSlug: 'list-view',
    summary: 'Navigation Menu List Svelte pattern.',
  },
];

export function svelteDirToSlug(dirName: string): string {
  const mapped = SVELTE_DIR_TO_DOC_SLUG[dirName];
  if (mapped === null) return dirName;
  return mapped || dirName;
}

export function svelteSlugToCoreDir(slug: string): string {
  if (slug === 'list-item' || slug === 'list-button' || slug === 'menu-list') return 'list';
  if (slug === 'segmented') return 'button';
  if (slug === 'sortable-list') return 'sortable';
  if (slug === 'icons') return 'icon';
  return SVELTE_DOC_SLUG_TO_DIR[slug] || slug;
}

const WRAPPER_PREFIX_MAP: [string, string][] = [
  ['accordion-', 'accordion'],
  ['actions-', 'action-sheet'],
  ['block-', 'block'],
  ['breadcrumbs-', 'breadcrumbs'],
  ['card-', 'cards'],
  ['col', 'grid'],
  ['row', 'grid'],
  ['fab-', 'floating-action-button'],
  ['list-button', 'list-button'],
  ['list-group', 'list-view'],
  ['list-index', 'list-index'],
  ['list-input', 'inputs'],
  ['list-item', 'list-item'],
  ['list', 'list-view'],
  ['login-screen-', 'login-screen'],
  ['menu-list', 'menu-list'],
  ['messagebar-', 'messagebar'],
  ['message', 'messages'],
  ['nav-', 'navbar'],
  ['page-content', 'page'],
  ['panel', 'panel'],
  ['photo-browser', 'photo-browser'],
  ['progressbar', 'progressbar'],
  ['preloader', 'preloader'],
  ['radio', 'radio'],
  ['range', 'range-slider'],
  ['routable-modals', 'view'],
  ['searchbar', 'searchbar'],
  ['segmented', 'segmented'],
  ['sheet', 'sheet-modal'],
  ['skeleton-', 'skeleton'],
  ['stepper', 'stepper'],
  ['subnavbar', 'subnavbar'],
  ['swipeout-', 'swipeout'],
  ['tab', 'tabs'],
  ['text-editor', 'text-editor'],
  ['toggle', 'toggle'],
  ['toolbar', 'toolbar-tabbar'],
  ['treeview-', 'treeview'],
  ['views', 'view'],
  ['view', 'view'],
];

export function resolveSvelteWrapperParent(fileBase: string, knownSlugs: Set<string>): string {
  const direct = svelteDirToSlug(fileBase);
  if (knownSlugs.has(direct)) return direct;
  for (const [prefix, target] of WRAPPER_PREFIX_MAP) {
    if (fileBase === prefix || fileBase.startsWith(prefix)) {
      if (knownSlugs.has(target)) return target;
    }
  }
  const first = fileBase.split('-')[0];
  const mappedFirst = svelteDirToSlug(first);
  if (knownSlugs.has(mappedFirst)) return mappedFirst;
  return 'app';
}

const SVELTE_DEMO_PREFIX_MAP: [string, string][] = [
  ['action-sheet', 'action-sheet'],
  ['area-chart', 'area-chart'],
  ['buttons', 'button'],
  ['calendar', 'calendar'],
  ['cards', 'cards'],
  ['chips', 'chips'],
  ['color-picker', 'color-picker'],
  ['color-themes', 'colors'],
  ['contacts-list', 'contacts-list'],
  ['content-block', 'block'],
  ['data-table', 'data-table'],
  ['fab', 'floating-action-button'],
  ['form-', 'form'],
  ['icons', 'icon'],
  ['infinite-scroll', 'infinite-scroll'],
  ['inputs', 'inputs'],
  ['list-button', 'list-button'],
  ['list-index', 'list-index'],
  ['list-', 'list-view'],
  ['list', 'list-view'],
  ['login-screen', 'login-screen'],
  ['menu-list', 'menu-list'],
  ['navbar', 'navbar'],
  ['page-', 'page'],
  ['panel', 'panel'],
  ['photo-browser', 'photo-browser'],
  ['pie-chart', 'pie-chart'],
  ['pull-to-refresh', 'pull-to-refresh'],
  ['range', 'range-slider'],
  ['searchbar', 'searchbar'],
  ['segmented', 'segmented'],
  ['sheet-modal', 'sheet-modal'],
  ['smart-select', 'smart-select'],
  ['sortable', 'sortable'],
  ['subnavbar', 'subnavbar'],
  ['swiper', 'swiper'],
  ['tabbar', 'toolbar-tabbar'],
  ['tabs', 'tabs'],
  ['text-editor', 'text-editor'],
  ['toolbar', 'toolbar-tabbar'],
  ['virtual-list', 'virtual-list'],
];

export function resolveSvelteDemoParent(demoSlug: string, knownSlugs: Set<string>): string {
  if (knownSlugs.has(demoSlug)) return demoSlug;
  for (const [prefix, target] of SVELTE_DEMO_PREFIX_MAP) {
    if (demoSlug === prefix || demoSlug.startsWith(prefix)) {
      if (knownSlugs.has(target)) return target;
    }
  }
  const first = demoSlug.split('-')[0];
  if (knownSlugs.has(first)) return first;
  return 'general';
}
