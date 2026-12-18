import type { FormFieldSpec, FormSpec, GeneratedArtifact } from '../types.ts';
import { parseFieldsDsl } from '../core/templates.ts';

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

export function renderSveltePage(opts: {
  name: string;
  title: string;
  layout: string;
  back: boolean;
}): GeneratedArtifact {
  const title = opts.title || toTitle(opts.name);
  const backAttr = opts.back ? ' backLink' : '';

  if (opts.layout === 'tabs') {
    const content = `<script>
  import { Page, Navbar, Toolbar, Link, Tabs, Tab, Block } from 'framework7-svelte';
</script>

<Page pageContent={false}>
  <Navbar title="${title}"${backAttr} />
  <Toolbar tabbar bottom>
    <Link tabLink="#tab-${opts.name}-1" tabLinkActive>Overview</Link>
    <Link tabLink="#tab-${opts.name}-2">Details</Link>
  </Toolbar>
  <Tabs>
    <Tab id="tab-${opts.name}-1" class="page-content" tabActive>
      <Block strong inset>
        <p>${title} — Overview tab.</p>
      </Block>
    </Tab>
    <Tab id="tab-${opts.name}-2" class="page-content">
      <Block strong inset>
        <p>${title} — Details tab.</p>
      </Block>
    </Tab>
  </Tabs>
</Page>
`;
    return { relPath: `pages/${opts.name}.svelte`, content, requiredModules: ['tabs'] };
  }

  if (opts.layout === 'searchbar') {
    const content = `<script>
  import { Page, Navbar, Subnavbar, Searchbar, List, ListItem } from 'framework7-svelte';

  let items = $state(['Item 1', 'Item 2', 'Item 3']);
</script>

<Page>
  <Navbar title="${title}"${backAttr}>
    <Subnavbar inner={false}>
      <Searchbar searchContainer=".search-list-${opts.name}" searchIn=".item-title" />
    </Subnavbar>
  </Navbar>
  <List strong inset listDividers class="searchbar-found search-list-${opts.name}">
    {#each items as item}
      <ListItem title={item} />
    {/each}
  </List>
  <List strong inset class="searchbar-not-found">
    <ListItem title="Nothing found" />
  </List>
</Page>
`;
    return { relPath: `pages/${opts.name}.svelte`, content, requiredModules: ['searchbar'] };
  }

  if (opts.layout === 'ptr') {
    const content = `<script>
  import { Page, Navbar, List, ListItem } from 'framework7-svelte';

  let items = $state(['Record 1', 'Record 2', 'Record 3']);

  function onRefresh(done) {
    setTimeout(() => {
      items = [\`Updated \${new Date().toLocaleTimeString()}\`, ...items];
      done();
    }, 400);
  }
</script>

<Page ptr onPtrRefresh={onRefresh}>
  <Navbar title="${title}"${backAttr} />
  <List strong inset listDividers>
    {#each items as item}
      <ListItem title={item} />
    {/each}
  </List>
</Page>
`;
    return { relPath: `pages/${opts.name}.svelte`, content, requiredModules: ['pull-to-refresh', 'preloader'] };
  }

  if (opts.layout === 'infinite') {
    const content = `<script>
  import { Page, Navbar, List, ListItem } from 'framework7-svelte';

  let items = $state(Array.from({ length: 20 }, (_, i) => i + 1));
  let allowInfinite = $state(true);
  let hasMore = $state(true);

  function loadMore() {
    if (!allowInfinite || !hasMore) return;
    allowInfinite = false;
    setTimeout(() => {
      const start = items.length + 1;
      items = [...items, ...Array.from({ length: 10 }, (_, i) => start + i)];
      hasMore = items.length < 100;
      allowInfinite = true;
    }, 300);
  }
</script>

<Page infinite infiniteDistance={50} infinitePreloader={hasMore} onInfinite={loadMore}>
  <Navbar title="${title}"${backAttr} />
  <List strong inset listDividers>
    {#each items as n}
      <ListItem title={\`Item #\${n}\`} />
    {/each}
  </List>
</Page>
`;
    return { relPath: `pages/${opts.name}.svelte`, content, requiredModules: ['infinite-scroll', 'preloader'] };
  }

  if (opts.layout === 'master-detail') {
    const content = `<script>
  import { Page, Navbar, List, ListItem, Block } from 'framework7-svelte';

  let selected = $state('Item A');
</script>

<Page class="page-master-detail">
  <Navbar title="${title}"${backAttr} />
  <div class="grid grid-cols-1 medium-grid-cols-2 grid-gap">
    <div>
      <List strong inset dividersIos linksList>
        <ListItem title="Item A" link="#" onClick={() => (selected = 'Item A')} />
        <ListItem title="Item B" link="#" onClick={() => (selected = 'Item B')} />
      </List>
    </div>
    <div>
      <Block strong inset>
        <p>Selected: <strong>{selected}</strong></p>
      </Block>
    </div>
  </div>
</Page>
`;
    return { relPath: `pages/${opts.name}.svelte`, content, requiredModules: ['grid'] };
  }

  const content = `<script>
  import { Page, Navbar, BlockTitle, Block } from 'framework7-svelte';
</script>

<Page name="${opts.name}">
  <Navbar title="${title}"${backAttr} />
  <BlockTitle>${title}</BlockTitle>
  <Block strong inset>
    <p>${title} page ready.</p>
  </Block>
</Page>
`;
  return { relPath: `pages/${opts.name}.svelte`, content, requiredModules: [] };
}

export function renderSvelteComponent(opts: { name: string; title: string }): GeneratedArtifact {
  const title = opts.title || toTitle(opts.name);
  const content = `<script>
  import { Card } from 'framework7-svelte';

  let { title = '${title}', subtitle = '${title} content' } = $props();
</script>

<Card outlineMd {title} content={subtitle} />
`;
  return { relPath: `components/${opts.name}.svelte`, content, requiredModules: ['card'] };
}

export function renderSvelteSheet(opts: { name: string; title: string; variant: string }): GeneratedArtifact {
  const title = opts.title || toTitle(opts.name);
  const isPush = opts.variant === 'push';
  const isSwipe = opts.variant === 'swipe' || opts.variant === 'swipe-step';
  const content = `<script>
  import { Sheet, Toolbar, Link, BlockTitle, Block } from 'framework7-svelte';

  let { opened = $bindable(false), children } = $props();
</script>

<Sheet
  id="sheet-${opts.name}"
  bind:opened
  push={${isPush}}
  swipeToClose={${isSwipe}}
  swipeToStep={${opts.variant === 'swipe-step'}}
>
  <Toolbar>
    <div class="left"></div>
    <div class="right">
      <Link sheetClose>Done</Link>
    </div>
  </Toolbar>
  <div class="page-content">
    ${opts.variant === 'swipe-step' ? '<div class="sheet-modal-swipe-step">' : ''}
    <BlockTitle large>${title}</BlockTitle>
    <Block>
      {#if children}
        {@render children()}
      {:else}
        <p>Configure options for ${title}.</p>
      {/if}
    </Block>
    ${opts.variant === 'swipe-step' ? '</div>' : ''}
  </div>
</Sheet>
`;
  return { relPath: `components/${opts.name}.svelte`, content, requiredModules: ['sheet'] };
}

export function renderSveltePopup(opts: { name: string; title: string; variant: string }): GeneratedArtifact {
  const title = opts.title || toTitle(opts.name);
  const content = `<script>
  import { Popup, View, Page, Navbar, NavRight, Link, Block } from 'framework7-svelte';

  let { opened = $bindable(false), children } = $props();
</script>

<Popup
  id="popup-${opts.name}"
  bind:opened
  push={${opts.variant === 'push'}}
  swipeToClose={${opts.variant === 'swipe'}}
>
  <View>
    <Page>
      <Navbar title="${title}">
        <NavRight>
          <Link popupClose>Close</Link>
        </NavRight>
      </Navbar>
      <Block strong inset>
        {#if children}
          {@render children()}
        {:else}
          <p>${title} popup content.</p>
        {/if}
      </Block>
    </Page>
  </View>
</Popup>
`;
  return { relPath: `components/${opts.name}.svelte`, content, requiredModules: ['popup'] };
}

export function renderSvelteDialog(opts: { name: string }): GeneratedArtifact {
  const pascal = toPascal(opts.name);
  const content = `import { f7 } from 'framework7-svelte';

export function show${pascal}Alert(message, title = '${toTitle(opts.name)}') {
  return f7.dialog.alert(message, title);
}

export function show${pascal}Confirm(message, title = 'Confirm') {
  return new Promise((resolve) => {
    f7.dialog.confirm(
      message,
      title,
      () => resolve(true),
      () => resolve(false),
    );
  });
}

export function show${pascal}Prompt(message, title = 'Input') {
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

export function renderSvelteActions(opts: { name: string; variant: string }): GeneratedArtifact {
  const isGrid = opts.variant === 'grid';
  const content = `<script>
  import { Actions, ActionsGroup, ActionsLabel, ActionsButton } from 'framework7-svelte';

  let { opened = $bindable(false), onPrimary = undefined } = $props();
</script>

<Actions id="actions-${opts.name}" bind:opened grid={${isGrid}}>
  <ActionsGroup>
    <ActionsLabel>${toTitle(opts.name)}</ActionsLabel>
    <ActionsButton strong onClick={() => onPrimary?.()}>Primary Action</ActionsButton>
  </ActionsGroup>
  <ActionsGroup>
    <ActionsButton color="red">Cancel</ActionsButton>
  </ActionsGroup>
</Actions>
`;
  return { relPath: `components/${opts.name}.svelte`, content, requiredModules: ['actions'] };
}

export function renderSveltePopover(opts: { name: string }): GeneratedArtifact {
  const content = `<script>
  import { Popover, List, ListButton } from 'framework7-svelte';

  let { opened = $bindable(false), targetEl = undefined } = $props();
</script>

<Popover id="popover-${opts.name}" bind:opened {targetEl}>
  <List>
    <ListButton title="Option 1" popoverClose />
    <ListButton title="Option 2" popoverClose />
  </List>
</Popover>
`;
  return { relPath: `components/${opts.name}.svelte`, content, requiredModules: ['popover'] };
}

function renderSvelteFieldItem(f: FormFieldSpec): string {
  const camel = toCamel(f.name);
  const req = f.required ? ' required validate' : '';
  const ph = f.placeholder || `Enter ${f.label}`;
  if (f.type === 'toggle') {
    return `  <ListItem title="${f.label}">
    {#snippet after()}
      <Toggle bind:checked={values.${camel}} />
    {/snippet}
  </ListItem>`;
  }
  if (f.type === 'checkbox') {
    return `  <ListItem checkbox title="${f.label}" name="${f.name}" bind:checked={values.${camel}} />`;
  }
  if (f.type === 'smart-select') {
    const opts = (f.options && f.options.length ? f.options : ['Option A', 'Option B'])
      .map((o) => `      <option value="${o}">${o}</option>`)
      .join('\n');
    return `  <ListItem title="${f.label}" smartSelect smartSelectParams={{ openIn: 'sheet' }}>
    <select name="${f.name}" bind:value={values.${camel}}>
${opts}
    </select>
  </ListItem>`;
  }
  if (f.type === 'stepper') {
    return `  <ListItem title="${f.label}">
    {#snippet after()}
      <Stepper min={${f.min ?? 0}} max={${f.max ?? 99}} step={${f.step ?? 1}} bind:value={values.${camel}} />
    {/snippet}
  </ListItem>`;
  }
  if (f.type === 'range') {
    return `  <ListItem title="${f.label}">
    {#snippet after()}
      <div style="width: 160px;">
        <Range min={${f.min ?? 0}} max={${f.max ?? 100}} step={${f.step ?? 1}} label bind:value={values.${camel}} />
      </div>
    {/snippet}
  </ListItem>`;
  }
  if (f.type === 'select') {
    const opts = (f.options && f.options.length ? f.options : ['Option A', 'Option B'])
      .map((o) => `    <option value="${o}">${o}</option>`)
      .join('\n');
    return `  <ListInput label="${f.label}" type="select" bind:value={values.${camel}}${req}>
${opts}
  </ListInput>`;
  }
  if (f.type === 'calendar') {
    return `  <ListInput label="${f.label}" type="datepicker" placeholder="${ph}" readonly bind:value={values.${camel}}${req} />`;
  }
  return `  <ListInput label="${f.label}" type="${f.type}" placeholder="${ph}" clearButton bind:value={values.${camel}}${req} />`;
}

export function renderSvelteForm(spec: FormSpec): GeneratedArtifact {
  const title = spec.title || toTitle(spec.name);
  const imports = new Set<string>(['List', 'Button', 'Block']);
  const requiredModules = new Set<string>(['input', 'form']);

  for (const f of spec.fields) {
    if (f.type === 'toggle') {
      imports.add('ListItem');
      imports.add('Toggle');
      requiredModules.add('toggle');
    } else if (f.type === 'checkbox') {
      imports.add('ListItem');
      requiredModules.add('checkbox');
    } else if (f.type === 'smart-select') {
      imports.add('ListItem');
      requiredModules.add('smart-select');
    } else if (f.type === 'stepper') {
      imports.add('ListItem');
      imports.add('Stepper');
      requiredModules.add('stepper');
    } else if (f.type === 'range') {
      imports.add('ListItem');
      imports.add('Range');
      requiredModules.add('range');
    } else {
      imports.add('ListInput');
      if (f.type === 'calendar') requiredModules.add('calendar');
    }
  }

  const initialEntries = spec.fields
    .map((f) => {
      const k = toCamel(f.name);
      if (f.type === 'toggle' || f.type === 'checkbox') return `    ${k}: false,`;
      if (f.type === 'stepper' || f.type === 'range') return `    ${k}: ${f.min ?? 1},`;
      if (f.type === 'calendar') return `    ${k}: [],`;
      if (f.type === 'select' || f.type === 'smart-select') {
        const firstOpt = f.options?.[0] ?? 'Option A';
        return `    ${k}: '${firstOpt}',`;
      }
      return `    ${k}: '',`;
    })
    .join('\n');

  const items = spec.fields.map(renderSvelteFieldItem).join('\n');

  const content = `<script>
  import { ${[...imports].sort().join(', ')} } from 'framework7-svelte';

  let { onSubmit = undefined } = $props();

  let values = $state({
${initialEntries}
  });

  function handleSubmit(e) {
    e.preventDefault();
    onSubmit?.({ ...values });
  }
</script>

<List form strongIos dividersIos insetMd id="form-${spec.name}" onSubmit={handleSubmit}>
${items}
  <Block>
    <Button type="submit" fill large>${spec.submitLabel || `Save ${title}`}</Button>
  </Block>
</List>
`;

  return {
    relPath: `components/${spec.name}-form.svelte`,
    content,
    requiredModules: [...requiredModules],
  };
}

export function renderSvelteList(opts: { name: string; title: string; variant: string }): GeneratedArtifact {
  const title = opts.title || toTitle(opts.name);
  const mods: string[] = [];

  if (opts.variant === 'swipeout') {
    mods.push('swipeout');
    return {
      relPath: `components/${opts.name}-list.svelte`,
      requiredModules: mods,
      content: `<script>
  import { List, ListItem, SwipeoutActions, SwipeoutButton } from 'framework7-svelte';

  let { items = [{ id: 1, title: 'Item 1' }, { id: 2, title: 'Item 2' }] } = $props();
</script>

<List strong inset dividersIos>
  {#each items as item (item.id)}
    <ListItem swipeout title={item.title}>
      <SwipeoutActions right>
        <SwipeoutButton delete>Delete</SwipeoutButton>
      </SwipeoutActions>
    </ListItem>
  {/each}
</List>
`,
    };
  }

  if (opts.variant === 'accordion') {
    mods.push('accordion');
    return {
      relPath: `components/${opts.name}-list.svelte`,
      requiredModules: mods,
      content: `<script>
  import { List, ListItem, AccordionContent, Block } from 'framework7-svelte';
</script>

<List strong inset dividersIos accordionList>
  <ListItem accordionItem title="${title} Group">
    <AccordionContent>
      <Block><p>Accordion content.</p></Block>
    </AccordionContent>
  </ListItem>
</List>
`,
    };
  }

  if (opts.variant === 'sortable') {
    mods.push('sortable');
    return {
      relPath: `components/${opts.name}-list.svelte`,
      requiredModules: mods,
      content: `<script>
  import { List, ListItem } from 'framework7-svelte';
</script>

<List strong inset dividersIos sortable sortableEnabled>
  <ListItem title="Sortable Item 1" />
  <ListItem title="Sortable Item 2" />
</List>
`,
    };
  }

  if (opts.variant === 'contacts') {
    mods.push('contacts-list');
    return {
      relPath: `components/${opts.name}-list.svelte`,
      requiredModules: mods,
      content: `<script>
  import { List, ListGroup, ListItem } from 'framework7-svelte';
</script>

<List strong inset dividersIos contactsList>
  <ListGroup>
    <ListItem title="A" groupTitle />
    <ListItem title="Aaron" />
  </ListGroup>
</List>
`,
    };
  }

  if (opts.variant === 'virtual') {
    mods.push('virtual-list');
    return {
      relPath: `components/${opts.name}-list.svelte`,
      requiredModules: mods,
      content: `<script>
  import { List, ListItem } from 'framework7-svelte';

  let { items = [{ title: 'Item 1' }, { title: 'Item 2' }] } = $props();
  let vlData = $state({ items: [] });
</script>

<List
  strong
  inset
  dividersIos
  virtualList
  virtualListParams={{
    items,
    renderExternal: (_vl, data) => {
      vlData = data;
    },
    height: 44,
  }}
>
  <ul>
    {#each vlData.items as item}
      <ListItem title={item.title} style={\`top: \${vlData.topPosition}px\`} />
    {/each}
  </ul>
</List>
`,
    };
  }

  if (opts.variant === 'cards') {
    mods.push('card');
    return {
      relPath: `components/${opts.name}-list.svelte`,
      requiredModules: mods,
      content: `<script>
  import { Card, CardHeader, CardContent, List, ListItem } from 'framework7-svelte';
</script>

<Card outlineMd>
  <CardHeader>${title}</CardHeader>
  <CardContent padding={false}>
    <List linksList dividersIos>
      <ListItem title="Item 1" link="#" />
      <ListItem title="Item 2" link="#" />
    </List>
  </CardContent>
</Card>
`,
    };
  }

  const isMedia = opts.variant === 'media';
  const isSimple = opts.variant === 'simple';
  return {
    relPath: `components/${opts.name}-list.svelte`,
    requiredModules: mods,
    content: `<script>
  import { List, ListItem } from 'framework7-svelte';
</script>

<List strong inset dividersIos${isMedia ? ' mediaList' : ''}${isSimple ? ' simpleList' : ''}>
  <ListItem
    title="${title} Item"
    ${isMedia ? 'subtitle="Subtitle" text="Summary text" ' : ''}badge="1"
    ${isSimple ? '' : 'link="#"'}
  />
</List>
`,
  };
}

export function renderSvelteStore(opts: { name: string }): GeneratedArtifact {
  const camel = toCamel(opts.name);
  const content = `import { createStore } from 'framework7';

export const ${camel}Store = createStore({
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

export default ${camel}Store;
`;
  return { relPath: `js/${opts.name}-store.js`, content, requiredModules: [] };
}

export function renderSvelteCrud(opts: { resource: string; fields: FormFieldSpec[] }): GeneratedArtifact[] {
  const res = opts.resource;
  const title = toTitle(res);
  const listPage = renderSveltePage({ name: `${res}-list`, title: `${title}s`, layout: 'searchbar', back: true });
  const detailPage = renderSveltePage({ name: `${res}-detail`, title: `${title} Detail`, layout: 'standard', back: true });
  const formArtifact = renderSvelteForm({
    name: res,
    title,
    fields: opts.fields.length ? opts.fields : parseFieldsDsl('name:text:required'),
  });
  formArtifact.relPath = `components/${res}-form-sheet.svelte`;
  const storeArtifact = renderSvelteStore({ name: res });
  return [listPage, detailPage, formArtifact, storeArtifact];
}
