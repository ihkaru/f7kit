# AGENTS.md — `f7kit` Repository Guidelines

- **CLI-Only Architecture:** Never add an MCP server, `f7kit mcp`, or `mcp_config.json`. Keep hot-path commands free of heavy parser imports (lazy-load `pug`, `less`, `typescript`, `node-html-parser` only inside `src/parsers/` during `sync --from-source`).
- **MIT / Permissive Dependencies Only:** Do not add copyleft dependencies.
- **100% Built-In Component Completeness:** Any change to `src/parsers/` or `src/sync/` must pass `runQualityGate` with 0 missing components, modules, docs, demos, or CSS var files, and 0 leaked Pug mixins.
- **Checks before commit:**
  - `bun run typecheck`
  - `bun run build`
  - `bun test`
