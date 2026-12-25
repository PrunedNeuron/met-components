# met-components

Figures, sliders, tables, math, citations and project pages for DokuWiki,
written in TypeScript, shipped as native custom elements in one DokuWiki
plugin.

This is a standalone repository: the repository root is the package root. SPP2115 and RealPEP are independent consumers of the complete DokuWiki plugin, not dependencies of this library. pnpm is the only supported package manager; `pnpm-lock.yaml` is authoritative. Run package commands from this root.

## Component reference

**[met-components.pages.dev](https://met-components.pages.dev/)** has every component with live examples, an editor and its props. To write a project page, start with its "Writing a project page" guide.

The reference is generated from the component contracts (`src/contracts/*.contract.ts`), so change a prop's description there. Examples live in `src/components/docs/descriptors/`. See [Updating documentation](docs/DEVELOPER_GUIDE.md#4-updating-documentation).

```bash
pnpm run storybook         # http://localhost:6006 — live, interactive reference
pnpm run storybook:build   # static build -> storybook-static/
```

The site is rebuilt on every branch push (Cloudflare Pages). CI builds the same Storybook for its browser tests.

## Project documentation

| File | Read it for |
| --- | --- |
| [`ARCHITECTURE.md`](docs/ARCHITECTURE.md) | What this project is, how it is built and why. Start here. |
| [`DEVELOPER_GUIDE.md`](docs/DEVELOPER_GUIDE.md) | Setup, development, tests, documentation, commands. |
| [`RELEASING.md`](docs/RELEASING.md) | The full release procedure. Read it before changing production state. |
| [`DEPRECATIONS.md`](docs/DEPRECATIONS.md) | Old prop names that will be removed one day. |
| [`COMPATIBILITY.md`](docs/COMPATIBILITY.md) | DokuWiki, PHP and browser requirements. |
| [`IMAGE_OPTIMIZATION.md`](docs/IMAGE_OPTIMIZATION.md) | Automatic AVIF/WebP images: policy, cache, security, settings. |

Keep these current as work lands: `ARCHITECTURE.md` when an architectural
decision changes, `DEVELOPER_GUIDE.md` when a command or workflow changes,
`DEPRECATIONS.md` when a prop is renamed with a compatibility shim.
Routine feature work doesn't need any of them updated.

Where things are:

- `src/contracts/` - what each component is: tag, props, defaults, authoring
- `src/components/` - the components and their documentation pages
- `src/entries/` - one file per custom element, loaded when a page uses it
- `dokuwiki-plugin/metcomponents/` - the entire deployable plugin;
  `pnpm run build` writes directly into `dokuwiki-plugin/metcomponents/dist/`
- `docker/` - a local DokuWiki for testing with whole sites

[Adding a new component](docs/DEVELOPER_GUIDE.md#adding-a-new-component) lists every step.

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
