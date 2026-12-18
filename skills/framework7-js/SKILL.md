---
name: framework7-js
description: >-
  Framework7 Core (Vanilla JS / .f7 Router Components) UI discovery, Kitchen Sink scaffolding,
  Artisan-style generators, and static audit skill powered by the f7kit CLI.
  Use whenever creating, modifying, or reviewing Framework7 Core UI pages, modals, forms, lists, or CSS variables.
---

# Framework7 JS (Core) UI Skill

**Core Rule:** Never hand-roll UI primitives (`<dialog>`, bare `<button>`, bare `<table>`, bare `<input>`, custom drawers/tabs/modals). Always use mature built-in Framework7 components and Kitchen Sink patterns via `f7kit`.

## Workflow

1. **Check Passive Index first** (injected into `AGENTS.md` by `f7kit boost`).
2. **Recommend & Search** before writing markup:
   ```bash
   f7kit recommend "<ui need>" --json
   f7kit search "<query>" --json
   ```
3. **Inspect Official Demo & API**:
   ```bash
   f7kit demo <demo-slug> --json
   f7kit get <component-slug> --section all --json
   f7kit vars <component-slug> --json
   f7kit icons --verify <icon1,icon2> --json
   ```
4. **Scaffold with Artisan Generators or Kitchen Sink `add`**:
   - Pages: `f7kit make:page <name> --layout standard|tabs|searchbar|ptr|infinite|master-detail --register-route --json`
   - Overlays: `f7kit make:sheet|popup|dialog|actions|popover <name> --json`
   - Forms & Lists: `f7kit make:form <name> --fields "name:text:required,role:smart-select,active:toggle" --json`, `f7kit make:list <name> --variant media|swipeout|accordion|sortable|cards --json`
   - Compound CRUD: `f7kit make:crud <resource> --register-route --json`
   - Kitchen Sink Demo: `f7kit add <demo-slug> --json`
5. **Audit Gate (Mandatory before commit)**:
   ```bash
   f7kit audit --staged --json
   ```

## Reference Catalog

See [catalog.md](./references/catalog.md) for the full offline list of all 71 built-in Framework7 components, 11 core modules, and 128 Kitchen Sink / docs demos.

## Exit Codes

- `0`: OK
- `2`: Usage / validation error
- `3`: Slug / symbol / registry not found
- `4`: Drift / Quality Gate / Audit strict failure
- `5`: File conflict (use `--force`)
- `6`: Network / upstream git failure
