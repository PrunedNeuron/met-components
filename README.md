# met-components

A React + TypeScript component library, compiled to native Custom
Elements, deployed as a static bundle into a DokuWiki plugin folder.

**Four documents, four purposes — start with whichever matches what you need:**

- **`HANDOVER.md`** — start here if you (or a fresh LLM session) are picking this project up with no other context. A concise, self-contained orientation: current state, what's done, the immediate next step, and the operating norms this project follows. Kept up to date at the end of every work session - if it looks stale, that's a bug, fix it.
- **`PROJECT_PLAN.md`** — the full detail behind everything summarized in `HANDOVER.md`: project description, architecture, complete current-status writeup, the full phased roadmap, and the reasoning/verification behind past decisions. Read this when you need the "why," not just the "what."
- **`REFERENCE.md`** — the current technical reference for component props, attributes, and behavior. It is still maintained manually; do not assume it is mechanically synchronized with the source yet. Use it once you already understand the project and just need to know how to use `<met-figure>`, `<met-figure-grid>`, etc.
- **`RELEASING.md`** — the canonical release/versioning procedure: `main`/`next`, Changesets, SemVer, CI, tags, rollback, and the one-time bootstrap. Read this before changing production state.

(An earlier version of this README pointed to a `WIKI-COMPONENTS-GUIDE.md` file that was never actually created - if you're looking for that, `PROJECT_PLAN.md` and `REFERENCE.md` together are its replacement.)

Quick orientation for anyone opening this repo cold:
- `src/components/*/*.tsx` — the actual React components
- `src/components/*/*.element.ts` — registers each component as a custom
  element (under both its canonical `met-*` tag and a legacy `wiki-*`
  alias - see PROJECT_PLAN.md §5 Phase 1); adding a new component means
  adding one of these, nothing else
- `src/register.ts` — auto-discovers every `*.element.ts` file; you should
  never need to edit this file
- `dokuwiki-plugin/metcomponents/` — the entire deployable plugin;
  `pnpm run build` writes directly into `dokuwiki-plugin/metcomponents/dist/`
- `docker/` — a disposable local DokuWiki for full-site testing


## Release model

`main` is the current production release, `next` is development, and every historical production release is an immutable annotated `vMAJOR.MINOR.PATCH` tag. Version/changelog intent is recorded with Changesets; release bookkeeping is performed by `pnpm run release`. GitHub Actions validates builds but does not deploy to production. See `RELEASING.md` before creating or changing a release.
