import type { AliasEntry } from './types.ts';

export const UI_ALIASES: AliasEntry[] = [
  { alias: 'bottom sheet', targets: ['sheet-modal'], note: 'Mobile bottom drawer/sheet' },
  { alias: 'drawer bawah', targets: ['sheet-modal'], note: 'Indonesian: bottom sheet' },
  { alias: 'sheet', targets: ['sheet-modal'], note: 'Sheet Modal' },
  { alias: 'drawer', targets: ['panel', 'sheet-modal'], note: 'Side navigation drawer or bottom sheet' },
  { alias: 'sidebar', targets: ['panel'], note: 'Side Panel (left/right)' },
  { alias: 'sidenav', targets: ['panel'], note: 'Side Panel' },
  { alias: 'modal', targets: ['popup', 'dialog', 'sheet-modal', 'action-sheet'], note: 'Overlay modals' },
  { alias: 'alert', targets: ['dialog'], note: 'Alert/Confirm/Prompt dialog' },
  { alias: 'confirm', targets: ['dialog'], note: 'Confirmation dialog' },
  { alias: 'prompt', targets: ['dialog'], note: 'Prompt input dialog' },
  { alias: 'dropdown', targets: ['smart-select', 'popover', 'picker', 'autocomplete'], note: 'Selection overlays' },
  { alias: 'select', targets: ['smart-select', 'picker'], note: 'Smart Select or Picker' },
  { alias: 'combobox', targets: ['autocomplete', 'smart-select'], note: 'Searchable select' },
  { alias: 'snackbar', targets: ['toast'], note: 'Transient toast message' },
  { alias: 'banner', targets: ['notification'], note: 'Push-style top notification' },
  { alias: 'spinner', targets: ['preloader', 'skeleton'], note: 'Loading indicator' },
  { alias: 'loading', targets: ['preloader', 'skeleton', 'progressbar'], note: 'Loading states' },
  { alias: 'loader', targets: ['preloader', 'skeleton'], note: 'Preloader / Skeleton' },
  { alias: 'progress', targets: ['progressbar'], note: 'Linear/infinite progress bar' },
  { alias: 'switch', targets: ['toggle'], note: 'Boolean toggle switch' },
  { alias: 'slider', targets: ['range-slider', 'swiper'], note: 'Range slider or carousel' },
  { alias: 'carousel', targets: ['swiper'], note: 'Touch slider/carousel' },
  { alias: 'slides', targets: ['swiper'], note: 'Swiper slides' },
  { alias: 'tag', targets: ['chips'], note: 'Chip/tag pill' },
  { alias: 'pill', targets: ['chips', 'badge'], note: 'Chip or badge' },
  { alias: 'counter', targets: ['badge'], note: 'Numeric badge' },
  { alias: 'fab', targets: ['floating-action-button'], note: 'Floating Action Button' },
  { alias: 'floating button', targets: ['floating-action-button'], note: 'Floating Action Button' },
  { alias: 'datepicker', targets: ['calendar'], note: 'Calendar / Datepicker' },
  { alias: 'date', targets: ['calendar', 'picker'], note: 'Calendar or Picker' },
  { alias: 'timepicker', targets: ['picker'], note: 'Wheel Picker' },
  { alias: 'wheel', targets: ['picker'], note: 'Wheel Picker' },
  { alias: 'color', targets: ['color-picker'], note: 'Color Picker' },
  { alias: 'lightbox', targets: ['photo-browser'], note: 'Photo Browser / Lightbox' },
  { alias: 'gallery', targets: ['photo-browser', 'swiper'], note: 'Photo Browser' },
  { alias: 'image viewer', targets: ['photo-browser'], note: 'Photo Browser' },
  { alias: 'chat', targets: ['messages', 'messagebar'], note: 'Chat Messages + Messagebar' },
  { alias: 'table', targets: ['data-table'], note: 'Data Table' },
  { alias: 'grid data', targets: ['data-table'], note: 'Data Table' },
  { alias: 'wysiwyg', targets: ['text-editor'], note: 'Rich Text Editor' },
  { alias: 'rich text', targets: ['text-editor'], note: 'Rich Text Editor' },
  { alias: 'editor', targets: ['text-editor'], note: 'Text Editor' },
  { alias: 'collapse', targets: ['accordion'], note: 'Accordion / Collapsible' },
  { alias: 'expandable', targets: ['accordion', 'cards'], note: 'Accordion or Expandable Card' },
  { alias: 'faq', targets: ['accordion'], note: 'Accordion' },
  { alias: 'swipe', targets: ['swipeout', 'swiper'], note: 'Swipeout list actions or Swiper' },
  { alias: 'swipe delete', targets: ['swipeout'], note: 'Swipeout list item' },
  { alias: 'drag', targets: ['sortable-list'], note: 'Sortable drag-and-drop list' },
  { alias: 'reorder', targets: ['sortable-list'], note: 'Sortable List' },
  { alias: 'refresh', targets: ['pull-to-refresh'], note: 'Pull to Refresh' },
  { alias: 'ptr', targets: ['pull-to-refresh'], note: 'Pull to Refresh' },
  { alias: 'pagination', targets: ['infinite-scroll', 'data-table'], note: 'Infinite Scroll or Data Table pagination' },
  { alias: 'load more', targets: ['infinite-scroll'], note: 'Infinite Scroll' },
  { alias: 'tree', targets: ['treeview'], note: 'Treeview' },
  { alias: 'folder', targets: ['treeview'], note: 'Treeview' },
  { alias: 'chart', targets: ['area-chart', 'pie-chart', 'gauge'], note: 'Area Chart, Pie Chart, Gauge' },
  { alias: 'graph', targets: ['area-chart', 'pie-chart'], note: 'Charts' },
  { alias: 'bottom nav', targets: ['toolbar-tabbar', 'tabs'], note: 'Tabbar + Tabs' },
  { alias: 'nav bar', targets: ['navbar', 'toolbar-tabbar'], note: 'Navbar or Tabbar' },
  { alias: 'tab', targets: ['tabs', 'toolbar-tabbar'], note: 'Tabs & Tabbar' },
  { alias: 'header', targets: ['navbar', 'subnavbar'], note: 'Navbar & Subnavbar' },
  { alias: 'topbar', targets: ['navbar'], note: 'Navbar' },
  { alias: 'appbar', targets: ['navbar', 'toolbar-tabbar'], note: 'Navbar / Toolbar' },
  { alias: 'auth', targets: ['login-screen'], note: 'Login Screen' },
  { alias: 'signin', targets: ['login-screen'], note: 'Login Screen' },
  { alias: 'login', targets: ['login-screen', 'inputs'], note: 'Login Screen' },
  { alias: 'search', targets: ['searchbar', 'autocomplete'], note: 'Searchbar' },
  { alias: 'filter', targets: ['searchbar', 'sheet-modal', 'smart-select', 'chips'], note: 'Searchbar / Filter Sheet' },
  { alias: 'button group', targets: ['segmented'], note: 'Segmented Control' },
  { alias: 'number input', targets: ['stepper'], note: 'Stepper' },
  { alias: 'quantity', targets: ['stepper'], note: 'Stepper' },
  { alias: 'shimmer', targets: ['skeleton'], note: 'Skeleton loading placeholder' },
  { alias: 'placeholder', targets: ['skeleton'], note: 'Skeleton' },
  { alias: 'hover', targets: ['tooltip'], note: 'Tooltip' },
  { alias: 'hint', targets: ['tooltip'], note: 'Tooltip' },
  { alias: 'virtual', targets: ['virtual-list'], note: 'Virtual List for huge datasets' },
  { alias: 'big list', targets: ['virtual-list'], note: 'Virtual List' },
  { alias: 'contacts', targets: ['contacts-list', 'list-index'], note: 'Contacts List + List Index' },
  { alias: 'alphabet', targets: ['list-index', 'contacts-list'], note: 'List Index' },
  { alias: 'crumb', targets: ['breadcrumbs'], note: 'Breadcrumbs' },
  { alias: 'textbox', targets: ['inputs'], note: 'Form Inputs' },
  { alias: 'textarea', targets: ['inputs'], note: 'Form Inputs' },
  { alias: 'input', targets: ['inputs'], note: 'Form Inputs' },
  { alias: 'list', targets: ['list-view'], note: 'List View' },
  { alias: 'card', targets: ['cards'], note: 'Cards' },
  { alias: 'menu', targets: ['menu-list', 'action-sheet', 'popover'], note: 'Menu List / Action Sheet / Popover' },
  { alias: 'timeline', targets: ['timeline'], note: 'Timeline' },
  { alias: 'feed', targets: ['timeline', 'cards', 'list-view'], note: 'Timeline / Cards / List' },
  { alias: 'actions', targets: ['action-sheet'], note: 'Action Sheet' },
];

export function expandQueryAliases(query: string): { terms: string[]; matchedTargets: string[]; matchedAliases: AliasEntry[] } {
  const lower = query.toLowerCase().trim();
  const matchedAliases: AliasEntry[] = [];
  const targetSet = new Set<string>();

  for (const entry of UI_ALIASES) {
    if (lower === entry.alias || lower.includes(entry.alias)) {
      matchedAliases.push(entry);
      for (const t of entry.targets) targetSet.add(t);
    }
  }

  const rawWords = lower
    .split(/[^a-z0-9_-]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);

  for (const word of rawWords) {
    for (const entry of UI_ALIASES) {
      if (entry.alias === word && !matchedAliases.includes(entry)) {
        matchedAliases.push(entry);
        for (const t of entry.targets) targetSet.add(t);
      }
    }
  }

  return {
    terms: rawWords,
    matchedTargets: [...targetSet],
    matchedAliases,
  };
}
