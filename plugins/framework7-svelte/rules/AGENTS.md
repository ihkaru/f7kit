# Framework7 Svelte 5 Rules (`f7kit`)

1. **Framework7-first:** Never build custom HTML/CSS modals, drawers, tabs, forms, or tables when a built-in `framework7-svelte` component exists.
2. **Svelte 5 only:** Use `$state`, `$derived`, `$props()`, `$bindable()`, `{#snippet ...}`, and camelCase event props (`onClick`). Never use `export let`, `slot="..."`, or `on:click`.
3. **Verify via `f7kit` before coding:** Run `f7kit recommend "<need>" --fw svelte --json`, `f7kit demo <slug> --fw svelte --json`, and `f7kit get <slug> --fw svelte --json`.
4. **Verify icons & CSS vars:** Check icon names with `f7kit icons --verify` and theme tokens with `f7kit vars <component> --fw svelte`.
5. **Mandatory audit:** Run `f7kit audit --staged --json` after UI edits.
