# met-components

A React + TypeScript component library, compiled to native Custom
Elements, deployed as a static bundle into a DokuWiki plugin folder.

This is a standalone repository: the repository root is the package root. SPP2115 and RealPEP are independent consumers of the complete DokuWiki plugin, not dependencies of this library. pnpm is the only supported package manager; `pnpm-lock.yaml` is authoritative. Run package commands from this root.

## Component reference

**The component API reference (props, attributes, behavior) is auto-generated, not a hand-maintained markdown file.** [Storybook](https://storybook.js.org) reads the prop types and TSDoc comments directly from the TypeScript source (via `react-docgen-typescript`) and renders a live, interactive reference with real controls — it can't silently drift out of sync with the code the way a hand-written reference could.

```bash
pnpm run storybook         # http://localhost:6006 — live, interactive reference
pnpm run storybook:build   # static build -> storybook-static/
```

To change what shows up there, edit the TSDoc comment (`/** ... */`) above the relevant prop in `Figure.tsx`/`FigureGrid.tsx`/`Math.tsx`/`shared/frameProps.ts`, or add a new example to that component's `*.stories.tsx` file. The Storybook "Introduction" page also carries the conceptual reference material that doesn't belong in a prop table (rich captions, the math engine config, responsive design, design tokens, `::part()`).

The hosted reference lives at [met-components.pages.dev](https://met-components.pages.dev/) (Cloudflare Pages, rebuilt automatically on every branch push). `.github/workflows/storybook.yml` also builds and publishes the same reference to GitHub Pages on every push to `main`, as a secondary mirror and a CI-verified build check (one-time setup: enable Pages → Source: GitHub Actions, in the repository settings).

## Project documentation

Everything else lives in [`docs/`](docs/) — start with whichever matches what you need:

- **[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)** — start here if you (or a fresh LLM session) are picking this project up with no other context. What this project is, how it's built, and why it works the way it does — project description, architecture, technology choices, and the settled decisions behind past design calls. Read this for the "why."
- **[`docs/DEVELOPER_GUIDE.md`](docs/DEVELOPER_GUIDE.md)** — the "how": every command for setup, the everyday dev loop, testing (unit/browser/PHP), updating documentation, design tokens, and the everyday release path.
- **[`docs/RELEASING.md`](docs/RELEASING.md)** — the canonical, full release/versioning procedure: `main`/`next`, Changesets, SemVer, CI, tags, rollback, and the one-time bootstrap. Read this before changing production state.
- **[`docs/DEPRECATIONS.md`](docs/DEPRECATIONS.md)** — props scheduled for eventual removal, and why.
- **[`docs/COMPATIBILITY.md`](docs/COMPATIBILITY.md)** — which DokuWiki/PHP versions and browser features this plugin actually depends on.
- **[`docs/IMAGE_OPTIMIZATION.md`](docs/IMAGE_OPTIMIZATION.md)** — the DokuWiki plugin's automatic AVIF/WebP responsive images: markup, candidate and encoding policy, cache lifecycle, security, production requirements, settings and measured savings.

Keep these current as work lands: `ARCHITECTURE.md` when an architectural
decision changes, `DEVELOPER_GUIDE.md` when a command or workflow changes,
`DEPRECATIONS.md` when a prop is renamed with a compatibility shim.
Routine feature work doesn't need any of them updated.

Quick orientation for anyone opening this repo cold:

- `src/components/*/*.tsx` — the actual React components
- `src/components/*/*.element.ts` — registers each component as a custom
  element (under both its canonical `met-*` tag and a legacy `wiki-*`
  alias - see docs/ARCHITECTURE.md §8); adding a new component means adding
  one of these, nothing else
- `src/register.ts` — auto-discovers every `*.element.ts` file; you should
  never need to edit this file
- `dokuwiki-plugin/metcomponents/` — the entire deployable plugin;
  `pnpm run build` writes directly into `dokuwiki-plugin/metcomponents/dist/`
- `docker/` — a disposable local DokuWiki for full-site testing

## Release model

`main` is the current production release and `next` is development. Changesets
records release intent and owns SemVer, `package.json`, and `CHANGELOG.md`.
`pnpm run release` creates one temporary `release/vX.Y.Z` candidate and requires
the full GitHub CI—including real Playwright and pinned real-DokuWiki tests—to
pass on that exact commit before creating a signed tag and atomically advancing
`main`, `next`, and `vX.Y.Z`. GitHub Actions packages the immutable GitHub
Release; University production deployment remains separate and manual. See
`docs/RELEASING.md` before creating or changing a release.

## Local DokuWiki integration

Docker serves both complete local DokuWiki mirrors at once:

- SPP2115: <http://localhost:8080/spp2115/>
- RealPEP: <http://localhost:8080/realpep/>

The default sibling-checkout layout is:

```text
meteo/
├── met-components/
├── spp2115/site/
└── realpep/site/
```

Build the plugin and start both sites from the repository root:

```bash
HOST_UID=$(id -u) HOST_GID=$(id -g) pnpm site
```

Both sites use this checkout's read-only plugin overlay. CSS and JavaScript
are served locally; media fetches go to each site's matching production wiki.
The root URL redirects to `/spp2115/`. Change `PORT` to use another local port.

Override `SPP2115_SITE_PATH` and `REALPEP_SITE_PATH` for different mirror
locations. Relative paths resolve from `docker/`; both directories must exist.
The old single-site `SITE_PATH` selector is replaced by these two settings.
Inspect the mounts with `docker compose -f docker/compose.yaml config`.

The sites are mounted read/write, and startup patches Bootstrap3 paths when that
template is present. Use disposable integration copies rather than authoritative
private production mirrors. Configuration and authentication files must not enter
test logs. See the [developer guide](docs/DEVELOPER_GUIDE.md#8-local-dokuwiki-integration-testing)
for media overrides and startup details. Production deployment is a separate manual
operation.

## Plugin metadata

`package.json` owns project metadata; Changesets owns its SemVer version. The
`dokuwiki` object contains only the plugin identifier and display name. Author,
email, homepage, and description supply the corresponding DokuWiki fields.
`scripts/generate-plugin-info.mjs` renders the seven standard manifest fields.

`pnpm run check:plugin-info` checks static metadata and formatting against the
committed historical release date without writing files. It runs in `check` and
CI. Ordinary builds do not change plugin release metadata. During release,
`scripts/release.mjs` determines one UTC date after Changesets versioning and
writes the manifest before full validation, commit, and tagging. See docs/RELEASING.md.
