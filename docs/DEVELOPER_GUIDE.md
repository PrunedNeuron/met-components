# DEVELOPER_GUIDE.md — day-to-day commands and workflows

**This is the "how" reference: setup, the everyday dev loop, testing,
updating documentation, and releasing.** For the "why" behind any of it —
project architecture, settled design decisions, the reasoning behind a
particular constraint — see [`ARCHITECTURE.md`](ARCHITECTURE.md). For the
full, step-by-step release procedure (bootstrap, rollback, branch
protection, CI details), see [`RELEASING.md`](RELEASING.md) — this file
only summarizes the everyday release path. For which DokuWiki/PHP
versions and browser features this plugin actually depends on, see
[`COMPATIBILITY.md`](COMPATIBILITY.md).

---

## 1. One-time setup

```bash
corepack enable                 # pnpm is the only supported package manager
git clone <repo-url>
cd met-components
pnpm install --frozen-lockfile  # pnpm-lock.yaml is authoritative — never npm install
```

`pnpm install` automatically:

- enforces the right Node/pnpm version (`package.json`'s `engines` +
  `pnpm-workspace.yaml`'s `engineStrict: true` — a wrong version fails loudly at install
  time, not confusingly later);
- installs git hooks (`lefthook`, via the `prepare` script; config in
  `lefthook.yml`). Pre-commit runs in parallel on staged files only: Biome
  (auto-fix, re-staged), rumdl on Markdown, typos, the type check when
  TypeScript is staged, and the generated-file check when its inputs are.
  Pre-push runs the unit tests affected by what is being pushed. Skip once
  with `LEFTHOOK=0`.

`.nvmrc` pins the exact Node version (read by nvm, fnm, and
`actions/setup-node` alike — the widest tool support a single file gets;
there's no separate `.node-version` file to keep in sync with it).
`.vscode/settings.json` wires Biome as the default
formatter with format-on-save; `.vscode/extensions.json` recommends the
matching editor extensions.

---

## 2. Everyday development

```bash
pnpm dev                    # http://localhost:5173 — index.html, a DokuWiki-page stand-in
pnpm run storybook          # http://localhost:6006 — the live component reference
```

`index.html` (loaded by `pnpm dev`) exists specifically to exercise the
components the way a real DokuWiki page eventually will — plain
`<met-figure>`/`<met-figure-grid>`/`<met-math>` tags, no React authoring
layer. Storybook is the faster loop for iterating on one component's props
in isolation, with live Controls.

```bash
pnpm lint                   # biome check .
pnpm lint:fix                # biome check --write .
pnpm format                  # biome format --write .
pnpm run spellcheck          # typos over the whole repository
pnpm test                    # vitest run — full unit suite
pnpm test:watch              # vitest — watch mode
```

`pnpm run spellcheck` runs [typos](https://github.com/crate-ci/typos)
(config in `_typos.toml`) over code and prose alike. It flags only *known*
misspellings, so project vocabulary (component names, acronyms, researcher
names) never needs allow-listing; the rare false positive (DokuWiki's own
`substition`, LaTeX's `multline`) goes in `[default.extend-words]`. typos is
a single Rust binary not published to npm: install it once (`brew install
typos-cli`, `cargo install typos-cli`, `pipx install typos` or `uv tool
install typos`), or let the script use `uvx`/`pipx`. Without any of these it
skips locally; CI always runs it.

Before opening a PR, run the main local quality gate:

```bash
pnpm run check
```

This verifies generated source files are up to date, Biome linting, the
Vitest suite, both TypeScript configurations (`tsconfig.json` +
`tsconfig.node.json`, `--noEmit`), the production Vite build, and
bundle-size/code-splitting budgets. GitHub CI additionally runs coverage,
Storybook, real Chromium Playwright tests, and the regression suite against two
pinned real DokuWiki installations.

### Adding a new component

Documentation checklist (everything else - controls, API tables, the three
code tabs, editor types, coverage - is derived from the contract, and
`docsCoverage.test.ts` fails until these exist):

1. The contract (`src/contracts/<name>.contract.ts`) and its registry entry.
2. One line in `src/components/docs/elementImporters.ts`.
3. A small descriptor in `src/components/docs/descriptors/` (category,
   summary, presets and examples as DokuWiki source, optional child
   templates) and its entry in `descriptors/index.ts`.
4. `src/components/<Name>.mdx` from the page template (copy any component
   page: `ComponentHeader`, `Playground`, `QuickStart`, `Composition`,
   `ApiReference`, `Related`, plus your own Overview and Accessibility
   prose) and `src/components/<name>/<Name>.stories.tsx` using
   `componentMeta` / `exampleStory`.
5. `pnpm run docs:fixtures:inputs`, then regenerate the PHP fixtures with
   a local DokuWiki checkout (see §4) - never by hand.

Component implementation:

Adding `src/components/<name>/` needs: `<Name>.tsx` (the React component),
`<Name>.element.ts` (registers it via `defineMetElement`), `<Name>.css`, one
new one-line file in `src/entries/` (named after the custom-element tag,
imported side-effect-only from `bootstrap.ts`'s auto-discovery glob), and a
`.test.tsx`. Reuse `shared/frameProps.ts`'s `FrameProps`/`FRAME_PROP_SCHEMA`
if the new component shares Figure/FigureGrid's styling surface — see
`ARCHITECTURE.md` §3.

The one exception: a child component whose entire point is content it
doesn't own React-rendering — its own real, authored light-DOM children
(`<met-tab>`, `<met-slide>`) — should NOT use `defineMetElement`,
since its constructor unconditionally attaches a shadow root, and a shadow
root with no `<slot>` stops those children from being part of the rendered
tree at all the instant it upgrades. Use `custom-elements/defineMetLightElement.ts`
instead (see `Tab.element.ts`) for typed attribute↔property sync with no
`<met-slider>` goes one step further: a whole behavior on `defineMetLightElement`
(`createBehavior`), with its markup and styles in the page, not in a shadow
root - see `ARCHITECTURE.md` §16.

---

## 3. Testing in depth

| Suite | Command | Covers |
| --- | --- | --- |
| Unit (Vitest + Testing Library, jsdom) | `pnpm test` | Component logic, hooks, prop resolution — fast, no real browser |
| Real-browser (`@playwright/test`) | `pnpm run test:browser` | Real CSS layout, Shadow DOM, `<dialog>`, pointer/touch/wheel events, real chunk-loading, `@axe-core/playwright` accessibility scans — against the actual built `dist/met-components.js`, not source re-imported into a test file |
| Dependency hygiene (Knip) | `pnpm run check:deps` | Unused files, exports, types, dependencies and binaries across app, build, docs and test entry points |
| PHP (`test-syntax.php`) | see below | `syntax/leaf.php`'s wiki-markup → attribute parsing/escaping, run against a real DokuWiki class |

`pnpm run test:browser` builds fresh first (`playwright.config.ts`'s
`webServer`), then serves the built plugin bundle alongside
`tests/browser/fixtures/`'s static HTML via `scripts/serve-browser-test-fixtures.mjs`.
Only needed when a change touches layout, Shadow DOM, the lightbox, or
pointer/touch behavior — CI's `browser` job runs it whenever its inputs
change (see "How CI runs" below).

`test-syntax.php` needs a real DokuWiki checkout to run against locally —
CI does this automatically (the PHP suite in `.github/workflows/ci.yml`'s
`verify` job); to run it yourself:

```bash
git clone --depth 1 --branch <tag> https://github.com/dokuwiki/dokuwiki.git /tmp/dokuwiki
mkdir -p /tmp/dokuwiki/lib/plugins/metcomponents/dist
cp -r dokuwiki-plugin/metcomponents/syntax dokuwiki-plugin/metcomponents/inc \
  dokuwiki-plugin/metcomponents/action.php dokuwiki-plugin/metcomponents/plugin.info.txt \
  /tmp/dokuwiki/lib/plugins/metcomponents/
cp dokuwiki-plugin/metcomponents/dist/component-manifest.json \
  /tmp/dokuwiki/lib/plugins/metcomponents/dist/
php dokuwiki-plugin/metcomponents/test-syntax.php /tmp/dokuwiki
```

### How CI runs

`.github/workflows/ci.yml` has three working jobs:

- **plan** (`scripts/ci/plan.mjs`, on a small runner): checks the release
  invariants and decides which suites must run. A suite whose inputs (the
  exact Git blobs it reads) already passed in an earlier run of this
  repository is skipped, naming that run: merging a tested pull request
  into `next`, re-running, or changing only prose costs almost nothing.
- **verify**: workflow lint, generated files, Biome, Markdown and spelling,
  docs examples, types, the bundle and its size budgets, Vitest, and the
  PHP/DokuWiki suites in the production PHP image - each step only if its
  suite is scheduled, fastest first. A failure cancels the whole run, so
  the browser job stops spending minutes too.
- **browser** (two parallel shards, `BROWSER_SHARDS` in
  `scripts/ci/plan.mjs`): each builds the bundle, Storybook and the React
  harness, then runs its share of both Playwright projects.

The repository is public, so GitHub-hosted runners cost nothing; skipping
suites that already passed is about getting a result sooner.

The **CI gate** job (the required check) passes only if every scheduled
suite passed; its summary lists each suite with its outcome and reason,
and it records the pass markers later runs reuse.

- **Draft pull requests** run only the fast suites; marking one ready for
  review runs the rest.
- **Force a full run** (no reuse): Actions → CI → Run workflow, with
  `force` checked. Release candidates always run in full.
- **Weekly**, a scheduled run re-runs everything with coverage (the Vitest
  thresholds in `vitest.config.ts` must hold) if `next` has moved since the
  last one. `pnpm run test:coverage` measures it locally.

The details, and why a release candidate never reuses a result, are in
[`RELEASING.md`](RELEASING.md) §7.

**Verification standard for this project**: don't declare something fixed
because it typechecks or reads correctly — actually run it. For CSS/JS: a
real Playwright browser session, checking real computed styles/DOM/behavior.
For PHP: the standalone harness above. Before considering any task done:
typecheck clean, lint clean, full test suite passes, and for anything
touching rendering/CSS/PHP, real-browser or real-PHP-class verification
specifically of the thing that changed.

---

## 4. Updating documentation

**The component reference is generated from the contracts** - see
`ARCHITECTURE.md` §7 for the pipeline. In practice:

- **Changed/added a prop?** Update its entry in the matching
  `src/contracts/*.contract.ts` file (description, default, enum values,
  security, ...). The builder's controls, the API tables, the API index,
  the three code tabs and the editor tooling (§13 of the architecture doc,
  including the React declaration) all read it. Run
  `pnpm run editor-metadata:generate` to refresh the committed
  declaration, then `pnpm run check:docs-examples`.
- **New or changed example?** Add it to the component's descriptor
  (`src/components/docs/descriptors/*.docs.ts`) as DokuWiki source and
  reference it from the page with `<Example of="<name>/<id>" />` (guide
  pages use `recipes/<id>` or `case-studies/<id>`). Never paste `<met>`
  markup into a code fence - the coverage test rejects it. Then refresh
  the authoritative fixtures:

  ```bash
  pnpm run docs:fixtures:inputs
  # with a DokuWiki checkout at the CI-pinned Mort release, on PHP 8.4
  # (see .github/workflows/ci.yml):
  MET_UPDATE_GOLDEN=1 php dokuwiki-plugin/metcomponents/test-docs-fixtures.php /path/to/mort "$PWD/tests/fixtures/docs" mort
  ```

  Review the diff of `tests/fixtures/docs/expected/*.json` like code: it is
  what the real renderer produces, and Vitest fails if the browser-side
  compiler disagrees with it.
- **Content the docs compiler does not model** (media syntax, internal
  links, footnotes, ...) is kept verbatim and marked "render on a wiki";
  extend the compiler only together with fixtures that prove the new rule
  against real PHP.
- **Adding a whole new documentation page?** Create
  `src/components/<Name>.mdx` with `<Meta title="...">`, then add it to
  `.storybook/preview.tsx`'s `storySort.order` and the same order in
  `src/components/docs/page/navigation.ts` (a test keeps the two equal).
- **Illustrative imagery?** Use the generated samples
  (`src/components/docs/sampleAssets.ts`, written to
  `.storybook/public/samples/` by `node scripts/generate-docs-samples.mjs`)
  - never an external image host, except on Case Studies, which uses real
  published imagery on purpose.

```bash
pnpm run storybook          # live preview while editing
pnpm run storybook:build    # static build -> storybook-static/ (hosted at https://met-components.pages.dev/)
pnpm exec playwright test --project=storybook   # the built site's browser tests
```

**Machine-readable manifests.** `.storybook/main.ts` enables Storybook's
`features.componentsManifest`. Its `manifests/docs.json` and the `docs`
entries of `manifests/components.json` carry every page's MDX source and
are useful to tooling. Its per-component prop data is produced only by
React docgen, which cannot describe custom elements, so those entries
report "No component found": the machine-readable component API is
`dist/custom-elements.json`, `dist/html-custom-data.json` and
`dist/met-components.d.ts` (architecture doc §13).

**Project-level docs** (this file, `ARCHITECTURE.md`, `RELEASING.md`,
`DEPRECATIONS.md`) live in `docs/`; only `README.md`, `CHANGELOG.md`, and
`LICENSE` stay at the repository root. Update `ARCHITECTURE.md` when an
architectural decision changes, `DEPRECATIONS.md` when a prop is renamed
with an old-name compatibility shim, and this file when a command or
workflow itself changes — not for routine feature work (see each file's own
"keeping this current" note).

---

## 5. Design tokens

`build.config.yaml` is the single source of truth for colors, border radii,
animation durations/easing, `--met-math-size`, and `math.font`.

```bash
pnpm run tokens:generate    # regenerate src/shared/generated-tokens.css by hand
pnpm run check:generated    # verify it's already up to date (also runs in `check`/CI)
```

Runs automatically via `predev`/`prebuild`, so this is rarely needed
manually — mainly useful right after editing `build.config.yaml` if you
want to see the regenerated CSS before running anything else. **Never edit
`generated-tokens.css`/`generated-config.json` by hand.**

---

## 6. Recording a release-worthy change

When a change affects the public component API, behavior, or compatibility:

```bash
pnpm run changeset           # choose patch/minor/major, write a short user-facing summary
```

Commit the resulting `.changeset/*.md` file together with the change it
describes. Not every internal refactor, test-only change, or
documentation-only change needs one — a release just requires at least one
meaningful pending Changeset. CI reports Changesets status on PRs to `next` but
does not fail merely because one is absent. Use `pnpm run changeset:empty` only
when an explicit no-release record is useful.

---

## 7. Releasing

The everyday path, once `next` is fully tested, reviewed, pushed, and ready
to become production — stay on `next` and run exactly one command:

```bash
pnpm run release
```

Preview the transaction with `pnpm run release:preflight`. The release command
versions via Changesets, regenerates the plugin manifest, runs the full local
gate, and creates one signed release commit. It pushes only
`release/vX.Y.Z`, waits for the complete GitHub CI and `CI gate` on that exact
SHA, then creates the signed tag and atomically promotes the commit to `main`,
`next`, and the tag. Production deployment is a deliberate, separate manual
step — GitHub Actions never deploys.

**This is a summary only.** Read [`RELEASING.md`](RELEASING.md) in full
before your first release, before touching anything release-related, and
whenever something about the procedure feels uncertain — it covers the
one-time bootstrap, the exact release-model diagram, CI's role, rollback
via immutable tags, and branch-protection guidance, none of which is
repeated here.

---

## 8. Local DokuWiki integration testing

Docker serves both complete local DokuWiki mirrors together, beyond this repo's
own `index.html` stand-in:

| Site | Local URL | Default mirror (relative to `docker/`) |
| --- | --- | --- |
| SPP2115 | <http://localhost:8080/spp2115/> | `../../spp2115/site` |
| RealPEP | <http://localhost:8080/realpep/> | `../../realpep/site` |

```bash
HOST_UID=$(id -u) HOST_GID=$(id -g) pnpm site
```

This builds the plugin once and starts one Apache/PHP container for both sites.
The plugin directory is mounted read-only over each mirror's
`lib/plugins/metcomponents` directory, without copying it into either checkout.
Each wiki keeps its own runtime data and cookies under its production URL path.
The root URL redirects to `/spp2115/`.

Override `SPP2115_SITE_PATH` and `REALPEP_SITE_PATH` to use different mirror
locations; both directories must exist. These replace the old single-site
`SITE_PATH` selector. Set `PORT` to change the shared HTTP port (default `8080`).

Apache mirrors production's homepage canonicalization within each wiki:
GET/HEAD requests for `doku.php` or `doku.php?id=home` redirect to that wiki's
homepage, while functional query parameters are kept. Private directories and
Git metadata remain inaccessible, and nested `.htaccess` protections apply.

CSS, JavaScript and other application assets are served from the local mirrors
or the current plugin overlay. Only native media fetches and pretty media URLs
are proxied upstream. For example, `/spp2115/media/projects/example.png` and
`/spp2115/lib/exe/fetch.php?media=projects:example.png` fetch from the SPP2115
production wiki; `/realpep/` media requests use RealPEP instead.

Media does not need to be copied into the mirrors. Query parameters and upstream
responses are preserved. Responses stay on the local origin, including images
used by canvas or downloads. All native media fetches go upstream, including
requests for media uploaded locally. Production access controls and thumbnail
signatures still apply: unsigned or locally signed resize requests may return
HTTP 412. Original media URLs do not need a resize token.

To override either upstream, set `SPP2115_REMOTE_MEDIA_URL` or
`REALPEP_REMOTE_MEDIA_URL` to an HTTPS wiki base without a trailing slash.
The defaults are `https://www2.meteo.uni-bonn.de/spp2115` and
`https://www2.meteo.uni-bonn.de/realpep`; no upstream setting is needed normally.
Apache verifies upstream TLS certificates.

After changing the Apache config, recreate the container to remount the file:

```bash
docker compose -f docker/compose.yaml up -d --force-recreate
```

Inspect the resolved configuration without starting a container:

```bash
docker compose -f docker/compose.yaml config
```

The health check requires both wiki homepages to respond successfully. Stop
both sites with `pnpm site:down`. PHP memory and upload limits remain configurable
through `PHP_MEMORY_LIMIT` and `PHP_UPLOAD_LIMIT`; `DEBUG_MODE=true` traces startup.
Production deployment remains separate from this local workflow.

---

## Command reference (quick lookup)

```bash
pnpm install --frozen-lockfile   # install — pnpm only
pnpm dev                         # Vite dev server, http://localhost:5173
pnpm build                       # tsc --noEmit (x2) + vite build -> dokuwiki-plugin/metcomponents/dist/
pnpm test                        # vitest run
pnpm test:watch                  # vitest, watch mode
pnpm test:coverage               # vitest run --coverage — report only, no enforced threshold
pnpm test:browser                # real-browser suite (builds fresh, then @playwright/test)
pnpm lint / lint:fix             # biome check . / biome check --write .
pnpm run lint:md                 # rumdl (markdownlint rules) over every *.md file
pnpm format                      # biome format --write .
pnpm run spellcheck              # typos over the whole repository
pnpm run tokens:generate         # regenerate generated-tokens.css from build.config.yaml
pnpm run check:plugin-info       # verify plugin.info.txt against package metadata
pnpm run check:bundle-size       # bundle-size + math-engine-isolation budgets (after any build)
pnpm site                        # build once and start both local wikis
pnpm site:down                   # stop the current local-site container
pnpm run check                   # main local quality gate
pnpm run changeset               # record patch/minor/major intent
pnpm run changeset:empty         # record an explicit no-release decision
pnpm run release:preflight       # non-mutating release readiness check
pnpm run release                 # validate candidate, then atomically publish
pnpm run storybook               # http://localhost:6006 — component reference
pnpm run storybook:build         # static build -> storybook-static/
pnpm run check:docs-examples     # docs fixture inputs current + React snippets type-check
pnpm run docs:fixtures:inputs    # rewrite tests/fixtures/docs/inputs.json from the descriptors
pnpm run editor-metadata:generate # refresh the committed React JSX declaration (and dist/ metadata)
```
