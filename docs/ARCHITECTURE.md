# ARCHITECTURE.md — what this project is, and why it's built this way

**Read this first if you're picking this project up with no other context —
a fresh developer or a fresh LLM session.** It answers "what is this, how is
it built, and why does it work the way it does." For **commands** — how to
actually run/test/release it — see [`DEVELOPER_GUIDE.md`](DEVELOPER_GUIDE.md)
instead; that file assumes you've read this one.

For the detailed history of how any given piece of behavior came to be (bug
reports, root causes, before/after measurements), see git log and PR
descriptions rather than this file — narrative belongs there, not here. This
document describes the current, settled state and the reasoning behind it.

---

## 1. What this project is

met-components is a standalone repository: repository root = package root.
SPP2115 and RealPEP are independent consumers of the complete DokuWiki
plugin this repository builds, not dependencies of it — see `README.md` for
sibling-checkout examples using Docker's `SITE_PATH`.

It's a small library of rich, interactive content components —
`<met-figure>`, `<met-figure-grid>`, `<met-math>` — authored in
React/TypeScript, compiled to native browser Custom Elements, and embedded
in a DokuWiki-based meteorology research wiki (University of Bonn,
SPP2115/CORSIPP/RealPEP/PROM projects — `www2.meteo.uni-bonn.de`) via a
small PHP syntax plugin. It lets researchers author rich figures, image
grids, and LaTeX math directly in wiki pages, using a plain-text DokuWiki
shorthand that expands server-side (PHP) into real HTML.

**Why this shape:** the deployment target is a DokuWiki server with no
Node/npm at runtime and no build step on the server itself. The project is
built locally/in CI, and only the build *output* ever touches the server.
Authors write wiki markup like `<met figure src="..." caption="...">`, the
PHP syntax plugin translates it to `<met-figure src="..." caption="..."></met-figure>`,
and a small loader script (injected via `TPL_METAHEADER_OUTPUT`) upgrades
that tag into a fully interactive component with its own Shadow DOM —
fetching only the code that specific page actually needs (see §2).

**Who authors content:** researchers writing wiki pages with figures, image
galleries, and inline/display math — mostly scientific figures, plots, and
multi-panel diagrams that benefit from lightbox viewing, captions with
LaTeX, and responsive layout. See the Storybook "Case Studies" page
(`pnpm run storybook`) for real examples pulled from the live wiki.

**Trust model:** edit access is restricted to fully trusted individuals —
currently almost entirely one person. This is why the caption sanitization
allowlist (`RichText.tsx`) stays reasonably permissive (real HTML in
captions is treated at the same trust level as the project's own
`htmlok`-style passthrough elsewhere) rather than locked down further, and
why `syntax.php`'s attribute handling is a generic safety net (blocking
event-handler attributes, escaping quote characters) rather than a strict
per-component allowlist.

### Technologies used, and why

| Technology | Used for | Why this one |
| --- | --- | --- |
| React 19 | Component implementation | Hooks fit the interactive-state-heavy components (zoom/pan, lightbox, expandable captions) well |
| TypeScript | Type safety across the whole codebase | Catches a real class of bugs before they reach a browser |
| Vite 8 (Rolldown-based) + Lightning CSS | Build tool, bundling, CSS transform | Fast Rust-based tooling; genuine multi-entry code-splitting (see §2) |
| `custom-elements/defineMetElement.ts` (project-owned adapter) | Wraps each React component as a native Custom Element | Full control over attribute-coercion/boolean-attribute correctness and constructable-stylesheet adoption, driven by each component's TypeScript contract — see §6 |
| DOMPurify | Sanitizes rich caption HTML | Defense-in-depth, not a hostile-author threat model (see Trust model above) |
| MathJax v4 (`@mathjax/src`) + KaTeX | Renders LaTeX math in captions and `<met-math>` | See §4 |
| `lucide-react` | All icons project-wide | One consistent icon set |
| `motion` | Entrance animations (`useEntranceAnimation`) | Small, tree-shakeable spring-physics animation, used only where scroll-triggered reveal is opted into |
| Vitest + Testing Library | Component-logic unit tests | Fast, jsdom-based — good for logic, not real layout/Shadow-DOM/pointer-event behavior |
| `@playwright/test` | Real-browser verification | jsdom can't see real CSS layout, `position: fixed`/`<dialog>` behavior, or genuine pointer/wheel/touch events — several real bugs in this project's history were only ever caught this way. A committed suite (`tests/browser/`, run in CI), not ad hoc scripts |
| PHP (DokuWiki plugin API) | `syntax/*.php`/`inc/component.php` (wiki markup → custom element tags), `action.php` (script injection) | The only files that run on the actual server; everything else is pre-built - see §10 |
| Biome | Linting + formatting | Fast, single tool for both; its rules-of-hooks and exhaustive-deps checks have caught real bugs, not just style nits |
| cspell | Spell-checking every `.md`/`.mdx` file | This project is documentation-heavy (a large Storybook reference, several project docs) — a typo in published content is a real defect. Project-specific vocabulary lives in `cspell.json`'s `words` list |
| Storybook 10 | Component API reference | Reads prop types/TSDoc directly from source via `react-docgen-typescript` — can't drift out of sync with the code the way a hand-written reference could. See §7 |

---

## 2. Architecture

```text
DokuWiki page markup
   <met figure src="..." caption="...">
        │
        ▼
dokuwiki-plugin/metcomponents/syntax/*.php  (PHP, parses
        │    <met ...>/<wc ...> tags - manifest-driven, nested containers
        │    supported - whitelists/escapes attributes; see §10)
        ▼
<met-figure src="..." caption="..."></met-figure>   (raw HTML in the page)
        │
        ▼
met-components.js  (~2KB loader, the ONLY thing every page fetches -
        │            loaded via action.php as <script type="module">)
        ▼
src/bootstrap.ts → scans the page for which met-*/wiki-* tags actually exist
        │           (+ a MutationObserver for content added later, e.g.
        │           DokuWiki's own live edit preview)
        ▼
Dynamically imports ONLY the matching chunk(s) - e.g. a page with just a
        │   figure never fetches Math's code or KaTeX/MathJax's font
        │   payloads at all
        ▼
Each *.element.ts registers its component via defineMetElement (the
        │   project-owned custom-element adapter - attribute coercion
        │   from the component's contract, adopts shared, pre-parsed
        │   CSSStyleSheet objects onto the new shadow root)
        ▼
Shadow DOM root, adoptedStyleSheets (not per-instance <style> tags),
    React renders inside
```

`src/register.ts` is the **dev-only** entry point (`index.html` loads it
eagerly for local iteration convenience, no code-splitting). `src/bootstrap.ts`
is the real, lazy, page-aware production entry — this split matters because
it's what lets a page pay only for the components it actually uses.

**Components** (`src/components/`): `figure/`, `figure-grid/`, `math/`,
`carousel/`, `carousel-slide/` — each is a folder with `X.tsx` (the React
component), `X.element.ts` (registers the custom element via
`defineMetElement`, builds its adopted stylesheet list), `X.css`
(component styles, imported as an inline string), and `X.test.tsx`
(Vitest + Testing Library). Carousel's actual heavy dependency (Swiper
Core, `shared/swiperEngine.ts`) is a plain static import of Carousel's
own already-lazy chunk, not a second, sequential dynamic `import()` —
`entries/met-carousel.ts` is the one lazy boundary a page pays for, only
when `<met-carousel>` is actually present (same "pay only for what a
page actually uses" principle MathJax/KaTeX's own engine modules follow
for math specifically); see `shared/swiperEngine.ts`'s own header
comment for why a second lazy hop inside that chunk would only cost the
first slide's image an extra network round trip with no isolation
benefit.

**Entry points** (`src/entries/`): one tiny file per custom element **tag
name** (named after the tag, not the component folder — they don't always
match). Each is a single side-effect import of its component's `.element.ts`.
This is the layer `bootstrap.ts`'s `import.meta.glob` discovers dynamically
— adding a new component means adding `Component/Component.element.ts` plus
one new one-line file here, nothing else needs to change.

**Shared code** (`src/shared/`): the lightbox system (`Lightbox.tsx`,
`useLightboxState.ts`, `useLightboxZoom.ts`, `useLightboxCaptionHeight.ts`,
`useLightboxCaptionWidth.ts`, `useScrollLock.ts`, `useExpandableCaption.ts`),
the rich-text/sanitization pipeline (`RichText.tsx`, `RichCaption.tsx`,
`useCaptionHtml.ts`,
`copyableMath.ts`, `useAttributionHtml.ts`), math rendering
(`mathRenderer.ts`, `mathConfig.ts`, `mathjax/`, `katexStyles.ts`), the
constructable-stylesheets machinery (`stylesheets.ts`), typed
custom-element events (`hostEvents.ts`, `customElements.d.ts`), shared
CSS tokens (`figure-base.css`), and small utilities (`frameProps.ts`,
`frameStyleVars.ts`, `imageIntrinsicSize.ts`, `plainText.ts` (strips HTML
to read-aloud-safe plain text - used to derive `alt` from a possibly-HTML
`caption`/`title`, deliberately much narrower than the caption pipeline's
own sanitize+render job), `useEntranceAnimation.ts`,
`useImageLoadStatus.ts`, `useImageDownload.ts`).

**Config foundation** (`src/config/`, architecture-overhaul phase 3):
`builtInConfig.ts` is the single code-owned object for every prop marked
`configurableDefault: true` across `src/contracts/*.contract.ts`, plus the
design-token/theme values already expressed in `shared/figure-base.css`/
`build.config.yaml` (colors, radii, motion) as a parallel structured
object — the goal (design.md's config-foundation invariant) is "delete all
runtime config and the library still works with sane defaults."
`config.types.ts` types the shape (`ConfigShape` for the always-fully-present
built-in object, `DeepPartial<ConfigShape>` for a real override), each
component's `*Defaults` type derived from that component's own props type
filtered to its contract's `configurableDefault: true` keys — not
re-derived from the contract entries' own (literal-preserving) shape,
which would silently infer single-literal types for any prop whose
contract declares a `default` (see that file's own header comment for the
concrete failure this avoids). `resolveDefaults.ts`'s
`resolveComponentDefaults()` deep-merges a component's built-in defaults
with an optional partial override, dropping an unknown override key with a
`console.warn` (once per key, never throwing — this project's established
degrade-gracefully policy); its `resolvePropValue()`/`ResolvedValue<T>`
implement design.md §20's provenance type — `"explicit"` always wins over
`"runtime"` always wins over `"builtin"`, with an explicit `false` never
collapsed into absence. `runtimeConfig.schema.ts` is a Valibot schema for
an untrusted runtime `config.yaml`/JSON payload, generated per-prop from
each contract's own `kind`/`values`/`min`/`max` metadata rather than
hand-written a second time. **Fully wired into actual rendering**:
`bootstrap.ts`'s `loadRuntimeConfigOnce()` validates a real runtime
config file (`conf/metcomponents.json`, inlined into the page head as data
by `action.php` — a missing/invalid file fails open to "no override",
never an error) before publishing `window.__MET_COMPONENTS_CONFIG_READY__`, which
`defineMetElement.ts`'s `connectedCallback` awaits once per instance
(fixing the first-paint-flash-against-builtin-defaults problem an earlier
version of this wiring had). Every `configurableDefault: true` prop is
then auto-injected from `getRuntimeConfigOverride()` (the genuine runtime
*delta* — see that function's own comment on why this, not
`getRuntimeConfig()`'s always-fully-materialized object, is the correct
source: injecting a fully-materialized builtin default as though it were
an explicit override would permanently mask a live CSS custom-property
cascade for theme-driven values). `Figure.tsx`/`FigureGrid.tsx`/`Math.tsx`
still keep their own inline destructuring defaults (cross-checked against
`builtInConfig.ts` by its own test suite) as the correct *fallback* below
the runtime tier — design.md §20's `explicit > runtime > builtin`
precedence, not something the runtime wiring replaces.

**Build**: Vite 8, multi-entry (`src/bootstrap.ts` is the one real entry
Rollup is told about directly; every component/vendor chunk is discovered
automatically via the dynamic `import()` calls inside it) → many small,
content-hashed chunks → `dokuwiki-plugin/metcomponents/dist/`. A
bundle-size budget script (`scripts/check-bundle-size.mjs`, wired into CI)
fails the build if the loader or any component chunk regresses toward
eager-bundling everything, and checks that both math engines' payloads stay
isolated to their own chunks. `scripts/prune-unused-math-engine.mjs` (the
last step of `pnpm run build`) then deletes whichever math engine's chunks
`build.config.yaml`'s `math.font` did NOT select — both engines' source
stays in the repo either way, but the losing branch's `import()` is
provably dead for a given build, so there's no reason it should ship
(reduces the default MathJax build from ~5.1MB to ~3.4MB). `.github/workflows/ci.yml`
performs validation/building and uploads the complete
`dokuwiki-plugin/metcomponents/` directory on tag pushes; production
deployment is intentionally a separate manual operation (see `RELEASING.md`).

**Testing**: Vitest + Testing Library (jsdom) for component logic;
`@playwright/test` for real-browser verification of things jsdom
structurally can't see — real CSS layout, Shadow DOM, `<dialog>`,
pointer/touch events, real chunk-loading behavior, `@axe-core/playwright`
accessibility scans (`tests/browser/`, `pnpm run test:browser`, run in CI's
own `browser` job). `dokuwiki-plugin/metcomponents/test-syntax.php` runs
against a real, pinned-tag DokuWiki checkout in CI's `php` job — the
maintained regression suite for `syntax.php` itself.

**Documentation**: the component API reference (props/attributes/behavior,
with live interactive examples) is auto-generated by Storybook directly
from the TypeScript source — see §7. There is no hand-maintained prop
reference to keep in sync.

---

## 3. The public components

- `<met-figure>` — a single image with caption, optional lightbox (zoom/pan), many styling props.
- `<met-figure-grid>` — a grid/row of images sharing a gallery lightbox (prev/next navigation, counter).
- `<met-math>` — standalone LaTeX rendering, via MathJax v4 by default (KaTeX as a build-time fallback — see §4).
- `<met-carousel>` — a fade-transition image carousel with captions, an
  optional call-to-action link per slide, autoplay, keyboard/touch
  navigation, and clickable pagination — a drop-in replacement for the
  plain-HTML/Swiper-CDN carousel wiki pages used to embed by hand. Built
  on Swiper 14 Core (`swiper` npm package, `shared/swiperEngine.ts`),
  confined to `<met-carousel>`'s own already-lazy chunk so a page without
  it never pays for Swiper — see §2's per-component lazy-loading
  discussion. Its only child is `<met-carousel-slide>` (a headless, data-
  only leaf — see `components/carousel-slide/CarouselSlide.tsx`'s own
  header comment); `Carousel.tsx` builds the actual rendered slide DOM by
  hand from each child's authored HTML attributes
  (`shared/useCarouselSlides.ts` - attribute-based, not the child's typed
  accessor properties, so this stays correct regardless of which of the
  two independently-lazy-loaded custom elements upgrades first) rather
  than through React JSX, since Swiper Core needs to directly own
  `.swiper-wrapper`'s children.
- `<met-card-grid>` / `<met-card>` / `<met-card-section>` — a generic,
  domain-agnostic card collection system (no `research-stay`/`project-card`
  component exists; the same three components express both a research-
  stays page and a projects page through props/variants alone). See §14
  for the full architecture, including why `<met-card-grid>` is the one
  collection component with no Shadow DOM at all.
- `<met-project>` / `<met-project-header>` / `<met-project-body>` /
  `<met-project-references>` — the project page shell and its optional
  sections. All four are light elements (no Shadow DOM) styled by plain
  attribute-selector CSS (`inc/project.css`, `inc/text.css`), so they work
  before any JavaScript runs. Justified prose follows one shared policy
  in `inc/text.css` for `<met-text>`, `<met-project>` and
  `<met-project-body>`: prose only (`justify-scope`), hyphenated, and
  start-aligned below `justify-min` (measured with an unnamed container
  query plus a viewport fallback). `<met-project-references>` styles a
  plain DokuWiki list and a `<met-bibliography>` identically through
  inherited properties and the `--met-bibliography-list-*` handshake
  custom properties (indent, gap, line height) that only the legacy
  bibliography variant reads.

FigureGrid has two mutually exclusive render paths per instance (never
both at once) — see §11 for the nested-composition one, and design.md
§7/§17 for the grammar that decides which applies to a given `<met-figure-grid>`.

Figure and FigureGrid share code rather than duplicating lightbox
JSX/logic — **if you find yourself editing the same logic in both, stop:
that logic almost certainly belongs in `shared/` instead.**

- **`shared/Lightbox.tsx`** — the one lightbox implementation both
  components use. Figure passes it a one-element image array (no
  prev/next/counter ever render); FigureGrid's gallery is the identical
  component with its full list.
- **`shared/useLightboxState.ts`** — the open/close/navigate state machine
  both use (index-based: "open" means "index is not null").
- **`shared/frameStyleVars.ts`** — the CSS-custom-property builder for the
  shared styling props (radius, shadow, accent, background, border, hover
  intensity/duration).
- **`shared/frameProps.ts`** — the shared TypeScript prop type
  (`FrameProps`), and `src/contracts/propGroups.ts`'s `FRAME_PROP_CONTRACT`
  — its contract-metadata equivalent, for the props both components
  declare identically. Spread `FRAME_PROP_CONTRACT` into a new component's
  `*.contract.ts` rather than re-listing props (see §2's "Architecture"
  prose and `src/contracts/componentContract.ts`).
- **`shared/useMathPreload.ts`** — shared math-engine-warmup pattern.
- **`components/figure/FigureCore.tsx`** — Figure's presentational half
  (markup only, no hooks/event-dispatch); `Figure.tsx` is the stateful
  wrapper around it. Exists so a future legacy-`images`-array data-item
  render path can reuse the exact same markup instead of a second,
  drifting copy — see §11.
- Directory structure is kebab-case matching the public tags:
  `src/components/figure/`, `src/components/figure-grid/`,
  `src/components/math/` (PascalCase filenames inside).

### Props — two ways to write the same thing

Every prop that used to require the flat `modifiers="natural fit outline"`
string also has discoverable, dedicated props (`fit`, `variant`,
`position`, `captionPosition`, `captionOverlay`) — purely additive,
`modifiers="..."` still works. Same pattern for `lightboxCaption="false"`
vs. the real-boolean `hideLightboxCaption`/`showLightboxCaption`. Full prop
reference: `pnpm run storybook` (auto-generated from the TypeScript source).

**Boolean attributes** (`zoomable`, etc.) support real HTML
boolean-attribute semantics (`<met figure zoomable>`, not just
`zoomable="true"`) — both through the DokuWiki `<met>`/`<wc>` authoring
layer (`inc/component.php`'s `parseAttrs()` - see §10) *and* for raw hand-written
`<met-figure zoomable>` HTML: `custom-elements/defineMetElement.ts`
implements this itself (presence-gated, not value-truthiness-gated
attribute parsing — see `custom-elements/propCoercion.ts`) rather than
depending on `@r2wc/core`, whose own parsing previously made this a real,
confirmed constraint (its `attributeChangedCallback` gates on `value ||
kind === "method"`, and `""` is falsy). An explicit `zoomable="false"` is
also respected as a genuine `false`, never collapsed into "absent" — see
§6.

### Design tokens & styling

Two-tier CSS custom properties in `shared/figure-base.css`: global
(`--met-color-*`, `--met-radius-*`, `--met-duration-*`,
`--met-easing-standard`, `--met-math-size`) and component tokens
(`--met-figure-*`) that default to referencing the globals but stay
independently overridable. `::part()` is exposed on `media`/`image`/`caption`
(Figure), `items`/`caption` (FigureGrid), and the lightbox internals:
`lightbox`, `lightbox-frame`, `lightbox-image`, `lightbox-caption`,
`lightbox-close` (including the chained `::part(lightbox)::backdrop` form).

`--met-math-size` (default `1.21em`, matching KaTeX's own default) controls
math size in KaTeX mode only — it has no effect under MathJax, whose sizing
is automatic via `matchFontHeight`.

**Build-time design-token configuration**: `build.config.yaml` is the
single source of truth (colors, border radii, animation durations/easing,
`--met-math-size`, `math.font`); `scripts/generate-design-tokens.mjs` reads
it and writes the checked-in `src/shared/generated-tokens.css`. Runs
automatically via `predev`/`prebuild`. **Never edit the generated CSS file
by hand.**

**Site design tokens as fallbacks** (scholarly components): where a
consuming site defines its own tokens (SPP2115's `lib/styles/user/tokens.css`:
`--list-item-gap`, `--list-line-height`, `--radius-*`, `--color-border`,
`--color-surface-subtle`), the bibliography and project references read
them *after* their own public `--met-*` properties and *before* the
built-in defaults, e.g. `var(--met-bibliography-radius, var(--radius-lg,
var(--met-radius-lg)))`. A bibliography then matches the site's own lists
and corners with no JavaScript and no site-side configuration, and a site
without those tokens gets the stock values. Site rules that style every
paragraph with two class names (`.dokuwiki .page p`) are out-ranked for
reference bodies in `inc/fallback.css` by specificity, never `!important`.

---

## 4. Math rendering: MathJax v4 by default, KaTeX as a build-time alternative

Both engines' code stays in the codebase, dispatched by a build-time config value:

- `build.config.yaml`'s `math.font` defaults to `"mathjax-newcm"`. Set it to
  `null` to fully restore KaTeX-only behavior — a live switch, not a
  one-way migration.
- `src/shared/mathConfig.ts` reads that value from `generated-config.json`
  once, at module scope (`MATH_FONT`).
- `src/shared/mathRenderer.ts` dispatches `<met-math>`'s single-expression
  rendering to whichever engine is configured; `src/shared/RichText.tsx`
  has its own dispatch for scanning mixed prose+math caption text (a
  different underlying primitive per engine).
- Both branches are reached only via dynamic `import()`, so only the one
  configured engine's code (and, for MathJax, only the one configured
  font's assets) ships in a real build — verified via `pnpm run check:bundle-size`.

**If touching math rendering, read `src/shared/mathjax/engine.ts` first** —
it documents why the direct/modular MathJax API is used instead of the
"combined component" bundles, the `clearMathItemsWithin`/`options.elements`/
`reset`/`renderPromise()` recipe, why MathJax's CSS needs `stylesheets.ts`'s
`updateSheet()` instead of `getSheet()`, and two real bugs fixed there (a
Vite `new URL(..., import.meta.url)` asset-rewriting gotcha, and a MathJax
internal-state crash when `<met-math>`'s `convertPromise()` path runs before
any caption's `renderPromise()` path has).

**Fonts are self-hosted**, not pulled from MathJax's jsdelivr CDN default —
`vite.config.ts`'s `mathjaxFontAssets` plugin copies the configured font's
woff2 files into `dist/mathjax-fonts/<font>/` at build time (and serves the
same files during `pnpm dev`), for the same "deploy path unknown at build
time" reason KaTeX's fonts are base64-embedded.

**Error handling is intentionally asymmetric**: KaTeX mode keeps
`<met-math>`'s original custom "LaTeX error: ..." red-bordered UI. MathJax
mode uses the engine's own default error handling, rendering its own inline
highlighted error indicator naming the specific problem.

A prior KaTeX-only bug worth remembering if math ever renders unstyled:
KaTeX's generated HTML must not be inserted into the DOM before its
stylesheet attaches to the shadow root — unstyled KaTeX has no usable
fallback and subscripts/superscripts can visually overlap. The stylesheet
attaches first; keep that order. Note that neither engine loads a units/degree-symbol
package (e.g. `gensymb`'s `\degree`) — write `^\circ` instead; see the
Storybook "Case Studies" page for a real example of this substitution.

---

## 5. The lightbox: native `<dialog>`, not a portal

`shared/Lightbox.tsx` renders a native `<dialog class="met-lightbox">`
directly inside the shadow root, shown via `.showModal()`/`.close()`.
Top-layer promotion resolves a real containment hazard: a `position: fixed`
lightbox inside a Shadow DOM breaks under any ancestor with
`transform`/`filter`/`contain` set — the previous portal-to-`document.body`
design existed only to route around that. `::backdrop` replaces what used
to be a separate backdrop div.

**Three confirmed platform gaps that shape the current code — don't
"simplify" these away without re-testing:**

1. Native focus-restore-on-close does **not** work for a `<dialog>` inside a
   Shadow DOM in Chromium — `restoreFocusRef`'s manual `.focus()` call is
   required.
2. Native autofocus-on-open targets the first focusable DOM-order
   descendant, not necessarily the close button — the explicit
   `closeButtonRef.current.focus()` call is required.
3. A modal `<dialog>` does not, by itself, stop the rest of the page from
   scrolling — `inert` blocks focus/click, not scroll-chaining (measured
   directly: a wheel/PageDown input still scroll-chains through to the
   document even with `overscroll-behavior: contain` set).
   **`useScrollLock.ts` is required, not redundant.**

One more minor, permanent quirk: Tab from the last focusable element inside
the dialog transiently lands on `<body>` for one step (mirrored on
Shift+Tab) before wrapping back on the next Tab — a Chromium quirk for a
shadow-DOM-hosted dialog's focus trap. Focus never actually escapes to page
content; still a strict improvement over no focus trapping at all.

A real jsdom gap, bridged the established way: jsdom implements
`HTMLDialogElement.open` but neither `.showModal()` nor `.close()` — see the
stand-in in `src/test-setup.ts` (same policy as the
`ResizeObserver`/Constructable-Stylesheets stubs there: a jsdom completeness
gap, not a signal to touch production code).

**Zoom/pan** (`zoomable`): scroll wheel zooms anchored on the image center;
click toggles 2× zoom anchored on the click point; drag pans, clamped to
keep the image in view; `+`/`-` buttons mirror the wheel; two-finger pinch
(touch) and arrow-key panning (keyboard, WCAG 2.2 SC 2.5.7) are both
implemented in `shared/useLightboxZoom.ts`. A download button saves the
full-resolution image (`fullSrc` if set) via a fetched blob.

**Current defaults worth knowing:**

- `fit="responsive"` (no crop) is the default whenever neither the `fit`
  prop nor `modifiers="natural"/"fit"` is set. `fit="cover"` (crops) is
  opt-in. Legacy attribute values `fit="natural"`/`fit="fit"` are
  permanently mapped to today's `responsive` for anything already published.
- `hideLightboxCaption` defaults to `true`; `showLightboxCaption` opts back
  in. The legacy `lightboxCaption="false"` string still works.
- `clickAction="lightbox"`/`zoomPan` were renamed to boolean
  `lightbox`/`zoomable`. Unlike the tag/prop aliases (permanent by policy),
  these two are genuinely temporary — tracked in `DEPRECATIONS.md` with
  their removal condition.
- Copying a caption or `<met-math>` expression containing rendered math
  copies the original LaTeX source, not the rendered output
  (`shared/copyableMath.ts`). If touching this: Chrome's
  `Selection.getComposedRanges()` retargets shadow-crossing selections to
  `document.body` — use `shadowRoot.getSelection()`/`getRangeAt(0)`
  instead, not `getComposedRanges()` (confirmed by direct testing, not
  theory).
- The lightbox caption has no expand/collapse toggle — it's always full
  content height and scrollable, with a fade mask plus a one-time
  scroll-hint animation when content overflows.
  `shared/useLightboxCaptionHeight.ts` computes a real, measurement-driven
  split between image and caption height (not a flat constant) so the
  image stays dominant without needlessly squeezing a caption that
  actually fits.

If you're touching lightbox sizing/caption-collapse/caption-width/centering
behavior, start from `shared/figure-base.css`'s `:host` block and
`.met-lightbox` rule (the grid structure), `Figure.css`/`FigureGrid.css`'s
`__lightbox-stage` rule, and `shared/useLightboxCaptionHeight.ts`/
`useLightboxCaptionWidth.ts`. `shared/useLightboxZoom.ts` itself does no
frame-sizing work, only zoom/pan and the image's own min-display-size floor.

A recurring gotcha worth remembering when debugging a rendering issue:
**verify the test harness before the library code.** Two real bugs traced
to the verification script itself (not the library) cost real time in this
project's history — a test image served with the wrong `Content-Type`,
which Chromium silently refuses to decode (0×0 natural size, `complete:
true`, easy to mistake for a layout bug), and a stray server/page port
mismatch.

---

## 6. Custom-element integration: typed and observable

`shared/customElements.d.ts` augments `HTMLElementTagNameMap`/
`HTMLElementEventMap`; `shared/hostEvents.ts` (dispatching via the
`container` `ShadowRoot` prop the custom-element adapter already injects
into every mounted component, unconditionally) fires `met-figure-open`/
`-close`, `met-figure-grid-open`/`-navigate`/`-close`, and `met-math-error`
as real, bubbling, shadow-crossing `CustomEvent`s. The event-timing logic
(in particular, `onClose` firing once the exit animation actually
finishes, not on the initial dismiss) lives in
`shared/useLightboxState.ts`'s three optional callbacks, shared by both
Figure and FigureGrid rather than reimplemented per component. See the
Storybook Introduction page's "Integration: listening for events" section
for the full event table.

**`custom-elements/defineMetElement.ts` is the one project-owned adapter
every `*.element.ts` module calls** - no component depends on a
third-party React-to-custom-element bridge directly, keeping that bridge
itself replaceable. It used to delegate this to `@r2wc/core` (via the
now-removed `shared/r2wcWithStyles.ts`), whose public
`R2WCRenderer<Props, Context>` extension point is exactly why that
delegation was possible in the first place - but `@r2wc/core`'s own
`attributeChangedCallback`/constructor parsing gates every attribute
read behind `value || kind === "method"`, and `""` is falsy in JS. That
silently treated a *present-but-empty* attribute exactly like an
*absent* one, breaking the native HTML bare-boolean-attribute idiom
(`<met-figure lightbox>` never parsed to `true` without a DokuWiki-side
rewrite into `lightbox="true"`) and any intentionally empty string value
(`alt=""`). `defineMetElement.ts` reimplements this ~150-line surface
directly instead - see its own header comment and
`custom-elements/propCoercion.ts` for the exact fix, which gates on
attribute *presence* instead. It also owns pre-upgrade property replay
(`custom-elements/upgradeProperty.ts` - a value assigned to a tag before
its definition has loaded survives being upgraded), `adoptedStyleSheets`
adoption, and registering the same implementation under a component's
canonical tag and its legacy `wiki-*` alias. Every prop's attribute
name, coercion kind, and reflection behavior comes from that component's
contract (`src/contracts/*.contract.ts` - see §2's "Architecture" prose
above and `src/contracts/componentContract.ts`'s own header comment),
not a hand-maintained schema object.

Attribute reflection is two separate directions, not one universal rule:
an authored HTML attribute always parses INTO its property (the initial
pre-upgrade read, and `attributeChangedCallback` on every later change) -
wiki-authored markup must always be able to set a prop's value, for every
prop kind. The other direction - a JS property assignment
(`el.images = [...]`) reflecting BACK to its attribute - is intentional
per prop, not automatic: `PropContractEntry.reflect` (defaulting to
`kind !== "json"` when omitted -
`componentContract.ts`'s `shouldReflectToAttribute`) opts a `kind: "json"`
prop like `images`/`figureDefaults` OUT of reflecting by default. A
structured value round-tripping through `JSON.stringify`/`JSON.parse` on
every JS-side update changes its own object identity for no benefit
(nothing reads the attribute back to notice), can be lossy for anything
JSON can't represent exactly, and costs real work for a large array -
none of which apply to a plain string/number/boolean/enum prop, where
reflecting stays the default and remains cheap and correct.

---

## 7. Documentation: Storybook is the reference, `docs/` is everything else

The component reference - every page, example, builder and API table - is
built by Storybook (`pnpm run storybook` / `pnpm run storybook:build`),
hosted at [met-components.pages.dev](https://met-components.pages.dev/)
(Cloudflare Pages, auto-built on every branch push) and mirrored to GitHub
Pages on push to `main` via `.github/workflows/storybook.yml`. It is
**contract-driven**: everything factual comes from the component contracts
(`src/contracts/`), not from TypeScript docgen, which is off
(`.storybook/main.ts` explains why).

### One model, one pipeline (`src/components/docs/model/`)

```text
DokuWiki source --parseDokuWiki--> DocNode tree --printDokuWiki--> DokuWiki tab
                                      |
                                   compile        (a port of syntax/*.php + inc/component.php)
                                      |
                              HNode tree (HTML AST) --printHtml--> HTML tab
                                      |            --printJsx---> React tab
                                      +--mountHNodes--> live preview (real elements)
```

- **`DocNode`** is the only builder state: components with their attributes
  exactly as written (an omitted attribute is an absent key, so "unset" and
  an explicit `false` stay distinct), and bodies by content model - child
  components, rich text, a figure body caption, flow content (a small,
  explicit DokuWiki subset) or phrasing content (table cells).
- **The parser** is a port of the plugin grammar. Anything it does not
  model - media, internal links, footnotes, smileys, ... - becomes a `raw`
  segment that keeps its text byte for byte and is marked unsupported:
  the DokuWiki tab still prints it, the HTML and React tabs say "render on
  a wiki" instead of approximating it. Unknown components, unclosed
  containers and invalid nesting are errors with positions.
- **The compiler is a verified port, not a specification.** It mirrors
  the PHP renderer function by function (attribute filtering by contract
  `security` category, `isSafeUrl`, structured `images[]` URL
  sanitization, the inline caption allowlist, cell markup, the scope
  stack, DokuWiki's typography and legacy tables) and is checked against
  the real renderer: `tests/fixtures/docs/inputs.json` (every docs
  example plus targeted edge cases) is rendered by
  `dokuwiki-plugin/metcomponents/test-docs-fixtures.php` with each pinned
  DokuWiki release, and the committed `expected/<release>.json` is compared
  structurally with the compiler's output in Vitest. CI fails on any
  mismatch, missing or stale entry and never writes fixtures
  (`MET_UPDATE_GOLDEN=1` regenerates them locally, from real PHP only).
  DokuWiki's typography tables come from the pinned releases themselves
  (`scripts/extract-dokuwiki-text-rules.mjs`, also checked in CI).
- **The React tab** is React 19 custom-element JSX - no internal React
  component is ever imported. How each prop is written follows React 19's
  rule (a property when `name in element`, else an attribute) and this
  library's adapter, verified in a real browser with the elements
  registered both before and after React renders
  (`tests/browser/react-binding.spec.ts`). Every docs example's React code
  is generated as a module, type-checked against the one generated
  declaration (`dist/met-components.d.ts`, committed copy in
  `src/components/docs/generated/`) and executed with react-dom against
  the real bundle (`tests/browser/react-snippets.spec.ts`).
- **The preview** mounts the compiled AST with `createElement` /
  `setAttribute` / text nodes only - never `innerHTML` - so editable
  source is treated as untrusted input and goes through the same filters
  production applies. Tags are registered on demand through
  `elementImporters.ts`, the same lazy modules a wiki page loads.

### Descriptors, builder and pages

- **Descriptors** (`descriptors/*.docs.ts`) hold what a contract cannot
  know: category, summary, examples (as DokuWiki source), presets, prop
  groups and editor overrides, child templates for "Add slide" and the
  parent context of structural children.
- **The builder** (`builder/`) is one component used everywhere: contract-
  generated controls (tri-state booleans, per-prop and global reset),
  a component tree with add / move / duplicate / remove, a grid editor for
  tables, the live preview at phone/tablet/full width on light or dark,
  and the three code tabs with copy and a source editor. Source editing
  has three explicit levels: invalid text keeps its errors and the last
  valid preview; valid text becomes the model; editing a control after
  pasting prints canonical source (formatting is normalized, content is
  not lost). `<Example>` is the same pipeline without the editing UI.
- **Pages** use one template (`page/DocBlocks.tsx`): Overview, Playground,
  Quick start, Examples, Composition, API, Behavior, Accessibility,
  Customization, Related. Composition, API (grouped props, events, CSS
  parts and custom properties) and the API index are generated from the
  contracts. Stories are thin: each is a docs example rendered through the
  same pipeline; stories that test something specific (viewports,
  failures, keyboard interaction, play functions) are kept as such.
- **Sample imagery** is generated SVG under `.storybook/public/samples/`
  (`scripts/generate-docs-samples.mjs`), so code tabs show short real
  paths. Case Studies is the one page that uses real published imagery.

### What keeps it honest

`docsCoverage.test.ts` derives every check from the registry: a descriptor
per contract, a template page and stories per public component, an editor
or a stated limitation for every prop, every example rendering to all
three formats, resolvable example ids and internal links, and no
hand-written `<met>` fences. The `storybook` Playwright project tests the
built site: the builders change real elements (Figure lightbox, FigureGrid
gallery, Carousel, Tabs, CardGrid, Table), copy and source editing work,
each page's HTML tab renders the same elements on a plain page with the
production bundle, and every page and story passes axe and fits a 390px
screen.

There is no hand-maintained prop reference to keep in sync - see
`DEVELOPER_GUIDE.md`'s "Updating documentation" section for the practical
workflow.

---

## 8. Backward-compatibility philosophy

This project has real, already-published content depending on it. The
established pattern for evolving anything wiki-authors can type:

1. **Tag/syntax renames**: old form keeps working permanently — not a
   deprecation window. (`wiki-figure`/`wiki-figure-grid`/`wiki-math` remain
   permanent aliases for `met-figure`/`met-figure-grid`/`met-math`; `<wc
   ...>` remains a permanent alias for `<met ...>`.)
2. **Prop/attribute changes**: add a new, better-named prop; keep the old
   one fully functional; make them additive/compatible, not conflicting.
3. Only remove/break something if there's a very strong reason, stated
   explicitly rather than done quietly.

This is why, e.g., `modifiers="card"` and `variant="card"` both exist and
do the same thing. `DEPRECATIONS.md` tracks the one narrower, genuinely
temporary category: a prop renamed for clarity where the *old* name is
meant to eventually be deleted once no published content still uses it —
distinct from the tag/syntax aliases above, which are permanent by policy.

---

## 9. Settled decisions (do not revisit without new information)

- **No `:dir()` in component CSS**: the build (Lightning CSS) lowers
  `:dir(rtl)` for older browsers to `:lang(...)` selectors, which never
  match a `dir="rtl"` attribute. A component that needs right-to-left
  styling sets its own attribute from its computed `direction` (Tabs:
  `data-rtl` on `.met-tabs__wrapper`).
- **Structured data lives in the head, not the XHTML**: figures and
  references are recorded in page metadata during the metadata render
  (`component.php` `recordComponent()`), and `action.php` emits one
  schema.org JSON-LD block on page views. Keeping it out of the rendered
  XHTML keeps the docs compiler's DokuWiki port (§7) free of it.

- **Visual design**: the current "Liquid Glass" (glassmorphism/blur)
  direction is a deliberate, explicit choice — not up for unprompted
  revision.
- **Naming**: the `met-` namespace is adopted project-wide, with the old
  `wiki-`/`dw-` names kept as permanent aliases for already-published
  content — see §8.
- **Carousel**: `<met-carousel>`/`<met-carousel-slide>`, built on Swiper 14 Core — see §3.
- **Trust model**: wiki editors are fully trusted individuals — informs
  `syntax.php`'s security design (a generic safety net, not a strict
  allowlist) and `RichText.tsx`'s permissive sanitization.
- **Math rendering engine**: MathJax v4 + New Computer Modern +
  `matchFontHeight` is the live default, with KaTeX kept as a
  fully-supported, one-line (`build.config.yaml`'s `math.font: null`)
  alternative rather than removed outright.
- **Institutional npm scope, promoting internal lightbox pieces to public
  components, a dedicated Storybook-alternative playground, chasing
  "latest" dependency versions**: all considered and explicitly declined.
- **Rearchitecting the custom-element bridge's boolean-attribute parsing**
  (previously declined here on the grounds that DokuWiki's own authoring
  syntax is `name="value"`-oriented, so `@r2wc/core`'s inability to parse
  a bare/empty boolean attribute wasn't a gap worth fixing): **revisited**
  as part of the architecture overhaul (design.md §9-10) — raw,
  hand-written `<met-figure lightbox>` HTML must behave like a normal
  HTML element independent of the DokuWiki layer, which is a real
  invariant beyond "what DokuWiki authors happen to type." See §6.
- **Dependency policy**: verify a package's actual current-stable status via
  real lookup before bumping it; a major jump is fine once it's actually
  been exercised against this repo, not adopted on the strength of its
  changelog alone. `typescript` is held at the 6.x line rather than 7.0
  despite 7.0 being current: 7.0 shipped without a compiler API, which
  broke Storybook's `react-docgen-typescript` build outright when tried
  here (see §7) — worth re-attempting once 7.1 restores it or Storybook's
  docgen no longer needs it, not before.

---

## 10. DokuWiki plugin: manifest-driven syntax subcomponents

`dokuwiki-plugin/metcomponents/` grew from one generic PHP class into
four small, purpose-specific ones (design.md's "one plugin-wide paragraph
type applies to every component" problem, and its nested-container
requirement, genuinely could not both be solved inside a single class -
see §5's invariants):

- **`syntax/leaf.php`** (`syntax_plugin_metcomponents_leaf`) - the
  **block-leaf** parser. `getType() = 'substition'`, `getPType() =
  'block'`. Matches every manifest component whose authoring model is
  `leaf`+`block` (Figure) - complete at its own closing `>`, exactly as
  before - *and* any `components`-model component's legacy leaf/data form
  (FigureGrid + a top-level `images` attribute - design.md §7/§17), at
  higher priority (lower `getSort()`) than `syntax/container.php`'s entry
  pattern for the same tag, so an `images`-bearing FigureGrid is
  recognized as a self-contained leaf and never offered to the container
  parser at all. Deliberately lives under `syntax/` rather than as a root
  `syntax.php` - see its own header comment: a DokuWiki release still in
  active use (2023-04-04a "Jack Jackrum", confirmed directly against a
  real checkout) only scans a plugin's `syntax/` subdirectory for its
  other components (`container.php`, `inline.php`) when the plugin has NO
  root `syntax.php` at all - `PluginController::getListByType()` there
  `continue`s past the subdirectory scan the moment a root `syntax.php`
  is found. A plugin with both silently loses the subdirectory components
  on that release with no error: `<met figure-grid>...</met>` and inline
  `<met math ...>` markup both rendered as plain/preformatted text.
- **`syntax/inline.php`** (`syntax_plugin_metcomponents_inline`) - the
  **phrasing-content** parser. `getType() = 'substition'`,
  `getPType() = 'normal'` (DokuWiki's "usable inside a paragraph, no
  break" combination). Matches every `leaf`+`normal` component (Math).
  Math stays in this group even with `display` set - `<met-math>` is
  both flow and phrasing content per the HTML Living Standard, so
  `display` is a purely visual mode, never a DokuWiki parser-structure
  switch (design.md §5) - confirmed directly against a real DokuWiki
  checkout, not assumed: `<met math tex="..." display>` parses inline,
  no paragraph break, exactly like the non-display form.
- **`syntax/container.php`** (`syntax_plugin_metcomponents_container`) -
  the **nested-container** parser (design.md §4.2's grammar:
  `<met figure-grid ...> ... </met>`). `getType() = 'container'`,
  `getPType() = 'block'`. Registers an `addEntryPattern()` per
  `components`+`block` manifest component (excluding any legacy-leaf
  discriminator attribute via a negative lookahead - belt-and-suspenders
  alongside the `getSort()` priority ordering above) and one shared
  `addExitPattern('</met>', ...)` in `postConnect()`. Overrides
  `accepts($mode)` **directly** (not the `getAllowedTypes()`/category
  mechanism `SyntaxPlugin`'s own `filterAllowedModes()` uses to exclude a
  plugin's own mode by default) - per design.md §31's explicit "works
  across older parser implementations and DokuWiki Mort" reasoning: a
  direct mode-name check is portable to whatever internal `accepts()`
  resolution a given DokuWiki version implements, where depending on
  today's specific category-registry mechanics would not necessarily be.
  Which modes `accepts()` recognizes is itself manifest-derived
  (`nestableModes()`, resolved through `inc/component.php`'s
  `nestableModesFor()`): the union of every `components`+`block`
  manifest entry's own `authoring.allowedChildren` (e.g. FigureGrid's
  `["figure"]`, from `figure-grid.contract.ts`), each resolved to its
  actual implementing DokuWiki mode name via a small, necessarily
  hardcoded (content, paragraph) -> mode-name table - DokuWiki
  fundamentally requires one real PHP class per Lexer-registerable
  content/paragraph shape, so that specific mapping can't itself come
  from the manifest, but WHICH COMPONENTS use which shape is manifest
  data the parser now genuinely reads rather than a second, independent
  hardcoded component list. Self-nesting (`self::OWN_MODE`) is
  unconditionally included regardless of what any manifest entry
  declares - a structural property of the container mechanism itself,
  not something a component's own `allowedChildren` needs to name (a
  FigureGrid's own list is just `["figure"]`, never itself). The
  innermost open container that a bare `</met>` closes is tracked via a
  small name stack kept in the `Doku_Handler`'s own per-parse status bag
  (`setStatus()`/`getStatus()`) during `handle()` - which runs once, in
  document order - not a static/instance property on the syntax class
  itself, which could leak state across unrelated parses in one
  long-lived PHP worker.
- **`syntax/rich.php`** (`syntax_plugin_metcomponents_rich`) - the
  **rich-body-caption** parser, matching every `rich`+`block` manifest
  component (CarouselSlide - the first real component to need genuine
  body content, not just attribute-sourced rich text) as ONE atomic
  `addSpecialPattern()` token, open tag through its own `</met>`, e.g.
  `<met carousel-slide src="...">A caption with <strong>real
  HTML</strong>.</met>`. `getType() = 'substition'`, `getPType() =
  'block'` - matching `syntax/leaf.php`'s own choice for the same
  underlying single-shot mechanism, NOT `container`/`stack` (this was
  originally assumed to need a genuine ENTER/UNMATCHED/EXIT container -
  see below for why that doesn't work). No entry/exit stack tracking is
  needed here at all, unlike `container.php`: the non-greedy
  `.*?</met>` in its own pattern means a match only ever consumes up
  through the FIRST `</met>` after its own entry, automatically leaving
  everything after that point - including an outer container's own
  subsequent `</met>` - untouched, which is exactly the "first `</met>`
  closes the slide, the next closes the carousel" behavior required,
  with no need to track what it's nested inside. The one real limitation
  this accepts: a rich-content component's body can never itself contain
  a nested met-component (the first literal `</met>` anywhere inside
  ends the match) - CarouselSlide never needs that (its contract
  declares no `allowedChildren`; a caption is rich text/HTML only).

  Named "rich", not the originally-planned "flow" - "flow" historically
  means genuine DokuWiki flow content (ordinary prose freely interleaved
  with nested block-level components), which this never actually was:
  the single non-greedy `.*?</met>` match above has no nested-component
  support at all. "rich" names what this actually is (an atomic rich-
  text/HTML body) without implying a capability it doesn't have. That
  genuine "flow" content model is now real too - see `syntax/flow.php`
  below, a deliberately distinct mechanism for a deliberately distinct
  need (a real sub-document, not an atomic caption).

  **SECURITY: the captured body is never emitted as live page HTML.**
  `render()` compiles it server-side into the SAME `caption` attribute a
  compact `caption="..."` form already uses, escaped through the exact
  same `buildSafeAttrString()` path every other attribute value goes
  through - never spliced into `$renderer->doc` as raw markup. This
  matters because a raw `<script>`/`<img onerror=...>`/`<style>`/
  resource-loading element inside a captured body would otherwise be
  real, parseable markup the BROWSER'S OWN HTML PARSER could act on the
  moment the page's raw HTML response reaches it - well before
  `<met-carousel-slide>` ever upgrades, and well before
  `sanitizeRichText()`/DOMPurify (`shared/RichText.tsx`) ever gets a
  chance to look at it. Compiling into an attribute instead means the
  browser only ever decodes an HTML attribute value into a plain JS
  string, never re-parses it as markup - DOMPurify remains the first and
  only place this content is ever turned into live DOM, for both the
  compact-attribute and body-content authoring forms alike, with zero
  duplicated sanitization logic in PHP. Body content wins over an
  authored `caption="..."` attribute when both are present (same
  priority rule `useCarouselSlides.ts`'s `readDescriptor` applies
  client-side for direct custom-element/JS authoring that skips this
  PHP compiler entirely) - resolved server-side here, so only one form
  ever reaches the page. See `test-syntax.php`'s own dedicated
  regression tests (including one with a real `<img onerror=...>` body)
  proving the compiled attribute is escaped, never live markup.

  **Why not a genuine container, confirmed empirically, not assumed**:
  an earlier version of this file used `container.php`'s own
  ENTER/UNMATCHED/EXIT mechanism (matching this section's own original
  "later phases" note below, since removed), returning the captured
  body text as a `DOKU_LEXER_UNMATCHED` instruction instead of
  discarding it. Even with `getPType() = 'stack'`, DokuWiki still
  wrapped that body text in a stray `<p>...</p>` - traced directly
  through `inc/Parsing/Handler/Block.php`'s own `process()`: it only
  ever skips automatic paragraph-wrapping for a plugin call whose OWN
  `$state` is `ENTER`/`EXIT`/`SPECIAL`, never `UNMATCHED`, regardless of
  `getPType()`. `DOKU_LEXER_SPECIAL` (what `addSpecialPattern()`
  produces) IS one of those recognized states, which is the entire
  reason the single-atomic-match design works where the container-based
  one didn't. Verified directly against real "Mort" and "Jack Jackrum"
  DokuWiki checkouts, not by code inspection alone - see
  `test-syntax.php`'s own dedicated regression test.
- **Composed tables** (`<met table>` with nested `<met table-head|body|foot>`
  > `<met table-row>` > `<met table-cell>`) - a *second authoring form* of
  the `table` component, compiled **on the server** to native table HTML,
  so it is valid without JavaScript and the browser never has to "repair"
  an invalid structure such as a custom element placed inside a `<table>`:

  ```html
  <met-table><div class="table"><table class="inline">
    <thead><tr><th scope="col">...</th></tr></thead>
    <tbody><tr><td>...</td></tr></tbody>
  </table></div></met-table>
  ```

  No new framework - three small extensions of the existing classes, all
  driven by the manifest:

  - `syntax/container.php` also handles the parts (`table-head`,
    `table-body`, `table-foot`, `table-row` are `components`/`block`
    containers with `allowedChildren`) and a second entry pattern for
    `table` itself, chosen by a lookahead on its first child
    (`composedWhenFirstChild`; `flow.php`'s own `table` pattern carries the
    mirrored negative lookahead, so exactly one form matches - the same
    idea as FigureGrid's `legacyLeafDiscriminators`). The composed table is
    therefore a components-only container: DokuWiki table syntax inside it is
    dropped, and a part inside a legacy table is rejected - the two forms
    cannot be mixed. `'block'` ptype means `Block::process()` opens no
    paragraph inside it, so no stray `<p>` ever lands between `<table>`,
    `<tbody>` and `<tr>`.
  - `syntax/cell.php` (`plugin_metcomponents_cell`) is the one new shape,
    `phrasing`/`block`: a sub-parsed container for a single cell, accepting
    only inline modes (`formatting` + `substition`, plus the inline met
    modes such as `<met math>`) and none of the typography substitutions, so
    `(c)` and `$f'(x)$` stay literal. It validates every attribute
    (`buildCellMarkup()` in `inc/component.php`) and compiles `align` to
    DokuWiki's own alignment classes and the rest to a validated inline
    `style`.
  - New optional contract/manifest fields: `element` (native tag),
    `allowedParents`, `onInvalid: "suppress"`, `requiredChildren`,
    `composedWhenFirstChild`, `partOf`. `allowedParents` is checked by
    `isChildAllowed()` against the nearest *valid* `components` frame, so a
    part under a `flow` scope (a legacy table, a tab) or at page level is
    invalid. `onInvalid: "suppress"` discards an invalid part's whole
    subtree through the same buffer-swap `flow.php` uses; a composed table
    without its required `table-body` is buffered and replaced by a
    comment. Every drop leaves a developer-facing HTML comment, and every
    part still opens and closes its scope, so the rest of the page is
    unaffected. The parts have no custom element, React component or entry
    file; their docs live on the Table page (`partOf`).

  `test-syntax.php` renders the composed syntax through the real parser and
  checks the output against the HTML content model (`tableStructureErrors()`);
  its P4 output is committed as `tests/browser/fixtures/table-composed.golden.html`,
  which the Playwright suite loads into Chromium and the Storybook example
  serializer (`tableExamples.ts`) is tested against.

- **Table presentation** (`inc/table.css`, `Table.element.ts`) - one shell,
  four variants, no per-column hacks. The element builds
  the shell `met-table > .met-table__shell`, holding
  `.met-table__scroll-wrap > .met-table__scroll > table` (the scroll region is
  DokuWiki's own `div.table`, reused) followed by `.met-table__caption`: the caption lives inside the shell, only the inner
  scroll region scrolls (and only then does it get `tabindex`/`role`), and
  the host is an inline-size container so type and padding scale with the
  component's own width (the 13-column P4 table fits from 620px up). One
  occupancy walk over the table (the same one `column-align` needs) writes
  the only markers CSS cannot derive from rowspan/colspan: `data-met-head`
  on header-tier rows, `data-met-group` (a|b) on group-header cells,
  `data-met-label` on the row-label column, `data-met-group-end` /
  `data-met-end` on cells that end a column group / the table. Everything
  else (rules, column lines, stripes) is native cell borders and
  `:nth-child(even of ...)`. Authored cell content is never rewritten, and
  `cell.php`'s inline `background-color`/`color` win over every CSS surface.
  Variants are `modern`, `academic`, `matrix`, `contrast` (`grid` = `matrix`,
  `bands` = `modern` + `striped`, resolved in JS to `data-met-variant`).
  Cells, headers and captions share `RichText.tsx` (`enhanceRichDom()` for
  the trusted server-rendered DOM, `RichText` for sanitized strings): links,
  auto-URLs, math through the single MathJax engine (KaTeX fallback) and
  copy-as-LaTeX.

- **`syntax/flow.php`** (`syntax_plugin_metcomponents_flow`) - the
  **genuine-nested-flow** parser, matching every `flow`+`stack` manifest
  component (currently just `<met-tab>`, TABS.md's Tabs feature) - a real
  DokuWiki container scope, closed by `</met>`, that admits ordinary
  document flow (paragraphs, headings, lists, links, tables, inline
  formatting, existing math syntax) FREELY INTERLEAVED with nested
  met-components, not just nested met-components alone (`container.php`)
  or one atomic non-parsed body (`rich.php`):

  ```text
  <met tab id="abstract" label="Abstract">
      Snowfall plays an important role ...

      <met figure src="..." title="Figure 1">

      More prose after the figure.
  </met>
  ```

  `getType() = 'container'`, `getPType() = 'stack'` - not `'block'`
  (`container.php`'s own choice): confirmed empirically, by tracing
  `dokuwiki\Parsing\Handler\Block::process()` directly, that a
  `'block'`-ptype plugin's ENTER closes any open paragraph but never
  reopens one afterward (correct for `container.php`, which never has
  literal prose directly after its own opening tag), while a
  `'stack'`-ptype plugin's ENTER *and* EXIT both reopen a paragraph
  immediately after themselves - exactly what real flow content needs,
  since prose can legitimately follow `<met-tab ...>` and `</met-tab>`
  alike (the documented convention for a plugin that "wraps other
  paragraphs," per `SyntaxPlugin::getPType()`'s own docblock, and the same
  choice the well-known third-party "wrap" plugin makes). This is a
  different `'stack'` than the one `rich.php`'s own header comment
  describes as an earlier, failed prototype for THAT file - that failure
  was never actually about block vs. stack, it was that the prototype's
  `accepts()` stayed as narrow as `container.php`'s met-components-only
  allow-list, so the entire body arrived as one opaque UNMATCHED run
  wrapped in a single stray `<p>` - see `flow.php`'s own header comment for
  the full trace.

  `accepts()` is **widened**, not narrowed - the opposite of
  `container.php`'s deliberately restrictive override. It admits every
  manifest-declared met-component (not a curated per-consumer
  `allowedChildren` list - a tab panel may nest `<met figure>`,
  `<met figure-grid>`, inline `<met math>`, even another `<met tabs>`;
  basic self-nesting working naturally is fine, a whole dedicated
  nested-tabs subsystem is explicitly out of scope) plus the real built-in
  DokuWiki mode categories that make up "ordinary flow content"
  (`paragraphs`, `baseonly`, `container`, `formatting`, `substition`,
  `protected` - deliberately excluding `disabled`'s raw/unparsed-passthrough
  semantics). These category names are read from the global `$PARSER_MODES`
  array rather than hand-listed or resolved through either DokuWiki
  version's own *current* category-resolution API - `$PARSER_MODES` is
  populated identically, under the same category keys, on both the
  pre-refactor mechanism (its native source) and the namespaced
  `dokuwiki\Parsing\ModeRegistry` (which explicitly mirrors into it "for
  third-party plugins that read the array directly") - the one genuinely
  version-portable way to ask "which modes exist in category X" this
  plugin's two supported DokuWiki releases both answer identically.

  A run of UNMATCHED text (real prose no accepted mode's pattern claims) is
  emitted as a genuine `cdata` instruction via `$handler->addCall('cdata',
  ...)`, not discarded the way `container.php`'s own UNMATCHED case is -
  `Block::process()` only ever special-cases a *plugin* call's own
  ENTER/EXIT/SPECIAL states, so real cdata participates in ordinary
  paragraph mechanics exactly like top-level page text.

  **A real structural bug found and fixed empirically**: DokuWiki's own
  heading mechanism (`\dokuwiki\Parsing\ParserMode\Header::handle()`)
  tracks "is a section currently open" as ONE page-wide flag on the shared
  `Handler` (`getStatus('section')`/`setStatus('section', ...)`), closed
  only by a later heading anywhere in the entire document or by
  `Handler::finalize()` at the very end of the whole parse - it has no
  concept of "this container's own scope." Left alone, a heading inside a
  `<met-tab>` panel opens a `section_open`/`<div class="levelN">` whose
  closing `</div>` leaks past this container's own `</met-tab>`. Fixed by
  saving the outer flag on ENTER, resetting it to `false`, force-closing
  whatever the container's OWN content opened on EXIT, then restoring the
  saved outer value - isolating this container's heading bookkeeping
  completely from the surrounding page's, with no separate sub-parse
  mechanism needed. See `flow.php`'s own `handle()` and `test-syntax.php`'s
  dedicated regression tests (a bare heading, multiple headings, a heading
  nested inside an outer page section, and a heading with no later heading
  anywhere in the document) for the exact reproduction and fix.

  **The server-rendered no-JS/progressive-enhancement fallback heading**
  (`<h3 data-met-tab-fallback-heading>...</h3>`, TABS.md §4) is emitted by
  `render()` immediately after `<met-tab ...>`'s own open tag, so it is
  genuinely present before any script runs - hardcoded to the one current
  "flow" consumer (`tab`) rather than a new manifest field, matching
  `rich.php`'s identical "don't build ahead of an actual need" call. Fixed
  at `<h3>` - a deliberate, "least-harmful" choice, since the real ambient
  DokuWiki heading depth at the point a `<met tab>` appears cannot be known
  here (CORSIPP's own page sections are `<h2>`, so `<h3>` sits one level
  deeper without any structural analysis of the surrounding page). Hidden
  by `<met-tabs>`'s own JS only once that container's full enhancement
  sequence succeeds - never on its own initiative, and never at all if
  enhancement fails, per §4/§5's "a partially-upgraded broken tab system is
  worse than an ordinary long document."

  **The pre-upgrade tab strip.** So the first paint already looks like the
  enhanced component instead of a stack of sections that snaps into tabs,
  `annotateTabsPreviews()` (`inc/component.php`, run on the finished
  instruction list in `PARSER_HANDLER_DONE`) gives each `<met-tabs>` whose
  tabs the component would accept a `data-met-preview` attribute and a
  `<nav>` of links to its panels (`#id`; a disabled tab is a plain label),
  and marks the tab it opens first `data-met-initial` - the same rules as
  `validateTabs()`/`resolveNextActive()`. Only tab sets with the default
  layout get one (`tabsPreviewMatches()`: horizontal, `soft`, `auto`
  density, content-sized, scrolling); site-wide defaults in
  `conf/metcomponents.json` that change it switch the strip off per request
  (`action.php`). `fallback.css` lays it out with the enhanced strip's
  geometry over the one open panel - or the panel a URL fragment points
  into, so following a strip link switches panels before the component
  loads - entirely inside CSS animations: when the chunk
  never loads, the animation ends (`--met-tabs-pending-timeout`, 8s) and
  the stacked fallback returns by itself; a `<noscript>` style
  (`inc/noscript.css`) cancels it for readers without JavaScript; Tabs
  removes `data-met-preview` as soon as it has decided, moving focus from a
  strip link to the selected tab. The docs compiler emits the same markup.
  **Server-rendered fallback images.** `fallbackImage()` (`inc/component.php`)
  renders a figure's image - and a legacy `images` grid's, the carousel
  slides' and a card's - as a plain `<img slot="met-fallback">` inside the
  component, with the same `src`/`srcset`/`sizes`, alt text from `alt`, the
  caption or the title, and `loading="lazy"` unless the author asked for
  `fetch-priority="high"`. No component renders that slot, so once upgraded
  the fallback is unassigned (not displayed, not in the accessibility tree)
  and the component's own `<img>` reuses the response; until the first
  React commit the adapter's placeholder slots keep projecting it
  (`defineMetElement.ts`). `withLocalImageSize()` fills in
  `intrinsic-width`/`intrinsic-height` for figures showing this wiki's own
  media. `fallback.css` gives the fallbacks roughly the enhanced layout.
  **Server-rendered text and links.** `fallbackText()` (`inc/component.php`,
  mirrored by the docs compiler) writes what a card, carousel slide or figure
  says and links to - heading/subtitle/link, title/caption/call-to-action,
  "**Title**: caption" with the title linked - as plain, escaped light-DOM
  HTML in `<div|p slot="met-fallback" data-met-fallback-text>`. Rich text
  is reduced to plain text and URLs pass `isSafeUrl()`, so no authored
  markup becomes live (the `syntax/rich.php` rule). It exists for crawlers
  and no-JS readers: `fallback.css` hides it with `display: none` from the
  first paint (no layout shift, no invisible focusable link), the upgraded
  component leaves it unassigned, and `inc/noscript-content.css` - only ever
  inside action.php's `<noscript>` style - shows it in the components' own
  styling, with a carousel as a scroll-snapping strip of every slide. When a
  chunk finally fails to load, `bootstrap.ts` marks the elements
  `data-met-unenhanced` and the block becomes screen-reader text that is
  shown while it holds focus. The fallback `<img>` keeps its caption/title
  alt: if the loader never executes at all (blocked, failed before
  `bootstrap.ts` runs), nothing marks the element and the text stays hidden,
  so the alt is then the image's only description. Known limits: after the upgrade, only the
  active carousel slide's caption is in the rendered (flattened) DOM; the
  other slides' text and links are in the HTML only. Rich caption formatting
  and math become plain text in the fallback. A lightbox made the default by
  site runtime config (unknown at render time) still gets a fallback link.
  Legacy `images`-attribute figure grids get no fallback text. A metadata
  card-section's label stays an attribute (shown by `card-section.css`'s
  `::before` before the upgrade): an extra light-DOM child would shift the
  section's `::slotted(:first-child)` margins once upgraded.
- **`inc/component.php`** (`metcomponents_component_manifest`) - the
  shared helper every syntax class above calls into: loads and caches
  `dist/component-manifest.json` (falling back to a small built-in known
  set if it's missing/corrupt - never emitting an arbitrary unvalidated
  element, design.md §50), `parseAttrs()`/`isSafeUrl()`/`isSafeSrcset()`
  (moved verbatim from the original single-class `syntax.php`, unchanged
  logic), and `buildSafeAttrString()` - the render-time attribute
  filter/escaper, now driven by each component's own manifest-declared
  per-attribute `security` category (`image-url`/`navigation-url`/
  `srcset`/...) instead of the two fixed `$urlAttributes`/`$srcsetAttributes`
  arrays the original class hardcoded. A future component's own
  URL-bearing attribute is protected automatically the moment its
  contract declares the right category - zero PHP changes needed, real
  Phase 14-style security consolidation, not renaming for its own sake.

**`dist/component-manifest.json`** (generated by
`scripts/generate-component-manifest.mjs`, run as part of `pnpm run
build` after `vite build` - its output lives under the gitignored
`dist/`, which `vite build`'s `emptyOutDir` would otherwise wipe if
generated beforehand, same reason `prune-unused-math-engine.mjs` also
runs post-build) is the single source every syntax class reads: each
component's tag/aliases, authoring content/paragraph model, FigureGrid's
`images` legacy-leaf discriminator, and per-attribute
kind/security - derived directly from `src/contracts/*.contract.ts`, so
adding a future component needs only its own `*.contract.ts`, no PHP
changes at all (design.md §50's "adding a future component normally
requires no PHP code change," now literally true for parser structure
and security categorization too, not just attribute passthrough).

**Testing**: `test-syntax.php` (§2's own note on this) now also covers
nested composition, self-nesting, the legacy-leaf discriminator
(including the "the word `images` appears inside a quoted caption"
false-positive case design.md §32 calls out explicitly), unclosed
containers, stray `</met>`, Math's inline paragraph behavior, and
`syntax/rich.php`'s own rich body-caption compilation (a captured body,
including one containing a real `<img onerror=...>` tag, lands only in
the escaped `caption` attribute, never as live page HTML; no stray
paragraph wrap; and a "components" container correctly nesting multiple
"rich" matches in sequence) - verified for real against a commit-pinned
DokuWiki "Mort" (`release-2026-07-14c`) checkout, the release
production runs, in CI's `php` job on PHP 8.4.28 (and, until production
moved to Mort, "Jack Jackrum" `release-2023-04-04a` on PHP 7.4), not by
code inspection alone, per
design.md §31's explicit "add a real nested-container PHP integration
test" requirement. The job also runs `pnpm run manifest:generate`
before copying the complete plugin tree into the checkout, since the
manifest is a build artifact the PHP layer needs but doesn't itself
produce.

The genuinely nested-met-components flow container this section once
called "not yet done" (design.md §6's original framing) now exists -
`syntax/flow.php` above, built for TABS.md's Tabs feature once a real
consumer (`<met-tab>`) actually needed ordinary DokuWiki content
interleaved with nested met-components, rather than ahead of an actual
need. `syntax/rich.php` still implements its own narrower "rich body
text/HTML, no nested met-components" shape deliberately - the two content
models solve genuinely different problems (an atomic caption vs. a real
sub-document) and neither should be generalized into the other.
`action.php`'s runtime-config
endpoint (§12) is the one piece of this plugin that's genuinely dynamic
PHP, not just a static asset injector - everything else it does is still
just injecting the JS loader.

---

## 11. FigureGrid slotted composition and the Figure parent/child event protocol

design.md Part VI's grammar: a `<met-figure-grid>` with a top-level
`images` attribute is the legacy, data-driven leaf form (`GridItem`,
unchanged); one without it is a **container** whose nested
`<met-figure>`/`<wiki-figure>` light-DOM children it renders and tracks
directly — the two paths are mutually exclusive per instance, decided
purely by which markup shape a given `<met-figure-grid>` actually uses
(see the PHP-side grammar this mirrors in §10). Nothing about a Figure
itself changes between standalone and nested use — a Figure never knows
which situation it's in, and neither has to.

**The problem**: the custom-element adapter only ever renders React
*inside* a component's own Shadow root (`defineMetElement.ts`) — a
`<met-figure-grid>`'s nested `<met-figure>` children live in its **light**
DOM, never passed down as a React prop. Discovering them, reacting to
them changing, and projecting each one into its own per-item wrapper
therefore needs real DOM APIs, not component props:

- **`shared/useFigureChildren.ts`** — finds a FigureGrid's
  `<met-figure>`/`<wiki-figure>` light-DOM children (via the injected
  `container.host`, same pattern as `shared/hostEvents.ts`), assigns each
  one a private, stable `slot` attribute, and reads their resolved
  `FigureDescriptor`s (below). `useLayoutEffect`, not `useEffect` — the
  very first sync must land before the browser's first paint, or a page
  that's pure slotted composition (no legacy `images` fallback at all)
  would flash FigureGrid's "no images provided" empty state for one frame
  before catching up to children that were already there. FigureGrid then
  renders one `<li><slot name="..."></slot></li>` per tracked child — the
  standard technique for "one wrapper element per slotted item," since a
  single unnamed `<slot>` would project every child into one place with
  no way to interpose per-item markup (`FigureGrid.css`'s
  `.met-figure-grid__item-figure` is a similar, smaller semantic fix: a
  bare `<figcaption>` directly under `<li>` isn't valid HTML, since
  `<figcaption>`'s only conforming parent is a `<figure>` — that wrapper
  is `display: contents`, zero visual/layout footprint, applied to the
  legacy `GridItem` path too).

  Each child's descriptor comes from `figureDescriptor.ts`'s durable,
  element-keyed `getFigureDescriptor()` store — NOT accumulated only from
  `met-figure-state-change` events this hook happened to be listening
  for. Figure and FigureGrid are independently lazy-loaded custom
  elements, so a child upgrading and reporting its initial state before
  its parent FigureGrid even connects is a normal, common ordering, not
  an edge case; Figure.tsx writes its resolved descriptor into that
  shared store BEFORE dispatching the event, so a late-attaching
  FigureGrid can read a child's current descriptor immediately on
  discovery, with the event only telling an already-mounted hook "re-read
  now, something changed." Slot assignment carries the same ownership
  discipline: the child's original `slot` attribute (or its absence) is
  recorded before the first overwrite and restored once this hook stops
  tracking that element (removed from the DOM, or this FigureGrid itself
  unmounting) — an internal wiring detail never permanently mutates
  author-controlled DOM state.

  **`figureDefaults`** (the FigureGrid prop) applies collection-level
  defaults to nested Figure children the same way — for any Figure prop
  marked `inheritable: true` on `figureContract`
  (`src/components/figure-grid/figureDefaults.schema.ts` derives and
  validates the key set from the contract, never hand-maintained), a
  child only receives the injected value when nothing more specific has
  already claimed that prop: no authored HTML attribute, and no JS
  property value beyond what this hook itself injected on a previous
  pass. Precedence: Figure built-in < runtime Figure default < FigureGrid
  `figureDefaults` < the child's own explicit value — the explicit tier
  wins durably, never clobbered by a later defaults pass, and a key
  `figureDefaults` stops mentioning reverts back to unset unless
  something else has since claimed it. Since a not-yet-upgraded custom
  element replays a pre-upgrade property assignment once it does upgrade
  (`upgradeProperty.ts`), this is correct regardless of whether a given
  child has upgraded yet when FigureGrid first discovers it.

**Parent/child coordination** — a Figure fires three events regardless of
whether anything is listening (`shared/figureEvents.ts`,
`Figure.tsx`'s own `useEffect`/`handleImgLoad`/`handleOpen`):

- **`met-figure-request-open`** (cancelable) — fired before a Figure
  would open its own lightbox. A FigureGrid that itself wants a shared
  gallery (its own `isLightbox`, unrelated to any child's own) listens on
  its host, intercepts this from a tracked child, calls
  `preventDefault()`, and opens its own shared `Lightbox` at that child's
  index instead — `dispatchHostEvent`'s `cancelable` parameter reports
  whether the caller should still proceed with its own default action, so
  a standalone Figure (nothing listening, or a FigureGrid that doesn't
  want a shared gallery) always proceeds exactly as if nested composition
  didn't exist. This is opt-in per FigureGrid instance, not automatic —
  a grid that doesn't request `lightbox` leaves every child to manage its
  own individual lightbox, completely unaffected by being nested at all.
- **`met-figure-state-change`** (not cancelable) — a `FigureDescriptor`
  (`shared/figureDescriptor.ts`): a Figure's read-only, gallery-relevant
  resolved state (`src`/`alt`/`ratio`/already-sanitized
  `lightboxCaptionHtml`/`lightbox`/`zoomable`/`maxZoom`/...), fired on
  mount and whenever it changes. This is what lets a listening FigureGrid
  build its shared gallery's image list without re-deriving any of
  Figure's own alt-text/caption-fallback/explicit-intent-vs-default
  resolution logic itself — every value has already been resolved past
  that once, by the Figure that owns it.
- **`met-figure-metrics`** (not cancelable) — a loaded image's natural
  pixel dimensions, once known.

The legacy `images`-array path's item type is `FigureSpec` (renamed from
`GridImage`), validated at runtime by
`components/figure-grid/figureSpec.schema.ts` — each raw entry from the
parsed `images` JSON is checked with Valibot; a structurally malformed
one (missing/wrong-typed `src`, an unrecognized `captionAlign`/`captionStyle`
value, ...) is dropped with a console diagnostic rather than rendering a
broken `<img>` or crashing the whole grid, the same "malformed entries
produce contained diagnostics" principle `propCoercion.ts`'s own JSON
parse-error handling already follows for the array as a whole.

**Converged onto Figure's own resolution logic**, not merely audited: the
legacy `images`-array path's `GridItem` still renders its own JSX (a
deliberate choice, not a placeholder — see below), but every piece of
*resolution* logic it needs now funnels through the exact same shared
functions `Figure.tsx` uses, rather than a second, independently-drifting
copy of each: `resolveFigureAlt`/`warnIfMissingFigureAltText`
(`shared/resolveFigureAlt.ts`), `resolveLightboxIntent`
(`shared/resolveFigureLightbox.ts`, the explicit/`clickAction`-alias
lightbox-intent formula), and `applyCaptionPositionAndOverlayModifiers`
(`shared/modifiers.ts`, the `captionPosition`/`captionOverlay`-to-
modifier-token mapping). `FigureSpec` gained the Figure capabilities that
were genuine gaps, not just documentation of them: `href` (link-wrap,
mutually exclusive with lightbox, same URL-safety policy as Figure's own
— see below), `ratio` (explicit CSS `aspect-ratio`, also the highest-
priority input to `layout="justified"`'s own row-packing math),
`lightbox`/`zoomable`/`maxZoom` (per-item, overriding
`figureDefaults`/the grid's own top-level value — see the gallery-
filtering note below), `captionOverlay`/`captionPosition` (per-item, a
lightbox-caption-visibility fallback chain, `showLightboxCaption`
(closing a real behavioral drift: the legacy path used to show a
lightbox caption by default whenever any caption was set, with no way to
opt in explicitly the way Figure's own hidden-by-default/
`showLightboxCaption`-opts-in formula works — now identical).
`figureDefaults` (previously slotted-composition-only) now applies
symmetrically to the legacy path too, with the same `Figure built-in <
figureDefaults < explicit item value` precedence.

Literal `FigureCore` reuse for `GridItem` (rendering the exact same JSX,
not just sharing its resolution logic) was deliberately not pursued —
`FigureCore`'s own class names are hardcoded to the `met-figure` BEM
prefix, and its `.met-figure-container` wrapper carries real
`@container`-query layout for standalone float/side/full-bleed
positioning that has no meaning for a grid cell already positioned by
the grid/row/justified algorithm; forcing literal reuse would mean either
a risky wholesale class-prefix templating scheme (introducing its own
collision risk — `${prefix}__caption` on a per-item element would
collide with the grid's own already-existing shared-collection-caption
class of the same shape) or gating half of `FigureCore`'s own CSS behind
conditionals that only make sense for one caller. `GridItem`'s own
`met-figure-grid-item` BEM block (a third, deliberately separate
namespace from `met-figure-grid` and `met-figure-grid__item` — see
`FigureGrid.css`'s own comment) achieves the same "one behavior, two
thin rendering adapters" outcome with none of that risk. Per-image
`variant`/`radius`/`shadow`/border overrides remain figureDefaults-only
(collection-wide), not per-item fields — real per-photo chrome overrides
in a legacy JSON gallery judged low-value relative to the scope this
would add; an author who needs that level of per-image styling richness
already has the full escape hatch nested `<met figure>` children provide.

**Gallery index filtering** (both the legacy `images`-array path and
slotted composition): only lightbox-participating items enter the shared
gallery's index/navigation — `FigureGrid.tsx`'s `participants`/
`galleryIndexForFullIndex` translate a trigger's position in the full,
unfiltered item array into its position within the filtered
participating subset before ever calling `open()`/`goTo()`, so a
non-participating item (an explicit per-item `lightbox: false`, or a
slotted child whose own independently-resolved lightbox is `false`) is
skipped cleanly rather than leaving a gap in the gallery's numbering.

**`layout="justified"`** (design.md's grid-API-cleanup, a third layout
mode alongside `"grid"`/`"row"`) is a real Flickr-style justified-gallery
algorithm, driven by its own dedicated `targetRowHeight` prop - `"row"`
has no equivalent fixed/target-height prop of its own (see the
balanced-row entry below): the two once shared one `rowHeight` prop that
`layout="justified"` silently repurposed as its own solved-for target,
which read as the same concept as row mode's fixed height while actually
meaning something different, so they were split once that ambiguity was
found, and `rowHeight` was later removed outright once `layout="row"`
itself stopped being a fixed-height mode at all.
`shared/justifiedLayout.ts`'s `computeJustifiedLayout()` is a
pure function (ratios + container width + target row height + gap in →
per-item pixel boxes out, packed into as many full-width rows as needed,
a trailing sparse row left at target height, not stretched, rather than
blown up) with no DOM dependency of its own, which is what makes it
directly unit-testable; `shared/useJustifiedLayout.ts` is the
measurement half, a `ResizeObserver` on a **callback ref** (not a plain
`useRef` + one-time `useLayoutEffect`) - deliberately, since
FigureGrid's own slotted-composition mode doesn't render its real `<ul>`
on the very first commit at all (that first render is the "no images
provided" error state, before `useFigureChildren` has found anything) -
a one-time effect would permanently miss a container that only appears
on a later render. Works identically across both of FigureGrid's render
paths: a slotted child's ratio comes from its own already-reported
`FigureDescriptor.ratio` (live-updated once its image loads); a legacy
`FigureSpec` entry's from `intrinsicWidth`/`intrinsicHeight` (added
alongside `width`/`height` specifically for this), falling back to
`width`/`height` and then a plain square when neither is given.

**`layout="row"`** was originally "every image in a row shares one fixed
media height (`rowHeight`), widths follow aspect ratio" - a mode that,
among other problems, could actually wrap onto multiple lines (it
inherited `flex-wrap: wrap` from the base items container despite being
documented as a single unwrapped row) and let a per-item caption's own
minimum-width floor make that item's `<figure>` wider than its own
image. It was redefined into a real **balanced row of complete
figures**: every item's TOTAL rendered height - image and caption
together, not just the image - is solved to match every other item's,
so the row's figures align at both the top and bottom edges even when
aspect ratios and caption lengths genuinely differ; each image keeps its
own real aspect ratio (scaled, never cropped); and each caption is
constrained to exactly its own image's width by construction (both are
set from the same solved per-item pixel width), which is what makes the
old independent caption-minimum-width overflow structurally impossible
rather than something the stylesheet has to separately defend against.
`shared/useRowBalanceLayout.ts` is this algorithm - unlike justified
layout, there's no closed-form answer from aspect ratios alone (a
caption's rendered height depends on the width it wraps to, which is
exactly what's being solved for), so it's a real measured fixed-point
iteration instead: a closed-form target total-figure height is solved
per pass from every item's last-measured "non-image" height, applied as
each item's new pixel width, then re-measured (each item's own outer
`<li>` is watched with a `ResizeObserver` - not its caption specifically,
which is what lets the same algorithm work identically for a legacy
`GridItem` and for a slotted `<met-figure>` child's own separate Shadow
DOM, with no special-casing or cross-shadow-boundary CSS custom
properties needed for either) - repeating until the solved widths stop
changing (real caption text only re-wraps at a handful of discrete
width breakpoints, so this normally converges in 2-4 passes) or a hard
iteration cap is hit. A genuinely narrow container falls back to a
deliberate, JS-measured one-column stack (`isStacked`, driving
FigureGrid.css's own `--row-stacked` modifier class) rather than
accidental wrapping. `rowHeight` (the old fixed-height prop) was removed
from the public contract entirely once row mode stopped being a
fixed-height concept - there is nothing left for it to configure.

---

## 12. The runtime-config pipeline

design.md's runtime-config pipeline / implementation.md Phase 9: a site
admin can override component defaults and theme tokens for a whole
DokuWiki install without touching this plugin's own files (which a
future plugin update would overwrite) or rebuilding the JS bundle at
all. Every piece fails open - a missing/malformed/unreachable config
leaves every component exactly as if the pipeline didn't exist, never a
broken page.

- **`dokuwiki-plugin/metcomponents/action.php`** - also adds
  `Access-Control-Allow-Origin: *` to `lib/exe/fetch.php` responses for
  media anonymous users may read (`MEDIA_SENDFILE` hook), so the lightbox's
  download button (`shared/useImageDownload.ts`, which `fetch()`es the
  image to save it under its real filename) also works on a page served
  from another origin. A cross-origin `fetch()` sends no cookies, so this
  exposes nothing beyond what is already publicly readable.
- **`dokuwiki-plugin/metcomponents/action.php`** - writes
  `DOKU_INC/conf/metcomponents.json` (optional) into the page head as a
  small classic (non-module) inline script setting
  `window.__MET_COMPONENTS_CONFIG__` to its JSON, right before the
  loader's own `<script type="module">` tag - a plain global rather than
  a `data-*` attribute, since `document.currentScript` is `null` for
  module scripts per spec. Only well-formed JSON is emitted (escaped with
  `JSON_HEX_*` so it stays inert inside the script), and nothing at all
  without a usable file, so components then render immediately with
  their built-in defaults. Inline data rather than a URL to fetch:
  components defer their first render until the config is applied, and
  a separate request (a whole second DokuWiki bootstrap, bounded only by
  an 8 s timeout) used to sit on that critical path on every page.
  `conf/metcomponents.json` lives in DokuWiki's own site-wide `conf/`
  directory (not this plugin's own folder) so it survives a plugin update
  untouched, the same way `conf/local.php` does for DokuWiki core
  settings. The same data is still served at
  `lib/exe/ajax.php?call=metcomponents_config` (`AJAX_CALL_UNKNOWN`, with
  `Cache-Control: no-cache`) for embeddings that set
  `window.__MET_COMPONENTS_CONFIG_URL__` themselves.
- **Page-level CSS** - `inc/fallback.css` (pre-upgrade/no-JS structure)
  and the light-DOM component stylesheets (`text.css`, `project.css`,
  `table.css`, `card-grid.css`, `card-section.css`), listed in cascade
  order in `inc/stylesheets.json`, after the generated `inc/tokens.css`
  (the design tokens on `:where(:root)`, deferring to the site's own).
  `pnpm run build` (`scripts/build-plugin-css.mjs`) writes each one
  minified and content-hashed into `dist/chunks/` plus
  `dist/css-map.json` (file -> the component tags it styles), and the
  full bundle `dist/met-components.css`. On a normal page view
  `action.php` imports only the core sheets (tokens, fallback, text) and
  the sheets of the light-DOM components the page's metadata records - a
  page without a table never downloads table.css; each file is cached for
  a year and shared across pages. Without a component list (another
  action, older metadata) it imports the full bundle; a checkout without
  a build falls back to inlining the source files.
- **`src/bootstrap.ts`** - once the page's first recognized `<met-*>`/
  `<wiki-*>` tag is found (not unconditionally at module top - this
  loader script is injected on *every* page, so a page using none of
  these components would otherwise pay for nothing), applies the inline
  config data (`applyRuntimeConfig`) - or, without it, kicks off
  `loadRuntimeConfig(url)` - (via a dynamic import of
  `shared/runtimeConfigStore.ts`, which is what actually keeps a tag-less
  page from paying for this module's real weight - Valibot plus every
  component's own contract, for schema validation) and publishes the
  resulting promise synchronously as `window.__MET_COMPONENTS_CONFIG_READY__`,
  started deliberately BEFORE the component's own chunk load in the same
  function - this ordering (not a race between the two) is what lets
  `defineMetElement.ts`'s `connectedCallback` reliably find this global
  already set the moment any instance connects, however the two
  competing dynamic imports actually resolve. Still fire-and-forget at
  this specific call site (`upgrade()` doesn't await it) - the waiting,
  scoped to one instance's first render only, happens in
  `defineMetElement.ts` instead (below). Never rejects even if the
  dynamic import of the config-store module itself fails outright (a
  distinct failure mode from `loadRuntimeConfig`'s own already-fail-open
  fetch/validation errors) - every consumer of this global only needs
  "settled, one way or another."
- **`src/shared/runtimeConfigState.ts`** - the live config state
  (current merged config, site override, change subscription), with no
  validator: this is what every component statically imports. Only
  `runtimeConfigStore.ts` (below) commits validated data into it, so the
  validator stays out of every component chunk (enforced by
  `scripts/check-bundle-size.mjs`).
- **`src/shared/runtimeConfigStore.ts`** - `loadRuntimeConfig(url)`
  fetches, validates (`config/runtimeConfig.schema.ts`'s Valibot schema,
  built from each component's own contract - the same "contract is the
  one source of truth for a prop's shape" principle
  `custom-elements/defineMetElement.ts` and `contractToPropSchema`
  already follow), and deep-merges the result onto the current config
  (starting from `builtInConfig.runtime`) - any failure at any step
  (network, non-2xx, invalid JSON, schema validation) leaves the current
  config untouched, logged as a `console.error` diagnostic, never
  thrown. `getRuntimeConfig()` reads the current, fully-materialized
  config (builtin defaults included, always); `getRuntimeConfigOverride()`
  reads ONLY the genuine delta a successful load actually contributed -
  `undefined` until the first one succeeds, regardless of how long
  `getRuntimeConfig()` has already carried the builtin default. This
  distinction is load-bearing, not cosmetic (see `defineMetElement.ts`
  below for why). `subscribeRuntimeConfig(listener)` is notified once per
  successful load (never a failed one).
- **`custom-elements/defineMetElement.ts`** - where the resolved config
  actually reaches a component, in three independent ways:
  - **First-paint timing**: `connectedCallback` awaits
    `window.__MET_COMPONENTS_CONFIG_READY__` (once, for an instance's
    first render only) before painting, whenever bootstrap.ts has a
    config fetch genuinely under way - eliminates the "paints with
    built-in defaults, then immediately snaps to the site's real
    configuration" flash for content already in the DOM when it upgrades.
    A reconnect never re-defers (by then the page's one fetch has long
    since settled either way), and the promise always eventually settles
    (fail-open on every real error), so this never hangs a render
    indefinitely under normal conditions. Absent the global entirely
    (Storybook, tests, a future non-DokuWiki embedding) - the first
    render simply proceeds immediately, same as if this pipeline didn't
    exist.
  - **Theme tokens** (`shared/runtimeTheme.ts` builds a `:host { --met-color-accent: ...; }`
    rule from `RuntimeTheme`): appended to every component's
    `adoptedStyleSheets`, as the *same* cached, mutable `CSSStyleSheet`
    instance every component adopts (`shared/stylesheets.ts`'s
    `getSheet`/`updateSheet`, the identical pattern MathJax's own
    adaptive CHTML stylesheet already uses) - `loadRuntimeConfig`
    mutates that one sheet in place on a successful load, and every
    already-mounted instance picks up the new theme live, with no
    re-render needed. Deliberately a `:host` rule (not a page-level
    `:root` one): a rule that directly targets an element always beats
    mere inheritance from an ancestor regardless of either's
    specificity, so only another directly-targeting rule (this one,
    appended after each component's own base stylesheet so it wins the
    equal-specificity source-order tiebreak) can actually override the
    component's own built-in token defaults. Reading `getRuntimeConfig().theme`
    here (the fully-materialized value, not the override) is correct for
    this specific case, unlike component defaults below - the builtin
    theme values genuinely ARE the right CSS fallback, so there's no
    masking risk to guard against.
  - **Component defaults**: every `configurableDefault: true` contract
    prop *not* flagged `contextDependent` (`componentContract.ts`'s
    `autoInjectableDefaultKeys()`) gets substituted in at render time
    whenever the prop itself is `undefined` AND a site genuinely
    configured it - sourced from `getRuntimeConfigOverride()`, NOT
    `getRuntimeConfig()`. This distinction fixes a real theme-masking bug:
    several props (Figure's `accentColor`/`background`/`radius`/
    `hoverDuration`) have a builtin fallback that's itself only a
    reference to a theme custom property; injecting `getRuntimeConfig()`'s
    always-present, fully-materialized value would pin that prop's own
    CSS variable to a frozen snapshot, permanently masking a later
    `theme.colors.*` override for every instance that never configured
    the prop itself. Reading only the genuine override leaves an
    unconfigured prop genuinely absent, so the component/CSS's own
    builtin fallback keeps resolving through the cascade normally - only
    a real site override ever becomes a concrete injected value,
    indistinguishable from that value having been authored directly
    (design.md §20's "runtime sits between builtin and explicit"). A
    `contextDependent` prop (Figure's `lightbox`/`captionAlign` - see §11
    and that field's own comment in componentContract.ts) is deliberately
    left alone by this generic mechanism and handled by the component
    itself instead, via the `runtimeDefaults` prop - injected
    unconditionally as a prop slot (same pattern as `container`), but
    `undefined` unless a site genuinely configured this component, for
    the identical masking reason. Every connected custom-element instance
    also subscribes to config changes and re-renders on one, for a
    second or later `loadRuntimeConfig()` call (or a slow first one
    outliving the first-paint wait above) that resolves after this
    instance already rendered.

---

## 13. Editor tooling outputs (`custom-elements.json`, VS Code custom data)

`scripts/generate-editor-metadata.mjs` (implementation.md Phase 11, run
as part of `pnpm run build`, same "reads the contracts via Vite's SSR
loader, writes into `dist/` after `vite build`" pattern
`generate-component-manifest.mjs` established - see §10) generates three
files from the same `src/contracts/*.contract.ts` source, for three
different tools:

- **`dist/custom-elements.json`** - the community "Custom Elements
  Manifest" (CEM) v1.0.0 format, the closest thing to a standard
  machine-readable description of a custom-element library.
- **`dist/html-custom-data.json`** - VS Code's own simpler "custom data"
  format, which its built-in HTML language feature reads directly for
  attribute-name/value autocomplete and hover docs - not every editor
  integration reads CEM directly, but this is what VS Code itself ships
  support for out of the box.
- **`dist/met-components.d.ts`** - React 19 JSX types for every tag and
  alias (an augmentation of `react`'s `JSX.IntrinsicElements`), with each
  prop typed the way the docs' React tab writes it (see §7). The committed
  copy in `src/components/docs/generated/` is what the docs' React snippets
  are type-checked against; `--check` (part of `check:generated`) keeps it
  current.

All three are derived, not hand-maintained - every prop's attribute name,
type (an enum's `values` becomes a real quoted-string union, e.g. `"left"
| "center" | "right"`), default, and description come straight from its
contract entry, and a contract's `events`/`slots`/`cssParts`/
`cssProperties` blocks map directly across. An event's own `detail`
description is embedded into the CEM entry's own type text
(`CustomEvent<{ index: number }>`, not just a bare `CustomEvent`) when it
reads as a literal type/object shape; `cancelable` has no dedicated field
in the CEM v1.0.0 `Event` schema, so it's folded into the human-readable
description instead of inventing a non-standard field. A contract's
canonical tag and every alias (`met-figure`/`wiki-figure`, ...) each get
their own tag/export entry pointing at the one shared declaration,
matching `defineMetElement.ts`'s own "one constructor factory, several
registered tags" reality. Deliberately excludes `container`/
`runtimeDefaults` (§9, §12's own internally-injected props - never part
of any contract's `props`, so naturally absent here too) and every
DokuWiki-authoring-only concern (§10's authoring content/paragraph model),
since this is a completely different consumer (a browser-tooling/editor
author, not the DokuWiki PHP layer), described from the same source of
truth rather than a second hand-maintained copy of it.

Both this script and `generate-component-manifest.mjs` load the exact
same contract list from `src/contracts/registry.ts`'s `componentContracts`
array - the one canonical, deterministically-ordered place that actually
enumerates "every component this library ships." Before this existed,
each script independently hardcoded the same three-contract
`Promise.all([...])` import list, which worked only as long as someone
remembered to update both whenever a component was added; adding a
fourth component now only means adding it to `registry.ts`.

`pnpm dev`'s own `predev` step (alongside design-token generation)
regenerates `dist/html-custom-data.json` so it's never more than one dev-
server restart stale; `.vscode/settings.json`'s `html.customData` points
VS Code's built-in HTML language feature at that file directly, giving
hover docs and attribute autocomplete for `<met-*>`/`<wiki-*>` tags in
any `.html` file opened in this workspace. Generating the file was never
by itself enough - nothing consumed it until this wiring existed.

A third, separate machine-readable output exists for a third, separate
consumer: Storybook 10.6+'s own built-in `features.componentsManifest`
(`.storybook/main.ts`) generates `storybook-static/manifests/components.json`
and `manifests/docs.json` on every `pnpm run storybook`/`storybook:build` -
not derived from the contracts directly like the two outputs above, but
from the same `react-docgen-typescript` extraction and MDX content this
Storybook already produces for its own human-facing Controls tables and
docs pages. Aimed at AI coding agents/tooling (Storybook's own MCP
integration reads it), not a DokuWiki-authoring editor or the PHP plugin -
see `docs/DEVELOPER_GUIDE.md` §4 for where it's documented day-to-day.
Nothing in this project reads it back, so unlike the two `dist/*.json`
outputs above, there's no "keep this wired up" step - it's purely
additional, generated export.

---

## 14. The generic card system: CSS subgrid, no JS measurement

`<met-card-grid>` (collection layout/sorting), `<met-card>` (presentation),
and `<met-card-section>` (one alignable content track) replace what used to
be hand-built, page-specific HTML/CSS/JS (an External Research Stays page,
a RealPEP Projects page) whose JS measured rendered geometry
(`getBoundingClientRect()`), grouped cards into visual rows, and set
computed `min-height` values to keep corresponding sections aligned across
a row — reactively rerun on font load, image load, and `ResizeObserver`.
That entire measurement engine is gone. Alignment is CSS Grid `subgrid`,
proven end-to-end in a real browser before any of the three components
were built (`tests/browser/subgrid-card-proof.*`, a throwaway `sg-grid`/
`sg-card` fixture) and re-proven against the real components afterward
(`tests/browser/card-grid-layout.spec.ts`).

- **Content model**: `card-grid` and `card` are both `content: "components"`
  (a curated container, matching FigureGrid's own `allowedChildren`
  grammar — `card-grid` only nests `card`, `card` only nests
  `card-section`). `card-section` is `content: "flow"` (matching
  `<met-tab>`/`<met-text>`/`<met-project>`/`<met-reference>`'s own
  grammar) specifically because a section must admit genuine prose, lists,
  and nested met-components, not just curated children.
- **`<met-card-section>` is a real Shadow-DOM component** (`defineMetElement`,
  a genuine `<slot />`) — matching `<met-reference>`'s own precedent, not a
  light element. Its `variant="metadata"` label is real Shadow-DOM content
  (`part="label"`); the only pseudo-element involved
  (`met-card-section:not(:defined)[variant="metadata"][label]::before` in
  `inc/card-section.css`) is a pre-upgrade/no-JS visual fallback only.
- **`<met-card-grid>` has no Shadow DOM at all** — the one deliberate
  exception among this project's collection components. Its direct
  `<met-card>` children must remain genuine light-DOM CSS grid items for
  `subgrid` to work; a Shadow-DOM `<ul>` wrapper (FigureGrid's own
  approach) would put a shadow boundary between the grid and its items,
  breaking that. It's registered as a bespoke `HTMLElement` subclass
  (`CardGrid.element.ts`, modeled on `Project.element.ts`), not through
  `defineMetElement` (forces a shadow root) or `defineMetLightElement` (no
  lifecycle hook beyond attribute sync — this needs `MutationObserver`-driven
  sorting and `cardDefaults` injection). Consequently its entire visual
  layout lives in the DokuWiki plugin's injected global stylesheet
  (`dokuwiki-plugin/metcomponents/inc/card-grid.css`), not an
  `adoptedStyleSheets` shadow root — a real-browser Playwright fixture
  exercising it must inline a copy of that CSS itself (see
  `tests/browser/fixtures/card-grid.html`'s own comment), the same way
  `text.html` already does for `text.css`.
- **Cards arrive in their final order and render together.** A grid
  sorted by a `date` or `number` key is already sorted in the page HTML
  (`component.php` `sortCardGridChildren()`, mirrored by the docs
  compiler's `presortCardGrids()`), so the browser's sort finds nothing to
  move and the first card, whose image loads eagerly, is the one shown
  first; a `text` sort uses the browser's locale collation, which PHP
  can't reproduce, so it stays client-side. Cards and card sections are
  defined with `defineMetElement`'s `commitFirstRenderTogether`: their
  first renders commit in one microtask before the next paint, because
  cards share the grid's subgrid rows and, rendered one per frame as
  separate React roots, each resized every row for the others (a
  measured layout shift of 0.36 on a production overview page).
- **`:host` is the subgrid participant** — `<met-card>`'s own `:host` CSS
  sets `display: grid; grid-template-rows: subgrid; grid-row: span N`
  directly; there is no separate "card" wrapper element consuming that
  role. Its single JSX root is a `display: contents` div (custom
  properties still cascade through `display: contents`, even though it
  generates no box) so its *children* — media, the header (wrapped in a
  nested-subgrid `<a part="header-link">` only when `href` is set), and
  one wrapper per section — are the actual top-level shadow-rendered
  nodes that participate in `:host`'s own subgrid.
- **Uniform grid-wide span, no fabricated DOM**: `<met-card-grid>`
  aggregates `maxSectionCount` and media-track presence across every
  direct card (never inspecting visual rows — wrapping is unknown ahead of
  time) and broadcasts one shared row-span to every card via a private,
  non-public coordination event (`met-card-grid-order-change` —
  `shared/cardGridEvents.ts`). A card with fewer sections than its
  row-mates spans the same total tracks; the tracks beyond its own real
  section wrappers are simply absent, never a synthesized placeholder
  element. A companion event (`met-card-structure-change`) reports a
  card's own structural facts (section count, media presence) upward.
  **Caution for future changes to this aggregation**: the very first
  recompute happens during the grid's own `connectedCallback`, before any
  child card has attached its listener — an "only broadcast when the
  computed value actually changes" optimization here will silently starve
  every card that mounts afterward of an already-correct-but-never-resent
  value (a real bug, caught by `card-grid-layout.spec.ts`'s media-track
  test). The aggregation always re-broadcasts, unconditionally.
- **Variants are overridable presets, not fixed styles** — `inset`/
  `flush`/`plain` follow the exact parallel `-override` CSS custom-property
  pattern that fixed `<met-figure>`'s own `variant="modern"` bug (see §9's
  settled decisions and `shared/frameStyleVars.ts`): an explicit appearance
  prop always overrides the preset's own default for that property.
  `Card.css`/`cardStyleVars.ts` are the card-specific counterparts;
  `CardProps` deliberately does NOT extend `FrameProps`/spread
  `FRAME_PROP_CONTRACT` (Figure's `background` means "media placeholder
  background"; Card's own `background` means "card surface" — genuinely
  different semantics behind the same name).
- **Sorting is physical DOM reordering**, disabled by default, keyed by
  fully generic `data-<sort-by>` attributes (never a domain-specific prop —
  `sort-by="start-date"` and `sort-by="priority"` both work with zero
  component changes). Comparison never uses `new Date(...)` (a strict
  `YYYY-MM-DD` calendar-key validation instead, compared as plain
  strings). Physical reordering — never CSS `order` — keeps rendered,
  keyboard, and accessibility order in agreement.
- **A physical DOM move must not tear down an upgraded Card's React
  state.** `defineMetElement.ts` implements `connectedMoveCallback` (for
  `Element.prototype.moveBefore`, where supported) and defers its
  `disconnectedCallback` cleanup by one microtask, cancelling it outright
  if `connectedCallback` fires again first (a synchronous
  `insertBefore`/`appendChild` reparent, the fallback path) — a real,
  general adapter improvement, not card-specific, that keeps `<met-card>`'s
  image-load state and entrance animation intact across a resort. See that
  file's own `disconnectedCallback`/`connectedMoveCallback` comments.

## 15. Responsive image optimization

`dokuwiki-plugin/metcomponents/inc/image/` is the one place that decides how
images are delivered; components give it only layout hints (`sizes`, display
width, lazy/eager) and never build candidates, URLs or formats themselves. It
is DokuWiki-specific and PHP-only: the web components stay framework-neutral
and merely re-render what the server wrote into `slot="met-fallback"`
(`src/shared/responsiveImage.ts`, `ResponsiveImage.tsx`). Derivatives are
served through core `fetch.php` (`MEDIA_RESIZE`), not a plugin endpoint, so
ACLs, conditional requests and cache headers are core's. Full design, policy,
cache lifecycle, security model, production requirements and measurements:
[IMAGE_OPTIMIZATION.md](./IMAGE_OPTIMIZATION.md).

## 16. The native slider: light DOM, enhance in place, two scroll models

`<met slider>` / `<met slide>` replace the Swiper-based carousel without
touching it (the carousel stays registered and unchanged; nothing migrates
automatically). The decisions that are not obvious from the code:

- **Light DOM, server HTML first.** The plugin writes the real
  `<figure><picture/><figcaption>` for each slide
  (`component.php` `slideMarkup()`, mirrored by `compile.ts`
  `slideMarkup()`), wraps the slides in `.met-slider__track` and marks the
  initial slide at the slider's closing (`finishSlider()`: `data-active`, and
  `data-met-media` on that slide's image only, which
  `prioritizeFirstImage()` may promote). The element
  (`src/components/slider/`) only adds behavior - roles, controls, scroll
  and autoplay - so there is no React, no shadow root, no fallback hand-off and
  no cloned slide. Slides authored in script get the same markup from
  `slideMarkup.ts`. The static graph must stay free of React, the
  rich-text pipeline and the config validator (`LEAN_TAGS` in
  `check-bundle-size.mjs`); captions with markup load `richTextCore` lazily
  (`shared/lazyRichCore.ts`).
- **Two layouts, chosen by CSS.** The stylesheet (`inc/slider.css`) is a
  native scroll-snap strip. Wide `classic`, `hero` and `thumbs` sliders (and
  `transition="fade"`) turn it into stacked slides that cross-fade, `classic`
  reproducing the carousel's desktop look. The track publishes the choice as the custom property
  `--met-slider-mode`; the script reads it and picks `scrollEngine.ts`
  (IntersectionObserver reports the visible set, the browser does the
  scrolling) or `fadeEngine.ts` (opacity, `inert` on inactive slides, pointer
  swipe). CSS and script therefore cannot disagree, and the first paint is
  already the final layout. Only the *media* of a fade slide animates: a
  `backdrop-filter` loses its blur under an ancestor with animating opacity,
  so the glass caption is never inside one (its inner `.met-slide__body`
  animates instead).
- **Two tiers, each naming its variant.** At 640 px and wider the variant
  rules key on `variant`; below, on `data-mobile-variant`, which the server
  (`sliderMobileVariant()`, stamped in `syntax/container.php`) and the
  behavior (`resolveMobileVariant()`) both resolve from `mobile-variant`,
  else `variant`, else `classic`. The track publishes the tier as
  `--met-slider-tier` beside `--met-slider-mode`; `resolveConfig(host,
  tier)` takes that tier's variant for its defaults (pagination, loop,
  align), and a tier change rebuilds the controls and engine on the current
  slide. Without container queries (engines before 2023) and without the
  script, the base rules give a plain scroll-snap strip. `finishSlider()`
  writes each picture's `sizes` from both presets (`sliderImageSizes()`),
  keeping the `auto` keyword of lazy pictures.
- **Phone design rules.** Nothing covers a picture except hero's type; the
  controls sit in a row under the strip (`--_row-space` on the track); touch
  screens (`hover: none`) get no arrows; cards keep one height with line
  clamps; neighboring slides dim on a scroll-driven `view()` timeline, left to right
  only (Chromium mirrors an inline view timeline in right-to-left scroll containers).
- **Styling attributes.** `shadow` and `border` are CSS-only presets keyed
  on the attribute (`--_shadow-preset`, `--_border-preset`); each variant's
  surface reads `var(--_shadow-preset, <its own value>)`, so without them
  nothing changes. `radius`, `border-color` and `accent-color` become
  `--met-slider-*-attr` properties, written by the server
  (`sliderHostAttrs()`, validated with `isSafeColor()`) and by the behavior
  (`#syncVars()`). Borders are an overlay (`met-slide::after`, or
  `.met-slide__media::after` on gallery and thumbs), never an `outline`:
  the positioned pictures, and a scroll container's own content, paint
  over an outline.
- **Container tiers style the children.** A container query never matches
  the container itself, so every `@container met-slider` rule targets
  `met-slider > *` or deeper, never the host. A custom property resolves
  `var()` where it is declared, so a tier that changes `--_pv` also
  redeclares `--_slide-w` there.
- **Hardened against the DokuWiki template.** Light DOM means the
  template's rules reach the slides (the carousel's shadow DOM was immune).
  The behavior strips what the template stamps on the slider's own parts:
  `page-header` and spacing utilities on slide titles
  (`dropTemplateHeadingClasses`), and `btn btn-default`, which the template's
  script adds to every button, on the controls (`dropTemplateButtonClasses`,
  kept up by a `MutationObserver` on the controls subtree). The stylesheet
  writes one rule per slide part, raised above the template with
  `:nth-child(n)` and a parent class, and takes every value from private
  custom properties on the host, so variants and tiers only set variables.
  `!important` appears only against the template's own `!important` spacing
  utilities (title margin and padding), which are stamped server-side and so
  apply before the script runs. The site's `!important` focus outline on
  links is deliberately left alone. `tests/browser/slider-bootstrap3.spec.ts`
  measures the slides in the plain fixture and inside the template's CSS and
  markup and expects the same boxes. Every slide part also has an explicit
  `inline-size`: an auto-width box with `aspect-ratio` takes a maximum width
  from `max-block-size` through the ratio, which some engines apply.
- **Browser support by layering.** The base rules need no container
  queries; everything newer is in `@container`/`@supports` on top. The build
  runs Lightning CSS **without browser targets**, which adds no prefixes and
  also *removes* a prefixed declaration that sits beside its standard twin, so
  `-webkit-backdrop-filter` is written in its own `@supports` block, and the
  hidden scrollbar uses both `scrollbar-width` and `::-webkit-scrollbar`.
  `check-bundle-size.mjs` fails the build if those declarations vanish from the
  built CSS. `scrollend` is not relied on (a timeout settles the position).
  Only Chromium is exercised by tests; the other engines are covered by this
  policy, not by a test matrix.
- **Autoplay governor** (`autoplay.ts`): runs only while wanted, on screen,
  tab visible, not hovered, not touched and not under reduced motion; hover and
  touch pause with the remaining time kept; keyboard focus entering the slider,
  or the pause button, stops it until the play button is pressed.
- **SEO.** The slides' text, links and `alt` are in the page HTML; the
  metadata pass records each slide's image and one `ImageGallery` per slider
  (`recordSliderBoundary()`). An `ItemList` is deliberately not emitted: it is
  only valid for slides that link to distinct pages, which the plugin cannot
  know.
- **No runtime-config defaults.** Light elements receive no site-wide runtime
  defaults; slider defaults are attributes or `--met-slider-*` custom properties.

## Keeping this file current

**Update this file when an architectural decision changes** — a
convention, a settled decision that gets revisited, a new shared module
under `src/shared/` significant enough that a future reader would want to
know it exists. Routine feature work, bug fixes, and anything already
self-explanatory from the code and its own comments do **not** need an
entry here — this file is deliberately about durable "what/why," not a
running session log (that belongs in git history and PR descriptions).
A stale `ARCHITECTURE.md` is worse than a slightly-too-long one — when in
doubt, include the detail rather than assume it's obvious.
