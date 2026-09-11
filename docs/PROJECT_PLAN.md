# met-components — Project Plan

**Purpose of this document:** a reference for what this project is, how it's built, where it stands today, and what to do next, in priority order. See `HANDOVER.md` for a shorter orientation covering the same ground plus working conventions — that file and this one are kept in sync at the end of every session.

For the detailed history of how any given piece of behavior came to be (bug reports, root causes, before/after measurements), see git log and PR descriptions rather than this file — narrative belongs there, not here. This document describes the current state and the path forward.

---

## 1. Project Description

met-components is a standalone repository; repository root = package root. SPP2115 and RealPEP are independent consumers, not dependencies. Optional local Docker integration accepts any external complete DokuWiki site through `SITE_PATH`; see `README.md` for sibling-checkout examples. pnpm is the only package manager and `pnpm-lock.yaml` is authoritative.

**met-components** is a small library of rich, interactive content components — `<met-figure>`, `<met-figure-grid>`, `<met-math>` — authored in React/TypeScript, compiled to native Custom Elements, and embedded in a DokuWiki-based meteorology research wiki (University of Bonn, SPP2115/CORSIPP/RealPEP/PROM projects) via a small PHP syntax plugin.

**Why this shape:** the deployment target is a DokuWiki server with no Node/npm at runtime and no build step on the server itself. The project is built locally/in CI, and only the build *output* ever touches the server. Authors write wiki markup like `<met figure src="..." caption="...">`, the PHP syntax plugin translates it to `<met-figure src="..." caption="..."></met-figure>`, and a small loader script (injected via `TPL_METAHEADER_OUTPUT`) upgrades that tag into a fully interactive component with its own Shadow DOM — fetching only the code that specific page actually needs (see §2).

**Who authors content:** researchers writing wiki pages with figures, image galleries, and inline/display math — mostly scientific figures, plots, and multi-panel diagrams that benefit from lightbox viewing, captions with LaTeX, and responsive layout.

**Trust model:** edit access is restricted to fully trusted individuals — currently almost entirely one person. This is why the caption sanitization allowlist (`RichCaption.tsx`) stays reasonably permissive (real HTML in captions is treated at the same trust level as the project's own `htmlok`-style passthrough elsewhere) rather than locked down further, and why `syntax.php`'s attribute handling is a generic safety net (blocking event-handler attributes, escaping quote characters) rather than a strict per-component allowlist.

### Technologies used, and why

| Technology | Used for | Why this one |
|---|---|---|
| React 19 | Component implementation | Hooks fit the interactive-state-heavy components (zoom/pan, lightbox, expandable captions) well |
| TypeScript | Type safety across the whole codebase | Catches a real class of bugs before they reach a browser |
| Vite 8 (Rolldown-based) + Lightning CSS | Build tool, bundling, CSS transform | Fast Rust-based tooling; genuine multi-entry code-splitting (see §2) |
| `@r2wc/react-to-web-component` (+ `@r2wc/core` directly) | Wraps each React component as a native Custom Element | Small, does one job well; `@r2wc/core`'s custom-renderer hook enables constructable stylesheets without forking it |
| DOMPurify | Sanitizes rich caption HTML | Defense-in-depth, not a hostile-author threat model (see Trust model above) |
| MathJax v4 (`@mathjax/src`) + KaTeX | Renders LaTeX math in captions and `<met-math>` | MathJax v4 is the default — New Computer Modern font + `matchFontHeight` auto-aligns math to surrounding text's ex-height. KaTeX remains fully supported as a build-time alternative (`build.config.yaml`'s `math.font: null`); both engines' code stays in the codebase, dispatched via `src/shared/mathRenderer.ts`/`src/shared/RichCaption.tsx`, and only the configured one ships in a real build (`pnpm run check:bundle-size`). Both engines' font payloads are large — lazily loaded and, for MathJax, self-hosted rather than CDN-loaded, so pages without math never pay for it |
| `lucide-react` | All icons project-wide | One consistent icon set |
| Vitest + Testing Library | Component-logic unit tests | Fast, jsdom-based — good for logic, not real layout/Shadow-DOM/pointer-event behavior (see Playwright note below) |
| `@playwright/test` | Real-browser verification | jsdom can't see real CSS layout, `position: fixed`/`<dialog>` behavior, or genuine pointer/wheel/touch events — several real bugs in this project's history were only ever caught this way. A committed suite (`tests/browser/`, run in CI), not just ad hoc scripts — see §3/§4 |
| PHP (DokuWiki plugin API) | `syntax.php` (wiki markup → custom element tags), `action.php` (script injection) | The only two files that run on the actual server; everything else is pre-built |
| Biome | Linting + formatting | Fast, single tool for both; its rules-of-hooks and exhaustive-deps checks have caught real bugs, not just style nits |

---

## 2. Architecture

```
DokuWiki page markup
   <met figure src="..." caption="...">
        │
        ▼
dokuwiki-plugin/metcomponents/syntax.php  (PHP, parses <met ...>/<wc ...> tags,
        │                                   whitelists/escapes attributes)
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
Each *.element.ts registers its component via r2wcWithStyles (a thin
        │   wrapper around @r2wc/core with one addition: adopts shared,
        │   pre-parsed CSSStyleSheet objects onto the new shadow root)
        ▼
Shadow DOM root, adoptedStyleSheets (not per-instance <style> tags),
    React renders inside
```

`src/register.ts` is the **dev-only** entry point (`index.html` loads it eagerly for local iteration convenience, no code-splitting). `src/bootstrap.ts` is the real, lazy, page-aware production entry — this split matters because it's what lets a page pay only for the components it actually uses.

**Components** (`src/components/`): `figure/`, `figure-grid/`, `math/` — each is a folder with `X.tsx` (the React component), `X.element.ts` (registers the custom element via `r2wcWithStyles`, builds its adopted stylesheet list), `X.css` (component styles, imported as an inline string), and `X.test.tsx` (Vitest + Testing Library).

**Entry points** (`src/entries/`): one tiny file per custom element **tag name** (named after the tag, not the component folder — they don't always match). Each is a single side-effect import of its component's `.element.ts`. This is the layer `bootstrap.ts`'s `import.meta.glob` discovers dynamically — adding a new component means adding `Component/Component.element.ts` plus one new one-line file here, nothing else needs to change.

**Shared code** (`src/shared/`): the lightbox system (`Lightbox.tsx`, `useLightboxState.ts`, `useLightboxZoom.ts`, `useLightboxCaptionHeight.ts`, `useLightboxCaptionWidth.ts`, `useScrollLock.ts`, `useExpandableCaption.ts`), the caption/sanitization pipeline (`RichCaption.tsx`, `useCaptionHtml.ts`, `copyableMath.ts`), math rendering (`mathRenderer.ts`, `mathConfig.ts`, `mathjax/`, `katexStyles.ts`), the constructable-stylesheets machinery (`stylesheets.ts`, `r2wcWithStyles.ts`), shared CSS tokens (`figure-base.css`), and small utilities (`frameProps.ts`, `frameStyleVars.ts`, `imageIntrinsicSize.ts`, `useEntranceAnimation.ts`, `useImageLoadStatus.ts`, `useImageDownload.ts`).

**Build**: Vite 8, multi-entry (`src/bootstrap.ts` is the one real entry Rollup is told about directly; every component/vendor chunk is discovered automatically via the dynamic `import()` calls inside it) → many small, content-hashed chunks → `dokuwiki-plugin/metcomponents/dist/`. A bundle-size budget script (`scripts/check-bundle-size.mjs`, wired into CI) fails the build if the loader or any component chunk regresses toward eager-bundling everything, and checks that both math engines' payloads stay isolated to their own chunks. `.github/workflows/ci.yml` performs validation/building and uploads the complete `dokuwiki-plugin/metcomponents/` directory on tag pushes; production deployment is intentionally a separate manual operation (see `RELEASING.md`).

**Testing**: Vitest + Testing Library (jsdom) for component logic (171 tests, all passing); `@playwright/test` for real-browser verification of things jsdom can't see (CSS layout, Shadow DOM, `<dialog>`, pointer/touch events, real chunk-loading behavior, axe-core accessibility scans) — a committed suite (`tests/browser/`, `pnpm run test:browser`), run in CI's own `browser` job, not ad hoc scripts (that was Phase 8's first item, now complete; see §4).

**Documentation**: the component API reference (props/attributes/behavior, with live interactive examples) is auto-generated by Storybook directly from the TypeScript source — `pnpm run storybook` / `pnpm run build-storybook`, published to GitHub Pages on push to `main`. There is no hand-maintained prop reference to keep in sync.

---

## 3. Current Status

**Figure and FigureGrid** are the center of gravity of the project — mature, sharing their lightbox/state/styling implementation via `shared/` (see `HANDOVER.md` §2 for the architecture). The lightbox is a native `<dialog>` rendered inside the Shadow DOM (not a portal), with real, confirmed platform-gap workarounds still in place (manual focus restore, manual initial focus, `useScrollLock` for scroll-chaining) — see `HANDOVER.md` §4b before touching any of that.

**Math** renders via MathJax v4 by default (New Computer Modern + `matchFontHeight`), with KaTeX as a fully-supported build-time alternative. See `HANDOVER.md` §4.

**Carousel was removed from the codebase entirely** (not deferred) — it was early-stage (no keyboard nav, no accessible slide semantics, no touch support, no captions, no lightbox integration) and was deleted rather than carried forward as unfinished scaffolding. If carousel-style functionality is wanted again, design it fresh under current conventions rather than resurrecting old code.

**Custom-element integration is now typed and observable.** `shared/customElements.d.ts` augments `HTMLElementTagNameMap`/`HTMLElementEventMap`; `shared/hostEvents.ts` (dispatching via the `container` `ShadowRoot` prop `@r2wc/core` already injects into every mounted component) fires `met-figure-open`/`-close`, `met-figure-grid-open`/`-navigate`/`-close`, and `met-math-error` as real, bubbling, shadow-crossing `CustomEvent`s — the event-timing logic (in particular, `onClose` firing once the exit animation actually finishes, not on the initial dismiss) lives in `shared/useLightboxState.ts`'s three optional callbacks, shared by both Figure and FigureGrid rather than reimplemented per component. Verified by unit tests rendering into a real `ShadowRoot` and by a real-browser Playwright pass against the actual built `dist/met-components.js`.

**The deployed plugin folder prunes the unused math engine's chunks at build time.** `scripts/prune-unused-math-engine.mjs`, run automatically as the last step of `pnpm run build`: both engines' source stays in the repo (switching is still one YAML edit + rebuild), but the losing branch's `import()` is provably dead for a given build (`build.config.yaml`'s `math.font` is baked into `generated-config.json` at build time), so there's no reason the ~1.5-1.7MB of chunks it would have produced should ship to the production server. Reduces the default (MathJax) build from ~5.1MB to ~3.4MB. Has its own safety net (aborts if pruning would remove the *active* engine's chunks) and was verified both directions via real-browser checks against the pruned output.

**Responsive image delivery (`srcset`/`sizes`/`fetchPriority`) is done** — closes what used to be a Phase 9 item. Applies to the on-page thumbnail only (the lightbox always shows full resolution); `syntax.php` extends its URL-scheme allowlist to cover every candidate inside a `srcset` value, not just single-URL attributes.

**Known, verified gaps, not yet addressed:**
- **Mobile responsiveness is real and now includes two-finger pinch-to-zoom plus a keyboard alternative.** Container queries handle width-based layout adaptation; zoom/pan is built on Pointer Events (mouse/touch/pen unified), so tap-to-zoom, drag-to-pan, AND a real two-finger pinch gesture (anchored on the pinch midpoint, capped at `maxZoom`, persisting its final zoom rather than snapping back when fingers lift) all work on touch - see `shared/useLightboxZoom.ts`, verified via unit tests plus a Playwright pass synthesizing a real two-finger gesture via CDP `Input.dispatchTouchEvent` against the built output. Arrow keys now pan a zoomed image too (WCAG 2.2 SC 2.5.7's non-dragging alternative - see below), and are otherwise still free to navigate the gallery when not zoomed. **Touch target sizing and small-viewport lightbox chrome density have now had their dedicated audit pass** (Phase 8 #6): a real-browser check at a 320px viewport confirms every toolbar/prev/next button renders at its full 44×44 (`.met-lightbox-icon-btn`/`.met-figure-grid__lightbox-prev`/`-next`) with no clipping or overlap even at that width - no code change was needed, the existing sizing already holds up.
- **A committed browser test suite now exists and runs in CI** (`tests/browser/`, `@playwright/test`) — was Phase 8's first item, now done; see §4 below.
- **WCAG 2.2 SC 2.5.7 is now implemented** - `useLightboxZoom.ts`'s `panByKeyboard`, wired into `Lightbox.tsx`'s `onKeyDown`, verified by both jsdom unit tests and a real-browser Playwright spec (`tests/browser/keyboard-pan.spec.ts`).
- **Automated accessibility scanning is now in place** - `@axe-core/playwright` runs against every fixture (idle page, single-image lightbox, gallery lightbox, focus-management on open/close) in `tests/browser/accessibility.spec.ts`. Note axe-core cannot evaluate contrast through a `<dialog>`'s `::backdrop` pseudo-element (it reports false positives there) - a real contrast finding still needs independent pixel-sampling verification, not axe's number alone; see the lightbox caption contrast item below.
- **No dependency-update automation gap anymore** — `renovate.json5` at the repo root now handles this (was Phase 9's last remaining item); see §4 below.
- **A real, if narrow, bug was found and fixed in `test-syntax.php` itself**: running it in CI for the first time (against a real DokuWiki checkout, not just ad hoc locally) surfaced 5 assertions that expected raw unescaped `<`/`>` in rendered caption HTML - stale since `render()`'s own escaping was correctly fixed to also escape `<`/`>` (see that function's own comment for why that's correct, verified via a real-browser test at the time). The code was right; the test assertions had simply never been re-run against it. Fixed by correcting the assertions, not the code. Its Unicode-content coverage has since been extended with two more assertions.
- **The lightbox caption's contrast against the image backdrop measures below WCAG AA** (3.69:1 measured via real pixel-sampling of a rendered screenshot, not axe-core's own inaccurate 1.09:1 reading - see above) in the worst case (a bright image directly behind the caption text). A fix (a deeper `::backdrop` scrim, measured at 5.45:1) was prepared and presented to the project's stakeholder as a before/after comparison; **awaiting their decision** on whether to apply it, given the "Liquid Glass" visual design is a settled decision not to be revised unprompted (see §5).
- **`@r2wc/core`'s custom-renderer parameter (used by `r2wcWithStyles.ts`) is public, typed API, not an internals bypass** - re-examined this turn (see `r2wcWithStyles.ts`'s own updated comment and its `R2WCRenderer<Props, Context>` type in `@r2wc/core`'s own `core.d.ts`). `@r2wc/core` exists as a separate, lower-level package from `@r2wc/react-to-web-component` specifically to expose this extension point. Phase 9's "first-party adapter" item is resolved by this correction, not by replacing anything - see §4.

---

## 4. Roadmap (priority order)

### Phase 8 — Testing, CI, and accessibility maturity — complete
1. ~~Promote the ad hoc Playwright verification scripts used throughout this project's history into a committed `tests/browser/` suite, added to CI~~ — **done**: `playwright.config.ts`, `tests/browser/`, `.github/workflows/ci.yml`'s `browser` job.
2. ~~WCAG 2.2 SC 2.5.7: keyboard (arrow-key) panning alternative for zoomed images~~ — **done**: `useLightboxZoom.ts`'s `panByKeyboard`, `Lightbox.tsx`'s `onKeyDown`, `tests/browser/keyboard-pan.spec.ts`.
3. ~~Automated accessibility checks (axe + Playwright) for the lightbox's focus/dialog semantics~~ — **done**: `tests/browser/accessibility.spec.ts` (`@axe-core/playwright`).
4. A real DokuWiki integration test: source markup → PHP parser → rendered HTML → custom element upgrade, for representative pages (quotes, Unicode, HTML-in-captions, malformed markup). **Substantially done**: `test-syntax.php` now runs in CI against a real DokuWiki checkout (`.github/workflows/ci.yml`'s `php` job), covering quotes/embedded-HTML/multi-line-caption cases plus (as of this turn) two dedicated Unicode-content assertions. Feeding PHP-rendered markup specifically into `tests/browser/`'s real-browser upgrade check remains open as a lower-value follow-up - not scheduled.
5. ~~Typed Custom Element declarations (`HTMLElementTagNameMap`) and a small set of meaningful custom events~~ — **done**: `shared/customElements.d.ts`, `shared/hostEvents.ts`.
6. A dedicated mobile/touch pass: ~~true pinch-to-zoom~~ (**done**: `shared/useLightboxZoom.ts`), ~~a fresh audit of touch target sizing and small-viewport lightbox density~~ — **done**: real-browser check at 320px viewport width, no regressions found (see §3).

### Phase 9 — Longer-term polish — complete
- ~~First-party Custom Element adapter, replacing the current `@r2wc/core` internals bypass~~ — **re-evaluated, not needed**: `r2wcWithStyles.ts`'s use of `@r2wc/core`'s custom-`renderer` parameter is public, typed API (`R2WCRenderer<Props, Context>`), not an internals bypass - `@r2wc/core` is the intentional lower-level package for exactly this use case. See §3 and `r2wcWithStyles.ts`'s own comment.
- ~~Responsive image API (`srcset`/`sizes`/`fetchpriority`)~~ — **done**: `Figure`/`FigureGrid`'s `srcset`/`sizes`/`fetchPriority` props, `syntax.php`'s `isSafeSrcset()`.
- ~~Optional structured `source`/`credit`/`license` metadata fields for figures~~ — **done**: `Figure`/`FigureGrid`'s `source`/`credit`/`license` props, `shared/useAttributionHtml.ts`.
- ~~Dependency update automation~~ — **done**: `renovate.json5` at the repo root. Formal SemVer/release governance is already implemented via Changesets + `main`/`next` + immutable release tags; see `RELEASING.md`.

Both roadmap phases above are complete. The one open item left in the whole document is the lightbox caption contrast fix (§3), which is gated on the project stakeholder's choice among the prepared candidates, not on further engineering work.

---

## 5. Settled decisions (do not revisit without new information)

- **Visual design**: the current "Liquid Glass" (glassmorphism/blur) direction is a deliberate, explicit choice — not up for unprompted revision.
- **Naming**: the `met-` namespace is adopted project-wide, with the old `wiki-`/`dw-` names kept as permanent aliases for already-published content — see `HANDOVER.md` §2. Not a deprecation window; genuinely permanent.
- **Carousel**: removed from the codebase, not merely deferred — see §3.
- **Trust model**: wiki editors are fully trusted individuals — informs `syntax.php`'s security design (a generic safety net, not a strict allowlist) and `RichCaption.tsx`'s permissive sanitization.
- **Math rendering engine**: MathJax v4 + New Computer Modern + `matchFontHeight` is the live default, with KaTeX kept as a fully-supported, one-line (`build.config.yaml`'s `math.font: null`) alternative rather than removed outright.
- **Institutional npm scope, promoting internal lightbox pieces to public components, a dedicated Storybook-alternative playground, rearchitecting `@r2wc/core`'s boolean-attribute parsing, chasing "latest" dependency versions**: all considered and explicitly declined. DokuWiki's own authoring syntax is `name="value"`-oriented, so explicit `="true"`/`="false"` booleans are the natural convention for that surface, not a gap to fix.
