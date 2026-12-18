---
name: framework7-svelte
description: >-
  Framework7 Svelte (Svelte 5 runes & snippets) UI discovery, Kitchen Sink scaffolding,
  Artisan-style generators, and static audit skill powered by the f7kit CLI.
  Use whenever creating, modifying, or reviewing Framework7 Svelte 5 UI pages, modals, forms, lists, or CSS variables.
---

# Framework7 Svelte (Svelte 5) UI Skill

**Core Rules:**
1. **Framework7-first:** Never hand-roll UI primitives (`<dialog>`, bare `<button>`, bare `<table>`, bare `<input>`, custom modals/drawers/tabs). Always use built-in `framework7-svelte` components and Svelte Kitchen Sink patterns via `f7kit`.
2. **Svelte 5 only:** Always use `$state`, `$derived`, `$props()`, `$bindable()`, `{#snippet name()}...{/snippet}`, and camelCase event props (`onClick`, `onChange`, `onSubmit`). Never use Svelte 4 syntax (`export let`, `slot="..."`, `on:click`).

## Workflow

1. **Check Passive Index first** (injected into `AGENTS.md` by `f7kit boost`).
2. **Recommend & Search** (`--fw svelte` is auto-detected in `framework7-svelte` projects):
   ```bash
   f7kit recommend "<ui need>" --fw svelte --json
   f7kit search "<query>" --fw svelte --json
   ```
3. **Inspect Official Demo, Wrapper Props & Snippets**:
   ```bash
   f7kit list wrappers --fw svelte --json
   f7kit demo <demo-slug> --fw svelte --json
   f7kit get <component-slug> --fw svelte --section all --json
   f7kit api Sheet.swipeToClose --fw svelte --json
   f7kit vars <component-slug> --fw svelte --json
   f7kit icons --verify <icon1,icon2> --json
   ```
4. **Scaffold with Artisan Generators or Kitchen Sink `add`**:
   - Pages: `f7kit make:page <name> --fw svelte --layout standard|tabs|searchbar|ptr|infinite|master-detail --register-route --json`
   - Overlays: `f7kit make:sheet|popup|dialog|actions|popover <name> --fw svelte --json`
   - Forms & Lists: `f7kit make:form <name> --fw svelte --fields "name:text:required,role:smart-select,active:toggle" --json`, `f7kit make:list <name> --fw svelte --variant media|swipeout|accordion|sortable|contacts|virtual|cards --json`
   - Compound CRUD: `f7kit make:crud <resource> --fw svelte --register-route --json`
   - Kitchen Sink Demo: `f7kit add <demo-slug> --fw svelte --json`
5. **Audit Gate (Mandatory before commit)**:
   ```bash
   f7kit audit --staged --json
   ```

## Reference Catalog

See [catalog.md](./references/catalog.md) for the full offline list of Framework7 Svelte components, 92 exported `framework7-svelte` wrappers, and 107 Svelte Kitchen Sink demos.
