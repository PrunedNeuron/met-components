# wiki-components

A React + TypeScript component library, compiled to native Custom
Elements, deployed as a static bundle into a DokuWiki plugin folder.

**Full documentation - architecture, setup, local testing (both isolated
and full-site, via a real local copy or Docker), deployment, maintenance,
and how to extend this - lives in `WIKI-COMPONENTS-GUIDE.md`, which is
distributed alongside this project. Start there; this file is intentionally
just a pointer so there's exactly one source of truth instead of two
documents that can drift out of sync with each other.**

Quick orientation for anyone opening this repo cold:
- `src/components/*/*.tsx` — the actual React components
- `src/components/*/*.element.ts` — registers each component as a custom
  element; adding a new component means adding one of these, nothing else
- `src/register.ts` — auto-discovers every `*.element.ts` file; you should
  never need to edit this file
- `dokuwiki-plugin/wikicomponents/` — the entire deployable plugin;
  `pnpm run build` writes directly into `dokuwiki-plugin/wikicomponents/dist/`
- `docker/` — a disposable local DokuWiki for full-site testing
