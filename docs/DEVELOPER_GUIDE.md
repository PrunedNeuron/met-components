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
  `.npmrc`'s `engine-strict=true` — a wrong version fails loudly at install
  time, not confusingly later);
- installs a pre-commit hook (`simple-git-hooks`, via the `prepare` script)
  that runs `biome check --write --staged` on every commit — auto-fixing
  what it can, blocking what it can't, before a bad commit ever lands.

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
pnpm run spellcheck          # cspell over every *.md/*.mdx file
pnpm test                    # vitest run — full unit suite
pnpm test:watch              # vitest — watch mode
```

`pnpm run spellcheck` (`cspell`, config in `cspell.json`) checks every
Markdown/MDX file — this project is documentation-heavy, and a typo in a
published Storybook page or a project doc is a real, easy-to-miss defect.
Project-specific vocabulary (component/prop names, instrument acronyms,
researcher names, DokuWiki/tooling terms) lives in `cspell.json`'s `words`
list — add a genuinely new term there rather than working around a false
positive; don't add a word that's an actual typo.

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

Adding `src/components/<name>/` needs: `<Name>.tsx` (the React component),
`<Name>.element.ts` (registers it via `defineMetElement`), `<Name>.css`, one
new one-line file in `src/entries/` (named after the custom-element tag,
imported side-effect-only from `bootstrap.ts`'s auto-discovery glob), and a
`.test.tsx`. Reuse `shared/frameProps.ts`'s `FrameProps`/`FRAME_PROP_SCHEMA`
if the new component shares Figure/FigureGrid's styling surface — see
`ARCHITECTURE.md` §3.

The one exception: a child component whose entire point is content it
doesn't own React-rendering — its own real, authored light-DOM children
(`<met-tab>`, `<met-carousel-slide>`) — should NOT use `defineMetElement`,
since its constructor unconditionally attaches a shadow root, and a shadow
root with no `<slot>` stops those children from being part of the rendered
tree at all the instant it upgrades. Use `custom-elements/defineMetLightElement.ts`
instead (see `Tab.element.ts`) for typed attribute↔property sync with no
shadow root and no render step; `CarouselSlide` predates this helper and
gets away with `defineMetElement` only because it renders nothing at all.

---

## 3. Testing in depth

| Suite | Command | Covers |
| --- | --- | --- |
| Unit (Vitest + Testing Library, jsdom) | `pnpm test` | Component logic, hooks, prop resolution — fast, no real browser |
| Real-browser (`@playwright/test`) | `pnpm run test:browser` | Real CSS layout, Shadow DOM, `<dialog>`, pointer/touch/wheel events, real chunk-loading, `@axe-core/playwright` accessibility scans — against the actual built `dist/met-components.js`, not source re-imported into a test file |
| PHP (`test-syntax.php`) | see below | `syntax/leaf.php`'s wiki-markup → attribute parsing/escaping, run against a real DokuWiki class |

`pnpm run test:browser` builds fresh first (`playwright.config.ts`'s
`webServer`), then serves the built plugin bundle alongside
`tests/browser/fixtures/`'s static HTML via `scripts/serve-browser-test-fixtures.mjs`.
Only needed when a change touches layout, Shadow DOM, the lightbox, or
pointer/touch behavior — CI's `browser` job runs it on every push/PR
regardless.

`test-syntax.php` needs a real DokuWiki checkout to run against locally —
CI does this automatically (`.github/workflows/ci.yml`'s `php` job); to run
it yourself:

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

**Verification standard for this project**: don't declare something fixed
because it typechecks or reads correctly — actually run it. For CSS/JS: a
real Playwright browser session, checking real computed styles/DOM/behavior.
For PHP: the standalone harness above. Before considering any task done:
typecheck clean, lint clean, full test suite passes, and for anything
touching rendering/CSS/PHP, real-browser or real-PHP-class verification
specifically of the thing that changed.

---

## 4. Updating documentation

**The component API reference is generated, not hand-written** — see
`ARCHITECTURE.md` §7 for why. In practice:

- **Changed/added a prop?** Update its entry in the matching
  `src/contracts/*.contract.ts` file (description, default, enum values,
  `configurableDefault`, ...) — this is what the Controls table's
  description/default/type, `<ComponentReference>`'s full reference table,
  and the DokuWiki/editor-tooling outputs (§13) all actually read (see
  `contractToArgTypes.ts`'s own comment on why it overrides
  `react-docgen-typescript`'s inference for exactly these fields). Also
  update the prop's own TSDoc comment (`/** ... */`) in
  `Figure.tsx`/`FigureGrid.tsx`/`Math.tsx`/`Carousel.tsx`/
  `CarouselSlide.tsx`/`shared/frameProps.ts` if the change affects it too —
  TSDoc still drives the TypeScript type itself and is what
  `react-docgen-typescript` falls back to for anything the contract
  doesn't override (e.g. a JSON-kind prop's inferred structural type).
  Editing only one of the two leaves the other stale. Run
  `pnpm run storybook` and check the Controls table and that component's
  own Reference/API section picked the change up correctly.
- **Want a new live example?** Add a story to the relevant
  `*.stories.tsx`, or a new `<Swatch>`/`<SwatchGrid>` demo (see
  `src/components/docs/Swatch.tsx`) in that component's `.mdx` page.
- **Adding a whole new documentation page?** Create `src/components/<Name>.mdx`
  (see any existing one, e.g. `Recipes.mdx`, for the `<Meta title="...">` +
  content pattern), then add its name to `.storybook/preview.tsx`'s
  `storySort.order` array and, if it belongs on the landing page, to
  `Introduction.mdx`'s card grid.
- **Illustrative imagery for a new demo?** Use
  `src/components/docs/sampleImages.ts`'s generators (dependency-free SVG
  data URIs) — never a real external image host — *unless* you're
  specifically extending the "Case Studies" page, which intentionally uses
  real published imagery from the live research wiki (see that page's own
  intro for the reasoning).

```bash
pnpm run storybook          # live preview while editing
pnpm run storybook:build    # static build -> storybook-static/ (hosted at https://met-components.pages.dev/, mirrored to GitHub Pages on push to main)
```

**Machine-readable component/docs manifests.** `.storybook/main.ts` enables
Storybook 10.6+'s built-in `features.componentsManifest` — every
`pnpm run storybook`/`storybook:build` also generates
`manifests/components.json` (every component's props, types, defaults,
and TSDoc descriptions, straight from the same `react-docgen-typescript`
extraction the Controls tables use) and `manifests/docs.json` (every MDX
page's raw content), with a human-browsable index at
`manifests/components.html`. No extra dependency - this is a config flag
on the `storybook` package already installed. Intended for tooling/AI
agents that want structured access to this library's API without
crawling rendered HTML; nothing in this project reads these back, so
they're purely an additional export, not something to keep in sync by
hand.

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

Docker can host any complete local DokuWiki site supplied through
`SITE_PATH`, for full-site testing beyond this repo's own `index.html`
stand-in. SPP2115 is the default:

```bash
HOST_UID=$(id -u) HOST_GID=$(id -g) pnpm site
```

This runs a complete `pnpm build`, then starts the Compose harness. The
current checkout's complete `dokuwiki-plugin/metcomponents/` directory is
mounted directly over `/var/www/html/lib/plugins/metcomponents` inside the
container. It is read-only in the container and is not copied into the
selected site's host checkout.

Use RealPEP instead with:

```bash
SITE_PATH=../../realpep/site \
  HOST_UID=$(id -u) \
  HOST_GID=$(id -g) \
  pnpm site
```

Inspect the fully resolved Compose configuration without starting a
container:

```bash
SITE_PATH=../../spp2115/site HOST_UID=$(id -u) HOST_GID=$(id -g) \
  docker compose -f docker/compose.yaml config
```

Stop the harness with `pnpm site:down`. See `README.md`'s "Local DokuWiki
integration" section for the sibling-checkout layout and mount details.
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
pnpm run lint:md                 # markdownlint-cli2 over every *.md file
pnpm format                      # biome format --write .
pnpm run spellcheck              # cspell over every *.md/*.mdx file
pnpm run tokens:generate         # regenerate generated-tokens.css from build.config.yaml
pnpm run check:plugin-info       # verify plugin.info.txt against package metadata
pnpm run check:bundle-size       # bundle-size + math-engine-isolation budgets (after any build)
pnpm site                        # build and start the SPP2115 local site
SITE_PATH=../../realpep/site pnpm site # build and start the RealPEP local site
pnpm site:down                   # stop the current local-site container
pnpm run check                   # main local quality gate
pnpm run changeset               # record patch/minor/major intent
pnpm run changeset:empty         # record an explicit no-release decision
pnpm run release:preflight       # non-mutating release readiness check
pnpm run release                 # validate candidate, then atomically publish
pnpm run storybook               # http://localhost:6006 — component reference
pnpm run storybook:build         # static build -> storybook-static/
```
