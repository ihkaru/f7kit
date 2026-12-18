# Upgrading Framework7 & Upstream Maintenance Guide

`f7kit` is designed so patch and minor Framework7 releases work automatically while breaking upstream changes fail closed at the Quality Gate.

## 1. Routine Patch / Minor Updates

```bash
# Check if upstream repos have newer commits/tags (exits 4 if stale)
f7kit sync --check --json

# Pull, re-compile, run Quality Gate, and refresh AGENTS.md in current project
f7kit update --json

# Compare two locally synced versions (added/removed components, APIs, CSS vars, icons)
f7kit diff v9.3.0 v9.4.0 --json
```

To also refresh the static offline catalog committed inside `f7kit`:

```bash
f7kit sync --from-source --fw core --update-catalog --json
```

## 2. Pinning a Specific Version

To keep `framework7`, `framework7-website`, and `framework7-icons` aligned when targeting an older release:

```bash
f7kit sync --from-source --fw core \
  --ref v9.3.0 \
  --website-ref <commit-or-tag> \
  --icons-ref <commit-or-tag> \
  --json
```

Run `f7kit doctor --json` to check `website_version_skew`, `project_version_skew`, and `repo_catalog_freshness`.

## 3. Quality Gate Troubleshooting Matrix

| Gate Failure | Cause | File to Update |
|---|---|---|
| `components_missing` / `unlinked_components` / `unmapped_component_docs` | New component or renamed doc slug | `src/adapters/core/crosswalk.ts` (and `src/core/aliases.ts`) |
| `leaked_mixins` / Pug compile error | New mixin or local helper in `framework7-website` | `src/parsers/pug.ts` / `src/parsers/menu.ts` |
| `apis_total` below floor | `.d.ts` namespace or interface structure changed | `src/parsers/dts.ts` |
| `css_var_files_missing` | New `*-vars.less` syntax or prefix | `src/parsers/less-vars.ts` |
| `wrappers_missing` / Svelte `unlinked_components` | New `src/svelte/components/*` file or Svelte doc slug | `src/adapters/svelte/crosswalk.ts` & `src/parsers/svelte-wrapper.ts` |
| Major release DOM/class changes (e.g. v10) | Component markup or lifecycle hooks changed | `src/adapters/*/templates.ts` & `src/adapters/*/audit.ts` |

## 4. Activating GitHub Actions Workflows

Workflow templates live in `docs/workflows/*.yml.example` (kept outside `.github/workflows/` until your OAuth token has `workflow` scope):

```bash
env -u GH_TOKEN gh auth refresh -s workflow
mkdir -p .github/workflows
cp docs/workflows/ci.yml.example .github/workflows/ci.yml
cp docs/workflows/sync-registry.yml.example .github/workflows/sync-registry.yml
cp docs/workflows/release.yml.example .github/workflows/release.yml
```
