export const DIR_TO_DOC_SLUG: Record<string, string | null> = {
  actions: 'action-sheet',
  card: 'cards',
  chip: 'chips',
  fab: 'floating-action-button',
  icon: 'icons',
  input: 'inputs',
  list: 'list-view',
  range: 'range-slider',
  sheet: 'sheet-modal',
  sortable: 'sortable-list',
  toolbar: 'toolbar-tabbar',
  'touch-highlight': 'active-state',
  modal: null,
};

export const DOC_SLUG_TO_DIR: Record<string, string> = Object.fromEntries(
  Object.entries(DIR_TO_DOC_SLUG)
    .filter(([, docSlug]) => docSlug !== null)
    .map(([dir, docSlug]) => [docSlug as string, dir]),
);

export const PATTERN_COMPONENTS: {
  slug: string;
  name: string;
  parentSlug: string;
  summary: string;
}[] = [
  {
    slug: 'segmented',
    name: 'Segmented',
    parentSlug: 'button',
    summary: 'Segmented control (button group) for switching views or options.',
  },
  {
    slug: 'list-button',
    name: 'List Button',
    parentSlug: 'list-view',
    summary: 'Action button styled as a full-width list item.',
  },
  {
    slug: 'menu-list',
    name: 'Menu List',
    parentSlug: 'list-view',
    summary: 'Navigation menu list with active/selected item highlighting.',
  },
];

export function dirToComponentSlug(dirName: string): string {
  const mapped = DIR_TO_DOC_SLUG[dirName];
  if (mapped === null) return dirName;
  return mapped || dirName;
}

export function componentSlugToDir(slug: string): string {
  return DOC_SLUG_TO_DIR[slug] || slug;
}

const DEMO_PREFIX_MAP: [string, string][] = [
  ['cards-', 'cards'],
  ['data-table-', 'data-table'],
  ['fab-', 'floating-action-button'],
  ['form-', 'form'],
  ['list-button', 'list-button'],
  ['list-index', 'list-index'],
  ['list-', 'list-view'],
  ['menu-list', 'menu-list'],
  ['pull-to-refresh', 'pull-to-refresh'],
  ['range-', 'range-slider'],
  ['sheet-modal', 'sheet-modal'],
  ['smart-select', 'smart-select'],
  ['sortable-', 'sortable-list'],
  ['tabbar', 'toolbar-tabbar'],
  ['toolbar-', 'toolbar-tabbar'],
  ['tabs-', 'tabs'],
  ['calendar', 'calendar'],
  ['color-picker', 'color-picker'],
  ['color-themes', 'general'],
  ['infinite-scroll', 'infinite-scroll'],
  ['login-screen', 'login-screen'],
  ['photo-browser', 'photo-browser'],
  ['text-editor', 'text-editor'],
  ['virtual-list', 'virtual-list'],
  ['action-sheet', 'action-sheet'],
  ['area-chart', 'area-chart'],
  ['pie-chart', 'pie-chart'],
  ['contacts-list', 'contacts-list'],
  ['content-block', 'block'],
  ['buttons', 'button'],
  ['inputs', 'inputs'],
  ['chips', 'chips'],
  ['cards', 'cards'],
  ['icons', 'icons'],
  ['subnavbar', 'subnavbar'],
  ['navbar', 'navbar'],
  ['searchbar', 'searchbar'],
  ['page-', 'page'],
  ['view-', 'view'],
  ['panel', 'panel'],
  ['popup', 'popup'],
  ['popover', 'popover'],
  ['dialog', 'dialog'],
  ['toast', 'toast'],
  ['toggle', 'toggle'],
  ['tooltip', 'tooltip'],
  ['treeview', 'treeview'],
  ['timeline', 'timeline'],
  ['swiper', 'swiper'],
  ['swipeout', 'swipeout'],
  ['stepper', 'stepper'],
  ['skeleton', 'skeleton'],
  ['segmented', 'segmented'],
  ['radio', 'radio'],
  ['checkbox', 'checkbox'],
  ['progressbar', 'progressbar'],
  ['preloader', 'preloader'],
  ['picker', 'picker'],
  ['notification', 'notification'],
  ['messages', 'messages'],
  ['messagebar', 'messagebar'],
  ['grid', 'grid'],
  ['gauge', 'gauge'],
  ['breadcrumbs', 'breadcrumbs'],
  ['badge', 'badge'],
  ['autocomplete', 'autocomplete'],
  ['accordion', 'accordion'],
];

export function resolveDemoParentSlug(demoSlug: string, knownComponentSlugs: Set<string>): string {
  if (knownComponentSlugs.has(demoSlug)) return demoSlug;
  for (const [prefix, target] of DEMO_PREFIX_MAP) {
    if (demoSlug === prefix || demoSlug.startsWith(prefix)) {
      if (knownComponentSlugs.has(target) || target === 'general') return target;
    }
  }
  const firstPart = demoSlug.split('-')[0];
  if (knownComponentSlugs.has(firstPart)) return firstPart;
  return 'general';
}
