# f7kit

> **CLI-only, lightweight, agent-ready Framework7 docs compiler, Artisan-style generator, and multi-framework Agent Skill.**

`f7kit` compiles official Framework7 upstream repositories (`framework7`, `framework7-website`, `framework7-icons`) into a local SQLite WAL + FTS5 registry and a compressed passive index (`AGENTS.md`), eliminating AI UI hallucinations and ensuring coding agents always use mature, built-in Framework7 components.

## Why CLI-Only?

- **Zero ambient token bloat:** Unlike eager-loaded tool schemas, `f7kit` pairs a compact `AGENTS.md` passive index (~4–6 KB, containing 100% of built-in component slugs) with fast sub-50 ms CLI lookups.
- **100% offline & deterministic:** Powered by `bun:sqlite` FTS5 (BM25) + curated UI alias expansion (`"bottom sheet"` → `sheet-modal`, `"drawer"` → `panel`).
- **Artisan-style generators & static audit:** Scaffold idiomatic `.f7` / `.f7.html` / plain HTML components (`make:page`, `make:sheet`, `make:form`, `make:crud`, `add`) and validate them with `f7kit audit --staged`.

## Architecture

```mermaid
flowchart LR
  Up["Upstream Repos (framework7, website, icons)"] --> Sync["Sparse Git Sync"]
  Sync --> Parse["Lazy Lossless Parsers (Pug, TS, LESS, Demos, Icons)"]
  Parse --> Gate["Quality Gate (100% Inventory Coverage)"]
  Gate --> DB["SQLite WAL + FTS5 + JSON Registry"]
  DB --> CLI["f7kit CLI (search, get, demo, recommend, make:*, audit)"]
  CLI --> Proj["Project AGENTS.md + SKILL.md + Generated Code"]
```

## Installation

### Local / Source Install

```bash
git clone https://github.com/ihkaru/f7kit.git
cd f7kit
./install.sh
```

### Skill-Only Install (`npx skills`)

```bash
npx skills add ihkaru/f7kit --skill framework7-js
npx skills add ihkaru/f7kit --skill framework7-svelte
```

## Quickstart

```bash
# 1. Sync upstream Framework7 v9 (Core JS + Svelte 5)
f7kit sync --from-source --fw all --json

# 2. Initialize & Boost your Framework7 project (auto-detects core vs svelte)
cd /path/to/your-f7-app
f7kit init --json
f7kit boost --agent agy --json

# 3. Discover & Scaffold (Vanilla JS or Svelte 5)
f7kit recommend "mobile bottom filter sheet" --json
f7kit demo sheet-modal --json
f7kit make:sheet product-filter --variant swipe --json
f7kit make:form checkout --fields "name:text:required,method:smart-select,agree:toggle" --json
f7kit make:crud product --fields "name:text:required,price:number" --register-route --json
f7kit audit --staged --json
f7kit diff v9.3.0 v9.4.0 --json
```

## Upgrading & CI Workflows

- See [docs/UPGRADING.md](docs/UPGRADING.md) for routine syncs, version-skew checks (`f7kit doctor`), `f7kit diff`, and Quality Gate troubleshooting.
- GitHub Actions workflow templates (`ci`, `sync-registry`, `release`) are provided in [docs/workflows/](docs/workflows/).

## Multi-Framework Roadmap

- **Phase 1 (Implemented):** `core` (Vanilla JS — `.f7` Router Components & plain HTML/JS; aliases: `js`, `vanilla`)
- **Phase 5a (Implemented):** `svelte` (Svelte 5 runes & snippets + 92 `framework7-svelte` wrappers + 107 Kitchen Sink pages)
- **Phase 5b:** `vue` (Vue 3 SFC)
- **Phase 5c:** `react` (React JSX/TSX)

## License

MIT © 2026 ihkaru
