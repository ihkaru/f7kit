# Framework7 JS Rules (`f7kit`)

1. **Framework7-first:** Never build custom HTML/CSS modals, drawers, tabs, forms, or tables when a built-in Framework7 component exists.
2. **Verify via `f7kit` before coding:** Run `f7kit recommend "<need>" --json` or `f7kit demo <slug> --json` to ground markup in official Kitchen Sink patterns.
3. **Prefer generators:** Use `f7kit make:*` or `f7kit add <demo-slug>` so DOM structure (`.page > .page-content`, `.navbar > .navbar-inner`, `.list > ul > li`) and modal `.destroy()` cleanup are guaranteed.
4. **Verify icons & CSS vars:** Check icon names with `f7kit icons --verify` and theme tokens with `f7kit vars <component>`.
5. **Mandatory audit:** Run `f7kit audit --staged --json` after UI edits.
