# met-components

A React + TypeScript component library, compiled to native Custom
Elements, deployed as a static bundle into a DokuWiki plugin folder.

This is a standalone repository: the repository root is the package root. SPP2115 and RealPEP are independent consumers of the complete DokuWiki plugin, not dependencies of this library. pnpm is the only supported package manager; `pnpm-lock.yaml` is authoritative. Run package commands from this root.

## Component reference

**The component API reference (props, attributes, behavior) is auto-generated, not a hand-maintained markdown file.** [Storybook](https://storybook.js.org) reads the prop types and TSDoc comments directly from the TypeScript source (via `react-docgen-typescript`) and renders a live, interactive reference with real controls — it can't silently drift out of sync with the code the way a hand-written reference could.

```bash
pnpm run storybook         # http://localhost:6006 — live, interactive reference
pnpm run build-storybook   # static build -> storybook-static/
```

To change what shows up there, edit the TSDoc comment (`/** ... */`) above the relevant prop in `Figure.tsx`/`FigureGrid.tsx`/`Math.tsx`/`shared/frameProps.ts`, or add a new example to that component's `*.stories.tsx` file. The Storybook "Introduction" page also carries the conceptual reference material that doesn't belong in a prop table (rich captions, the math engine config, responsive design, design tokens, `::part()`).

`.github/workflows/storybook.yml` builds and publishes this reference to GitHub Pages on every push to `main` (one-time setup: enable Pages → Source: GitHub Actions, in the repository settings).

## Project documentation

Everything else lives in [`docs/`](docs/) — start with whichever matches what you need:

- **[`docs/HANDOVER.md`](docs/HANDOVER.md)** — start here if you (or a fresh LLM session) are picking this project up with no other context. A concise, self-contained orientation: current state, what's done, the immediate next step, and the operating norms this project follows. Kept up to date at the end of every work session - if it looks stale, that's a bug, fix it.
- **[`docs/PROJECT_PLAN.md`](docs/PROJECT_PLAN.md)** — the full detail behind everything summarized in `HANDOVER.md`: project description, architecture, complete current-status writeup, the full phased roadmap, and the reasoning/verification behind past decisions. Read this when you need the "why," not just the "what."
- **[`docs/RELEASING.md`](docs/RELEASING.md)** — the canonical release/versioning procedure: `main`/`next`, Changesets, SemVer, CI, tags, rollback, and the one-time bootstrap. Read this before changing production state.
- **[`docs/DEPRECATIONS.md`](docs/DEPRECATIONS.md)** — props scheduled for eventual removal, and why.

(An earlier version of this README pointed to a `WIKI-COMPONENTS-GUIDE.md` file that was never actually created, and later to a hand-maintained `REFERENCE.md` that has since been replaced by the generated Storybook reference above.)

Quick orientation for anyone opening this repo cold:
- `src/components/*/*.tsx` — the actual React components
- `src/components/*/*.element.ts` — registers each component as a custom
  element (under both its canonical `met-*` tag and a legacy `wiki-*`
  alias - see docs/PROJECT_PLAN.md §5 Phase 1); adding a new component means
  adding one of these, nothing else
- `src/register.ts` — auto-discovers every `*.element.ts` file; you should
  never need to edit this file
- `dokuwiki-plugin/metcomponents/` — the entire deployable plugin;
  `pnpm run build` writes directly into `dokuwiki-plugin/metcomponents/dist/`
- `docker/` — a disposable local DokuWiki for full-site testing


## Release model

`main` is the current production release, `next` is development, and every historical production release is an immutable annotated `vMAJOR.MINOR.PATCH` tag. Version/changelog intent is recorded with Changesets; release bookkeeping is performed by `pnpm run release`. GitHub Actions validates/builds and creates complete-plugin artifacts for release tags; production deployment remains manual. See `docs/RELEASING.md` before creating or changing a release.

## Local DokuWiki integration

Docker can host any complete local DokuWiki site supplied through `SITE_PATH`.
For sibling checkouts:

```text
meteo/
├── met-components/
├── spp2115/
└── realpep/
```

Inspect either mirror path without starting containers, from the repository root:

```bash
SITE_PATH=../../spp2115/site HOST_UID=$(id -u) HOST_GID=$(id -g) docker compose -f docker/docker-compose.yml config
SITE_PATH=../../realpep/site HOST_UID=$(id -u) HOST_GID=$(id -g) docker compose -f docker/docker-compose.yml config
```

Compose resolves these relative paths from `docker/`, where the Compose file lives.
SPP2115 is only the configurable default; any external complete DokuWiki checkout
can be supplied. The local host is available at `http://localhost:8080`.
The site is mounted read/write, and startup patches Bootstrap3 paths when that
template is present. For `docker compose up`, override `SITE_PATH` with a disposable
integration copy. Never start this writable harness against an authoritative private
production mirror. Configuration and authentication files must not enter test logs.
Build with `pnpm run build`; the complete plugin is `dokuwiki-plugin/metcomponents/`.
Production deployment is a separate manual operation.

## Plugin metadata

`package.json` owns project metadata; Changesets owns its SemVer version. The
`dokuwiki` object contains only the plugin identifier and display name. Author,
email, homepage, and description supply the corresponding DokuWiki fields.
`scripts/generate-plugin-info.mjs` renders the seven standard manifest fields.

`pnpm run plugin-info:check` checks static metadata and formatting against the
committed historical release date without writing files. It runs in `check` and
CI. Ordinary builds do not change plugin release metadata. During release,
`scripts/release.mjs` determines one UTC date after Changesets versioning and
writes the manifest before full validation, commit, and tagging. See docs/RELEASING.md.
