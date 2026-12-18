import type { ProjectConfig } from '../../core/types.ts';
import type { FormFieldSpec, FormSpec, GeneratedArtifact } from '../types.ts';

function toTitle(kebab: string): string {
  return kebab
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

function toCamel(kebab: string): string {
  const parts = kebab.split(/[-_]/).filter(Boolean);
  return parts
    .map((p, idx) => (idx === 0 ? p.toLowerCase() : p[0].toUpperCase() + p.slice(1).toLowerCase()))
    .join('');
}

function toPascal(kebab: string): string {
  return kebab
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join('');
}

function extForStyle(style: ProjectConfig['style']): string {
  if (style === 'f7.html') return '.f7.html';
  if (style === 'plain') return '.html';
  return '.f7';
}

function wrapComponent(style: ProjectConfig['style'], templateBody: string, scriptBody = ''): string {
  if (style === 'plain') {
    return `${templateBody.trimEnd()}\n${scriptBody ? `<script>\n${scriptBody.trimEnd()}\n</script>\n` : ''}`;
  }
  const indentedTemplate = templateBody
    .trimEnd()
    .split('\n')
    .map((l) => (l ? `  ${l}` : ''))
    .join('\n');
  const scriptBlock = scriptBody
    ? `\n<script>\n  export default (props, { $f7, $on, $onBeforeUnmount, $update, $store }) => {\n${scriptBody
        .trimEnd()
        .split('\n')
        .map((l) => (l ? `    ${l}` : ''))
        .join('\n')}\n    return $render;\n  };\n</script>\n`
    : `\n<script>\n  export default () => {\n    return $render;\n  };\n</script>\n`;
  return `<template>\n${indentedTemplate}\n</template>${scriptBlock}`;
}

function navbarMarkup(title: string, back: boolean, style: ProjectConfig['style']): string {
  const backMarkup = back
    ? `<div class="left">\n      <a class="link back">\n        <i class="icon icon-back"></i>\n        <span class="if-not-md">Back</span>\n      </a>\n    </div>\n    `
    : '';
  return `<div class="navbar">\n  <div class="navbar-bg"></div>\n  <div class="navbar-inner sliding">\n    ${backMarkup}<div class="title">${title}</div>\n  </div>\n</div>`;
}

export function renderCorePage(opts: {
  name: string;
  title: string;
  layout: string;
  back: boolean;
  style: ProjectConfig['style'];
}): GeneratedArtifact {
  const title = opts.title || toTitle(opts.name);
  const ext = extForStyle(opts.style);
  const nav = navbarMarkup(title, opts.back, opts.style);

  if (opts.layout === 'tabs') {
    const tpl = `<div class="page">
  ${nav}
  <div class="toolbar toolbar-bottom tabbar">
    <div class="toolbar-inner">
      <a href="#tab-${opts.name}-1" class="tab-link tab-link-active">Overview</a>
      <a href="#tab-${opts.name}-2" class="tab-link">Details</a>
    </div>
  </div>
  <div class="tabs">
    <div id="tab-${opts.name}-1" class="page-content tab tab-active">
      <div class="block block-strong inset">
        <p>${title} — Overview tab.</p>
      </div>
    </div>
    <div id="tab-${opts.name}-2" class="page-content tab">
      <div class="block block-strong inset">
        <p>${title} — Details tab.</p>
      </div>
    </div>
  </div>
</div>`;
    return { relPath: `pages/${opts.name}${ext}`, content: wrapComponent(opts.style, tpl), requiredModules: ['tabs'] };
  }

  if (opts.layout === 'searchbar') {
    const tpl = `<div class="page">
  <div class="navbar">
    <div class="navbar-bg"></div>
    <div class="navbar-inner">
      ${opts.back ? '<div class="left"><a class="link back"><i class="icon icon-back"></i><span class="if-not-md">Back</span></a></div>' : ''}
      <div class="title">${title}</div>
      <div class="subnavbar">
        <form class="searchbar searchbar-init" data-search-container=".search-list-${opts.name}" data-search-in=".item-title">
          <div class="searchbar-inner">
            <div class="searchbar-input-wrap">
              <input type="search" placeholder="Search" />
              <i class="searchbar-icon"></i>
              <span class="input-clear-button"></span>
            </div>
            <span class="searchbar-disable-button">Cancel</span>
          </div>
        </form>
      </div>
    </div>
  </div>
  <div class="page-content">
    <div class="searchbar-backdrop"></div>
    <div class="list list-strong inset searchbar-found search-list-${opts.name}">
      <ul>
        <li class="item-content"><div class="item-inner"><div class="item-title">Item 1</div></div></li>
        <li class="item-content"><div class="item-inner"><div class="item-title">Item 2</div></div></li>
      </ul>
    </div>
    <div class="block searchbar-not-found">
      <div class="block-inner">Nothing found</div>
    </div>
  </div>
</div>`;
    return { relPath: `pages/${opts.name}${ext}`, content: wrapComponent(opts.style, tpl), requiredModules: ['searchbar'] };
  }

  if (opts.layout === 'ptr') {
    const tpl = `<div class="page">
  ${nav}
  <div class="page-content ptr-content" @ptr:refresh=\${onRefresh}>
    <div class="ptr-preloader">
      <div class="preloader"></div>
      <div class="ptr-arrow"></div>
    </div>
    <div class="list list-strong inset">
      <ul>
        \${items.map((item) => $h\`
          <li class="item-content">
            <div class="item-inner"><div class="item-title">\${item}</div></div>
          </li>
        \`)}
      </ul>
    </div>
  </div>
</div>`;
    const script = `let items = ['Record 1', 'Record 2', 'Record 3'];
const onRefresh = (e, done) => {
  setTimeout(() => {
    items = ['Updated ' + new Date().toLocaleTimeString(), ...items];
    $update();
    done();
  }, 400);
};`;
    return {
      relPath: `pages/${opts.name}${ext}`,
      content: wrapComponent(opts.style, tpl, script),
      requiredModules: ['pull-to-refresh', 'preloader'],
    };
  }

  if (opts.layout === 'infinite') {
    const tpl = `<div class="page">
  ${nav}
  <div class="page-content infinite-scroll-content" @infinite=\${loadMore}>
    <div class="list list-strong inset">
      <ul>
        \${items.map((n) => $h\`
          <li class="item-content"><div class="item-inner"><div class="item-title">Item #\${n}</div></div></li>
        \`)}
      </ul>
    </div>
    \${hasMore && $h\`<div class="preloader infinite-scroll-preloader"></div>\`}
  </div>
</div>`;
    const script = `let allowInfinite = true;
let hasMore = true;
let items = Array.from({ length: 20 }, (_, i) => i + 1);
const loadMore = () => {
  if (!allowInfinite || !hasMore) return;
  allowInfinite = false;
  setTimeout(() => {
    const nextStart = items.length + 1;
    items = [...items, ...Array.from({ length: 10 }, (_, i) => nextStart + i)];
    hasMore = items.length < 100;
    allowInfinite = true;
    $update();
  }, 300);
};`;
    return {
      relPath: `pages/${opts.name}${ext}`,
      content: wrapComponent(opts.style, tpl, script),
      requiredModules: ['infinite-scroll', 'preloader'],
    };
  }

  if (opts.layout === 'master-detail') {
    const tpl = `<div class="page page-master-detail">
  ${nav}
  <div class="page-content">
    <div class="grid grid-cols-1 medium-grid-cols-2 grid-gap">
      <div>
        <div class="list links-list list-strong list-dividers-ios inset">
          <ul>
            <li><a href="#" @click=\${() => selectItem('Item A')}>Item A</a></li>
            <li><a href="#" @click=\${() => selectItem('Item B')}>Item B</a></li>
          </ul>
        </div>
      </div>
      <div>
        <div class="block block-strong inset">
          <p>Selected: <strong>\${selected}</strong></p>
        </div>
      </div>
    </div>
  </div>
</div>`;
    const script = `let selected = 'Item A';
const selectItem = (name) => {
  selected = name;
  $update();
};`;
    return { relPath: `pages/${opts.name}${ext}`, content: wrapComponent(opts.style, tpl, script), requiredModules: ['grid'] };
  }

  const tpl = `<div class="page" data-name="${opts.name}">
  ${nav}
  <div class="page-content">
    <div class="block-title">${title}</div>
    <div class="block block-strong inset">
      <p>${title} page ready.</p>
    </div>
  </div>
</div>`;
  return { relPath: `pages/${opts.name}${ext}`, content: wrapComponent(opts.style, tpl), requiredModules: [] };
}

export function renderCoreComponent(opts: { name: string; title: string; style: ProjectConfig['style'] }): GeneratedArtifact {
  const title = opts.title || toTitle(opts.name);
  const ext = extForStyle(opts.style);
  const tpl = `<div class="card card-outline-md">
  <div class="card-header">${title}</div>
  <div class="card-content card-content-padding">
    <p>\${props.subtitle || '${title} content'}</p>
  </div>
</div>`;
  return { relPath: `components/${opts.name}${ext}`, content: wrapComponent(opts.style, tpl), requiredModules: ['card'] };
}

export function renderCoreSheet(opts: {
  name: string;
  title: string;
  variant: string;
  style: ProjectConfig['style'];
}): GeneratedArtifact {
  const title = opts.title || toTitle(opts.name);
  const ext = extForStyle(opts.style);
  const sheetId = `sheet-${opts.name}`;
  const pushClass = opts.variant === 'push' ? ' sheet-modal-push' : '';
  const swipeAttr = opts.variant === 'swipe' || opts.variant === 'swipe-step' ? ' data-swipe-to-close="true"' : '';

  const tpl = `<div class="sheet-modal${pushClass}" id="${sheetId}"${swipeAttr}>
  <div class="toolbar">
    <div class="toolbar-inner">
      <div class="left"></div>
      <div class="right">
        <a class="link sheet-close">Done</a>
      </div>
    </div>
  </div>
  <div class="sheet-modal-inner">
    <div class="page-content">
      ${opts.variant === 'swipe-step' ? '<div class="sheet-modal-swipe-step">' : ''}
      <div class="block-title block-title-large">${title}</div>
      <div class="block">
        <p>Configure options for ${title}.</p>
      </div>
      ${opts.variant === 'swipe-step' ? '</div>' : ''}
    </div>
  </div>
</div>`;

  const script = `let sheetInstance = null;
// Bind open${toPascal(opts.name)} to a button @click or expose via component state
const open${toPascal(opts.name)} = () => {
  if (!sheetInstance) {
    sheetInstance = $f7.sheet.create({
      el: '#${sheetId}',
      swipeToClose: ${opts.variant === 'swipe' || opts.variant === 'swipe-step'},
      push: ${opts.variant === 'push'},
    });
  }
  sheetInstance.open();
};
$on('pageBeforeRemove', () => {
  if (sheetInstance) {
    sheetInstance.destroy();
    sheetInstance = null;
  }
});`;

  return {
    relPath: `components/${opts.name}${ext}`,
    content: wrapComponent(opts.style, tpl, script),
    requiredModules: ['sheet'],
  };
}

export function renderCorePopup(opts: {
  name: string;
  title: string;
  variant: string;
  style: ProjectConfig['style'];
}): GeneratedArtifact {
  const title = opts.title || toTitle(opts.name);
  const ext = extForStyle(opts.style);
  const popupId = `popup-${opts.name}`;
  const pushClass = opts.variant === 'push' ? ' popup-push' : '';
  const tpl = `<div class="popup${pushClass}" id="${popupId}">
  <div class="view">
    <div class="page">
      <div class="navbar">
        <div class="navbar-bg"></div>
        <div class="navbar-inner">
          <div class="title">${title}</div>
          <div class="right"><a class="link popup-close">Close</a></div>
        </div>
      </div>
      <div class="page-content">
        <div class="block block-strong inset">
          <p>${title} popup content.</p>
        </div>
      </div>
    </div>
  </div>
</div>`;
  const script = `let popupInstance = null;
// Bind open${toPascal(opts.name)} to a button @click
const open${toPascal(opts.name)} = () => {
  if (!popupInstance) {
    popupInstance = $f7.popup.create({
      el: '#${popupId}',
      push: ${opts.variant === 'push'},
      swipeToClose: ${opts.variant === 'swipe'},
    });
  }
  popupInstance.open();
};
$on('pageBeforeRemove', () => {
  if (popupInstance) {
    popupInstance.destroy();
    popupInstance = null;
  }
});`;
  return {
    relPath: `components/${opts.name}${ext}`,
    content: wrapComponent(opts.style, tpl, script),
    requiredModules: ['popup'],
  };
}

export function renderCoreDialog(opts: { name: string }): GeneratedArtifact {
  const pascal = toPascal(opts.name);
  const content = `/**
 * Framework7 Dialog helpers (${opts.name})
 */
export function show${pascal}Alert(f7, message, title = '${toTitle(opts.name)}') {
  return f7.dialog.alert(message, title);
}

export function show${pascal}Confirm(f7, message, title = 'Confirm') {
  return new Promise((resolve) => {
    f7.dialog.confirm(
      message,
      title,
      () => resolve(true),
      () => resolve(false),
    );
  });
}

export function show${pascal}Prompt(f7, message, title = 'Input') {
  return new Promise((resolve) => {
    f7.dialog.prompt(
      message,
      title,
      (val) => resolve(val),
      () => resolve(null),
    );
  });
}
`;
  return { relPath: `js/${opts.name}-dialog.js`, content, requiredModules: ['dialog'] };
}

export function renderCoreActions(opts: {
  name: string;
  variant: string;
  style: ProjectConfig['style'];
}): GeneratedArtifact {
  const ext = extForStyle(opts.style);
  const pascal = toPascal(opts.name);
  const isGrid = opts.variant === 'grid';
  const tpl = `<div class="actions-modal${isGrid ? ' actions-grid' : ''}" id="actions-${opts.name}">
  <div class="actions-group">
    <div class="actions-label">${toTitle(opts.name)}</div>
    <div class="actions-button actions-close">
      <div class="actions-button-text">Primary Action</div>
    </div>
    <div class="actions-button actions-close color-red">
      <div class="actions-button-text">Cancel</div>
    </div>
  </div>
</div>`;
  const script = `let actionsInstance = null;
// Bind open${pascal} to a button @click
const open${pascal} = () => {
  if (!actionsInstance) {
    actionsInstance = $f7.actions.create({ el: '#actions-${opts.name}', grid: ${isGrid} });
  }
  actionsInstance.open();
};
$on('pageBeforeRemove', () => {
  if (actionsInstance) {
    actionsInstance.destroy();
    actionsInstance = null;
  }
});`;
  return {
    relPath: `components/${opts.name}${ext}`,
    content: wrapComponent(opts.style, tpl, script),
    requiredModules: ['actions'],
  };
}

export function renderCorePopover(opts: { name: string; style: ProjectConfig['style'] }): GeneratedArtifact {
  const ext = extForStyle(opts.style);
  const pascal = toPascal(opts.name);
  const tpl = `<div class="popover" id="popover-${opts.name}">
  <div class="popover-inner">
    <div class="list">
      <ul>
        <li><a class="list-button item-link popover-close" href="#">Option 1</a></li>
        <li><a class="list-button item-link popover-close" href="#">Option 2</a></li>
      </ul>
    </div>
  </div>
</div>`;
  const script = `let popoverInstance = null;
// Bind open${pascal}(e.target) to a button @click
const open${pascal} = (targetEl) => {
  if (!popoverInstance) {
    popoverInstance = $f7.popover.create({ el: '#popover-${opts.name}' });
  }
  popoverInstance.open(targetEl);
};
$on('pageBeforeRemove', () => {
  if (popoverInstance) {
    popoverInstance.destroy();
    popoverInstance = null;
  }
});`;
  return {
    relPath: `components/${opts.name}${ext}`,
    content: wrapComponent(opts.style, tpl, script),
    requiredModules: ['popover'],
  };
}

export function parseFieldsDsl(dsl: string): FormFieldSpec[] {
  return dsl
    .split(',')
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [rawName, rawType = 'text', rawFlag] = chunk.split(':').map((s) => s.trim());
      return {
        name: rawName,
        label: toTitle(rawName),
        type: rawType as FormFieldSpec['type'],
        required: rawFlag === 'required',
      };
    });
}

function renderFieldItem(f: FormFieldSpec): string {
  const reqAttr = f.required ? ' required validate' : '';
  const ph = f.placeholder || `Enter ${f.label}`;
  if (f.type === 'toggle') {
    return `<li>
      <div class="item-content">
        <div class="item-inner">
          <div class="item-title">${f.label}</div>
          <div class="item-after">
            <label class="toggle toggle-init">
              <input type="checkbox" name="${f.name}" />
              <span class="toggle-icon"></span>
            </label>
          </div>
        </div>
      </div>
    </li>`;
  }
  if (f.type === 'checkbox') {
    return `<li>
      <label class="item-checkbox item-content">
        <input type="checkbox" name="${f.name}" />
        <i class="icon icon-checkbox"></i>
        <div class="item-inner"><div class="item-title">${f.label}</div></div>
      </label>
    </li>`;
  }
  if (f.type === 'smart-select') {
    const opts = (f.options && f.options.length ? f.options : ['Option A', 'Option B'])
      .map((o) => `<option value="${o}">${o}</option>`)
      .join('\n          ');
    return `<li>
      <a class="item-link smart-select smart-select-init" data-open-in="sheet">
        <select name="${f.name}">
          ${opts}
        </select>
        <div class="item-content">
          <div class="item-inner">
            <div class="item-title">${f.label}</div>
          </div>
        </div>
      </a>
    </li>`;
  }
  if (f.type === 'stepper') {
    return `<li>
      <div class="item-content">
        <div class="item-inner">
          <div class="item-title">${f.label}</div>
          <div class="item-after">
            <div class="stepper stepper-init" data-min="${f.min ?? 0}" data-max="${f.max ?? 99}" data-step="${f.step ?? 1}">
              <div class="stepper-button-minus"></div>
              <div class="stepper-input-wrap"><input type="text" name="${f.name}" value="${f.min ?? 1}" readonly /></div>
              <div class="stepper-button-plus"></div>
            </div>
          </div>
        </div>
      </div>
    </li>`;
  }
  if (f.type === 'range') {
    return `<li>
      <div class="item-content">
        <div class="item-inner">
          <div class="item-title">${f.label}</div>
          <div class="item-after" style="width: 55%;">
            <div class="range-slider range-slider-init" data-min="${f.min ?? 0}" data-max="${f.max ?? 100}" data-step="${f.step ?? 1}" data-label="true">
              <input type="range" name="${f.name}" min="${f.min ?? 0}" max="${f.max ?? 100}" value="${f.min ?? 50}" />
            </div>
          </div>
        </div>
      </div>
    </li>`;
  }
  if (f.type === 'textarea') {
    return `<li class="item-content item-input">
      <div class="item-inner">
        <div class="item-title item-label">${f.label}</div>
        <div class="item-input-wrap">
          <textarea name="${f.name}" placeholder="${ph}"${reqAttr}></textarea>
        </div>
      </div>
    </li>`;
  }
  const inputType = f.type === 'calendar' ? 'text' : f.type === 'select' ? 'select' : f.type;
  if (inputType === 'select') {
    const opts = (f.options && f.options.length ? f.options : ['Option A', 'Option B'])
      .map((o) => `<option value="${o}">${o}</option>`)
      .join('');
    return `<li class="item-content item-input">
      <div class="item-inner">
        <div class="item-title item-label">${f.label}</div>
        <div class="item-input-wrap input-dropdown-wrap">
          <select name="${f.name}">${opts}</select>
        </div>
      </div>
    </li>`;
  }
  return `<li class="item-content item-input">
      <div class="item-inner">
        <div class="item-title item-label">${f.label}</div>
        <div class="item-input-wrap">
          <input type="${inputType}" name="${f.name}" placeholder="${ph}"${f.type === 'calendar' ? ' readonly id="cal-' + f.name + '"' : ''}${reqAttr} />
          <span class="input-clear-button"></span>
        </div>
      </div>
    </li>`;
}

export function renderCoreForm(spec: FormSpec, style: ProjectConfig['style']): GeneratedArtifact {
  const title = spec.title || toTitle(spec.name);
  const ext = extForStyle(style);
  const requiredModules = new Set<string>(['input', 'form']);
  for (const f of spec.fields) {
    if (f.type === 'smart-select') requiredModules.add('smart-select');
    if (f.type === 'calendar') requiredModules.add('calendar');
    if (f.type === 'toggle') requiredModules.add('toggle');
    if (f.type === 'checkbox') requiredModules.add('checkbox');
    if (f.type === 'stepper') requiredModules.add('stepper');
    if (f.type === 'range') requiredModules.add('range');
  }

  const calendarFields = spec.fields.filter((f) => f.type === 'calendar');
  const itemsHtml = spec.fields.map(renderFieldItem).join('\n    ');
  const tpl = `<form class="list list-strong-ios list-dividers-ios inset-md" id="form-${spec.name}" @submit=\${onSubmit}>
  <ul>
    ${itemsHtml}
  </ul>
  <div class="block">
    <button type="submit" class="button button-fill button-large">${spec.submitLabel || `Save ${title}`}</button>
  </div>
</form>`;

  const calInit = calendarFields
    .map(
      (f) => `const cal_${toCamel(f.name)} = $f7.calendar.create({ inputEl: '#cal-${f.name}' });
$on('pageBeforeRemove', () => cal_${toCamel(f.name)}.destroy());`,
    )
    .join('\n');

  const script = `${calInit ? calInit + '\n' : ''}const onSubmit = (e) => {
  e.preventDefault();
  const data = $f7.form.convertToData('#form-${spec.name}');
  props.onSubmit?.(data);
};`;

  return {
    relPath: `components/${spec.name}-form${ext}`,
    content: wrapComponent(style, tpl, script),
    requiredModules: [...requiredModules],
  };
}

export function renderCoreList(opts: {
  name: string;
  title: string;
  variant: string;
  style: ProjectConfig['style'];
}): GeneratedArtifact {
  const title = opts.title || toTitle(opts.name);
  const ext = extForStyle(opts.style);
  const mods: string[] = [];
  let listBody = '';
  let listScript = '';

  if (opts.variant === 'swipeout') {
    mods.push('swipeout');
    listScript = `const items = props.items || [{ title: 'Item 1' }, { title: 'Item 2' }];`;
    listBody = `<div class="list list-strong inset list-dividers-ios">
  <ul>
    \${items.map((item) => $h\`
      <li class="swipeout">
        <div class="swipeout-content">
          <a href="#" class="item-link item-content">
            <div class="item-inner">
              <div class="item-title">\${item.title}</div>
            </div>
          </a>
        </div>
        <div class="swipeout-actions-right">
          <a href="#" class="swipeout-delete">Delete</a>
        </div>
      </li>
    \`)}
  </ul>
</div>`;
  } else if (opts.variant === 'accordion') {
    mods.push('accordion');
    listBody = `<div class="list list-strong inset list-dividers-ios accordion-list">
  <ul>
    <li class="accordion-item">
      <a class="item-link item-content" href="#">
        <div class="item-inner"><div class="item-title">${title} Group</div></div>
      </a>
      <div class="accordion-item-content">
        <div class="block"><p>Accordion content.</p></div>
      </div>
    </li>
  </ul>
</div>`;
  } else if (opts.variant === 'sortable') {
    mods.push('sortable');
    listBody = `<div class="list list-strong inset list-dividers-ios sortable sortable-enabled">
  <ul>
    <li>
      <div class="item-content">
        <div class="item-inner"><div class="item-title">Sortable Item 1</div></div>
      </div>
      <div class="sortable-handler"></div>
    </li>
  </ul>
</div>`;
  } else if (opts.variant === 'contacts') {
    mods.push('contacts-list');
    listBody = `<div class="list list-strong inset list-dividers-ios contacts-list">
  <div class="list-group">
    <ul>
      <li class="list-group-title">A</li>
      <li>
        <div class="item-content">
          <div class="item-inner"><div class="item-title">Aaron</div></div>
        </div>
      </li>
    </ul>
  </div>
</div>`;
  } else if (opts.variant === 'virtual') {
    mods.push('virtual-list');
    listBody = `<div class="list list-strong inset list-dividers-ios virtual-list">
  <ul></ul>
</div>`;
  } else if (opts.variant === 'cards') {
    mods.push('card');
    listBody = `<div class="card card-outline-md">
  <div class="card-header">${title}</div>
  <div class="card-content">
    <div class="list links-list list-dividers-ios">
      <ul>
        <li><a href="#">Item 1</a></li>
        <li><a href="#">Item 2</a></li>
      </ul>
    </div>
  </div>
</div>`;
  } else {
    const extraClass =
      opts.variant === 'media' ? ' media-list' : opts.variant === 'simple' ? ' simple-list' : '';
    listBody = `<div class="list list-strong inset list-dividers-ios${extraClass}">
  <ul>
    <li>
      <a href="#" class="item-link item-content">
        <div class="item-inner">
          <div class="item-title-row">
            <div class="item-title">${title} Item</div>
            <div class="item-after"><span class="badge">1</span></div>
          </div>
          ${opts.variant === 'media' ? '<div class="item-subtitle">Subtitle</div><div class="item-text">Summary text</div>' : ''}
        </div>
      </a>
    </li>
  </ul>
</div>`;
  }

  return {
    relPath: `components/${opts.name}-list${ext}`,
    content: wrapComponent(opts.style, listBody, listScript),
    requiredModules: mods,
  };
}

export function renderCoreStore(opts: { name: string }): GeneratedArtifact {
  const content = `import { createStore } from 'framework7';

export const ${toCamel(opts.name)}Store = createStore({
  state: {
    items: [],
    loading: false,
    error: null,
  },
  getters: {
    items({ state }) {
      return state.items;
    },
    loading({ state }) {
      return state.loading;
    },
  },
  actions: {
    setItems({ state }, items) {
      state.items = items;
    },
    addItem({ state }, item) {
      state.items = [...state.items, item];
    },
    removeItem({ state }, id) {
      state.items = state.items.filter((x) => x.id !== id);
    },
    setLoading({ state }, flag) {
      state.loading = Boolean(flag);
    },
  },
});

export default ${toCamel(opts.name)}Store;
`;
  return { relPath: `js/${opts.name}-store.js`, content, requiredModules: [] };
}

export function renderCoreCrud(opts: {
  resource: string;
  fields: FormFieldSpec[];
  style: ProjectConfig['style'];
}): GeneratedArtifact[] {
  const res = opts.resource;
  const title = toTitle(res);
  const ext = extForStyle(opts.style);

  const listPage = renderCorePage({
    name: `${res}-list`,
    title: `${title}s`,
    layout: 'searchbar',
    back: true,
    style: opts.style,
  });

  const detailPage = renderCorePage({
    name: `${res}-detail`,
    title: `${title} Detail`,
    layout: 'standard',
    back: true,
    style: opts.style,
  });

  const formArtifact = renderCoreForm(
    { name: res, title, style: opts.style, fields: opts.fields.length ? opts.fields : parseFieldsDsl('name:text:required') },
    opts.style,
  );
  formArtifact.relPath = `components/${res}-form-sheet${ext}`;

  const storeArtifact = renderCoreStore({ name: res });

  return [listPage, detailPage, formArtifact, storeArtifact];
}
