---
name: framework7
description: >-
  Router skill for Framework7 projects across Vanilla JS (Core), Svelte, Vue, and React.
  Use when working in any Framework7 codebase to detect the target framework, verify local f7kit registry sync,
  and delegate UI discovery, scaffolding, and auditing to the framework-specific skill.
---

# Framework7 Router Skill (CLI-Only)

Use `f7kit` as the single source of truth for Framework7 documentation, Kitchen Sink demos, CSS variables, icons, and Artisan-style generators.

## Procedure

1. Detect project framework & registry status:
   ```bash
   f7kit about --json
   ```
2. If `registry_synced` is `false`, sync the local SQLite FTS5 registry first:
   ```bash
   f7kit sync --from-source --fw all --json
   ```
3. Delegate to the matching framework skill:
   - **Vanilla JS / Core (`core`)**: follow `framework7-js` (`skills/framework7-js/SKILL.md`).
   - **Svelte 5 (`svelte`)**: follow `framework7-svelte` (`skills/framework7-svelte/SKILL.md`).
   - **Vue / React**: scheduled for Fase 5b/5c adapters (use `--fw core` for shared Core APIs/CSS vars/icons).
4. Before finalizing any UI change, run the deterministic audit gate:
   ```bash
   f7kit audit --staged --json
   ```
