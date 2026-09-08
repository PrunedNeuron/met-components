# HANDOVER.md — start here

**This file exists so a brand-new chat/developer, given ONLY this repository (e.g. this zip and nothing else), can immediately understand what this project is, what state it's in, and what to do next - without needing to read the entire session history that produced it.**

If you are an LLM picking this project back up: read this file fully first. Then skim `PROJECT_PLAN.md` §3 (Current Status) and §5 (Roadmap) for the detailed reasoning behind everything summarized here. `REFERENCE.md` is the complete API reference for actually using the components. Do not start writing code before doing at least that much reading.

**This file must be kept up to date.** Whoever (human or LLM) finishes a unit of work on this project updates the relevant sections below before considering that work done - see "Keeping this file current" at the end.

---

## 1. What this project is

A React + TypeScript component library, compiled to native browser Custom Elements, deployed as a single static JS bundle into a DokuWiki plugin. It exists to let a meteorology research wiki (University of Bonn, SPP2115/CORSIPP/REALPEP/PROM projects - `www2.meteo.uni-bonn.de`) author rich figures, image grids, and LaTeX math directly in wiki pages, using a plain-text DokuWiki shorthand that expands server-side (PHP) into real HTML.

**The person you're working for is Ayush** - the primary, nearly-sole author of this wiki's content and this component library's code. Full detail on working style is in `PROJECT_PLAN.md` §1, but the essentials:
- Wants real, empirical verification (a real browser via Playwright, a real PHP class execution) before anything is declared fixed or working - not "should work" reasoning from reading code.
- Wants a **checkpoint zip delivered after every completed unit of work**, however small - this was an explicit, repeated instruction after a session once produced a lot of unshipped work and then ran out of room. Do not accumulate multiple completed tasks before delivering; zip and hand over after each one, then keep going if there's more to do.
- Dislikes wasted time on exhaustive/redundant testing for small, low-risk changes, but never skips real verification entirely - the balance is: verify meaningfully, don't verify obsessively.
- Wants backward compatibility preserved for anything already published/live on the real wiki - see "Backward-compatibility philosophy" below. New capabilities are added *alongside* old ones, not as replacements, unless there's a very good reason and it's called out explicitly.
- Explicitly wants the current "Liquid Glass" (glassmorphism/blur) visual design **kept as-is** - this has been asked for twice now; don't revisit it or suggest alternatives unprompted.
- Fine with fast-moving, decisive work once trust is established, but appreciates being told plainly when something isn't verified yet rather than being left to assume it's finished.

---

## 2. Current state (as of this handover)

**Everything through Phase 7 of the roadmap is done, verified, and shipped.** Math rendering defaults to MathJax v4 (New Computer Modern + matchFontHeight) instead of KaTeX - see §4 below for the full detail, and PROJECT_PLAN.md §5's Phase 6 entry for the complete implementation writeup. The lightbox (both `<met-figure>`'s single-image lightbox and `<met-figure-grid>`'s gallery) now renders as a native `<dialog>` inside the Shadow DOM instead of a hand-rolled overlay portaled to `document.body` - see §4b below, and PROJECT_PLAN.md §5's Phase 7 entry for the complete implementation writeup, including several real, empirically-confirmed platform gaps that shaped what did and didn't change. **Round 5 (this session, see PROJECT_PLAN.md's own top-of-file note)** then replaced that dialog's internal sizing model: the image/caption box (`__lightbox-figure`, now renamed `__lightbox-stage`) went from CSS Grid + a JS `ResizeObserver` syncing its WIDTH to the image, to a plain flex column with no JS width sizing at all for the stage itself - the JS sync was the direct cause of a real "lightbox stuck small after a browser resize" bug, and the caption's collapse threshold is now a real `calc()` from the live viewport height instead of a flat constant. **Round 6 (same session, immediately after)** found two of round 5's own choices were real regressions once tested against real content, not just theoretical: the caption's new independent reading-width column visibly didn't match a wide figure's own width (reported directly as "a severe regression"), and the toolbar - now an in-flow row centered together with the stage - visibly moved up/down depending on the image's height (reported as "buttons should stick to window edges"). Both are fixed WITHOUT reintroducing round 5's own ratchet bug: `shared/useLightboxCaptionWidth.ts` is a new, narrowly-scoped `ResizeObserver` that measures the image and writes its width onto the CAPTION directly (a plain flex sibling, never an ancestor of anything the image's own sizing depends on - see that hook's own header comment for why this specific structural distinction is what makes it safe), and the toolbar is now `position: absolute`, pinned to the dialog's own top edge, entirely independent of the stage's flex flow. Round 6 also fixed a real, unrelated, pre-existing bug found in the same investigation: `<figure>` carries a browser UA-stylesheet default of `margin: 1em 40px` that `.met-figure` never reset, which visibly threw off horizontal centering for any figure with a `width` prop in `fit="cover"`/`fit="responsive"` mode (not new to this session, and not lightbox-related at all - just first noticed here). **Round 7 (same session, right after)** made two further changes worth knowing about before touching this area again. First, the scroll-to-zoom hint pill is GONE - `ScrollZoomHint.tsx` is deleted outright (not tuned again), per an explicit "just remove it" ask after three rounds of timing/styling adjustments never satisfied "either invisible or an obstruction" at the same time; the viewport's own `cursor: zoom-in` is the only affordance left, and that's intentional. Second, `.met-lightbox` is a 3-row CSS GRID now, not a flex column: row 1 is the toolbar, row 2 (a `minmax(0,1fr)` track) is the stage, row 3 is an intentionally EMPTY row the exact same size as row 1 (`--met-lightbox-toolbar-row-h`) - the standard "phantom spacer" technique, needed because round 6's asymmetric dialog padding (widened specifically to reserve the toolbar's absolutely-positioned footprint) skewed `justify-content:center` toward the top by exactly that asymmetry, reported directly as "not centered as a unit". The toolbar itself went back to being a normal (grid) row rather than `position:absolute` - grid rows are placed by their own track definitions regardless of a sibling's size, so this keeps round 6's "toolbar position never depends on image size" guarantee without needing padding asymmetry to reserve its space. `shared/useLightboxCaptionHeight.ts` also changed shape: it now gives the COLLAPSED caption a small, FIXED line-count budget (not "whatever fraction of the dialog happens to be free") so a long caption paired with a large figure collapses early and stays out of the image's way, while EXPANDED still reveals more, up to a separate, larger, but still-bounded reserve that determines the image's own PERMANENT ceiling (computed once, so the image never visibly resizes when the caption is toggled). That ceiling is applied to the `<img>` itself now, not the viewport wrapping it - a real bug found while building this: a flex item's height only counts as "definite" for a descendant's percentage-height resolution when it comes from the flex algorithm's own distribution, not from an externally-applied `max-height`, so the image was silently overflowing a viewport that itself measured perfectly capped. **Round 8 (same session, a direct design question, not a bug report)** made one further change: the wrapping VIEWPORT now also gets that same ceiling written as an explicit `height` (not just the image's `max-height`), so it's a fixed-size "stage" - previously the viewport's own box still varied with each image's aspect ratio (short for landscape, tall for portrait), making the whole dialog visibly change size depending on what was opened; now it's numerically identical (confirmed: 486px) across landscape/portrait/square/narrow/tall test images, with shorter images simply letterboxing/centering within it. The same round also confirmed two things were already correctly in place from rounds 6-7 and needed no change: the expanded caption's scroll area already has a custom "pretty" scrollbar (`.met-lightbox-caption-collapsible`'s `scrollbar-width`/`-color` and `::-webkit-scrollbar*` rules, round 7), and the caption already has a 320px minimum-width floor preventing one-word-per-line wrapping on narrow images (`useLightboxCaptionWidth.ts`'s `MIN_CAPTION_WIDTH_PX`, round 6). **Round 9 (same session, immediately after)**: given explicit go-ahead, `fit="responsive"` (no-crop) is now the actual default whenever neither the `fit` prop nor a `modifiers="natural"/"fit"` token is set - `fit="cover"` (the old default, crops) stays fully available for anyone who wants it. Making this change surfaced a real, separate, pre-existing bug: `fit` is declared to r2wc as an unvalidated `"string"` (`Figure.element.ts`), and this prop's ORIGINAL vocabulary - before round 5 renamed it to today's `cover`/`responsive`/`original` - was the literal values `"natural"`/`"fit"` as a direct attribute (`fit="natural"`, `fit="fit"`), not just via `modifiers="..."`. Round 5's rename only ever matched the new three values, so any already-published content using `fit="natural"`/`fit="fit"` directly had been silently rendering as cropped (the fallback for anything unmatched) since round 5 shipped in this same session - not caught until now because verification only ever exercised `modifiers="fit"` (a separate, still-correct code path). `Figure.tsx` now recognizes both legacy attribute values permanently: `"natural"` maps to `"responsive"` (unchanged meaning), and `"fit"` is deliberately re-pointed to `"responsive"` rather than restored to its old true-pixel-size meaning (`"original"` today) - an explicit instruction, not a compatibility default. Verified via real-Chromium Playwright measurement (aspect-ratio comparison against a genuinely tall test image) across five variants: default/`fit="fit"`/`fit="natural"` all uncropped, `fit="cover"` still crops, `modifiers="fit"` (unrelated path) unaffected. Five new unit tests cover this in `Figure.test.tsx`. If you're touching lightbox sizing/caption-collapse/caption-width/centering behavior, start from `shared/figure-base.css`'s `:host` block and its `.met-lightbox` rule (the grid structure), `Figure.css`/`FigureGrid.css`'s `__lightbox-stage` rule, and `shared/useLightboxCaptionHeight.ts`/`useLightboxCaptionWidth.ts` - `shared/useLightboxZoom.ts` itself still does no frame-sizing work, only zoom/pan and the image's own min-display-size floor. Nothing is currently in progress - see §5 below for what comes next (Phase 8).

### The three public components
- `<met-figure>` - a single image with caption, optional lightbox (zoom/pan), many styling props.
- `<met-figure-grid>` - a grid/row of images sharing a gallery lightbox (prev/next navigation, counter).
- `<met-math>` - standalone LaTeX rendering, via MathJax v4 by default (KaTeX as a build-time fallback - see §4).
- Carousel **was removed entirely this project's lifetime** (not deferred) - if ever wanted again, design it fresh under current conventions rather than resurrecting old code.

### Naming (all of this is done - do not redo it)
- Public tags: `met-figure`, `met-figure-grid`, `met-math`. The OLD names (`wiki-figure`, `wiki-figure-grid`, `wiki-math`) are **permanently** registered as aliases pointing at the identical implementation - not a deprecation window, genuinely permanent, because already-published wiki pages use them.
- DokuWiki authoring shorthand: `<met figure ...>` is canonical; `<wc figure ...>` (the original shorthand) still works identically, forever, for the same reason.
- CSS namespace: `.met-*` / `--met-*` throughout (was `.dw-*`/`--dw-*`).
- PHP plugin: directory `dokuwiki-plugin/metcomponents/`, classes `syntax_plugin_metcomponents`/`action_plugin_metcomponents` (was `wikicomponents`).
- **A manual step outside this repo is still needed**: the live DokuWiki server's actual plugin folder (`lib/plugins/wikicomponents/` → `lib/plugins/metcomponents/`) and the `DOKUWIKI_PLUGIN_PATH` GitHub Actions secret need to be updated to match. This repo change alone does not move anything on the server - CI just rsyncs to whatever that secret already points at.
- `plugin.info.txt`'s `email`/`url` fields are still placeholders (`you@example.com`, a fake GitHub URL) - nobody has supplied real values yet. Don't fabricate them; ask, or leave as-is.
- `MathTex` was renamed to `Math` (component, files, directory) - matches the public `<met-math>` tag rather than exposing the KaTeX implementation detail.

### Architecture (this is the big one - read before touching Figure or FigureGrid)
Figure and FigureGrid used to duplicate ~24 props and ~150 lines of lightbox JSX/logic almost byte-for-byte. This was fixed via genuine shared code, not just similar-looking code kept in two files:
- **`shared/Lightbox.tsx`** - the ONE lightbox implementation both components use. Figure passes it a one-element image array (no prev/next/counter ever render); FigureGrid's gallery is the identical component with its full list. If you need to change anything about how the lightbox looks or behaves, change it here once - not in Figure.tsx and FigureGrid.tsx separately.
- **`shared/useLightboxState.ts`** - the open/close/navigate state machine both use (index-based: "open" means "index is not null").
- **`shared/frameStyleVars.ts`** - the CSS-custom-property builder for the ~10 shared styling props (radius, shadow, accent, background, border, hover intensity/duration).
- **`shared/frameProps.ts`** - the shared TypeScript prop type (`FrameProps`) and r2wc attribute schema (`FRAME_PROP_SCHEMA`) for the ~18 props both components declare identically. Spread this into a new component's `.element.ts` rather than re-listing the props.
- **`shared/useMathPreload.ts`** - shared math-engine-warmup pattern (was `useKatexPreload.ts`; generalized in Phase 6 to warm up whichever engine is configured).
- Directory structure is kebab-case matching the public tags: `src/components/figure/`, `src/components/figure-grid/`, `src/components/math/` (PascalCase filenames kept inside: `Figure.tsx`, `FigureGrid.tsx`, `Math.tsx`).

**If you're about to change something in Figure or FigureGrid and find yourself editing the same logic in both files, stop - that logic almost certainly belongs in `shared/` instead, and probably already partially does.**

### Props - two ways to write the same thing
Every prop that used to require the flat `modifiers="natural fit outline"` string now ALSO has discoverable, dedicated props (`fit`, `variant`, `position`, `captionPosition`, `captionOverlay`) - purely additive, `modifiers="..."` still works exactly as before. Same pattern for `lightboxCaption="false"` (still works) vs. the newer real-boolean `hideLightboxCaption` (Figure) / `GridImage.hideLightboxCaption` (per-image, FigureGrid). Full prop reference: `REFERENCE.md`.

**Boolean attributes** (`zoomPan`, etc.) support real HTML boolean-attribute semantics - `<met figure zoom-pan>` works, not just `zoom-pan="true"` - but **only through the DokuWiki `<met>`/`<wc>` authoring layer** (handled server-side in `syntax.php`'s `parseAttrs()`). This does NOT work for raw hand-written `<met-figure zoom-pan>` HTML bypassing that layer - a real, confirmed, permanent constraint in `@r2wc/core`'s internals (its constructor never even calls the attribute parser for a bare/valueless attribute), not something worth forking the library over. This doesn't matter in practice since 100% of real content goes through the DokuWiki layer.

### Design tokens & styling
Two-tier CSS custom properties in `shared/figure-base.css`: global (`--met-color-*`, `--met-radius-*`, `--met-duration-*`, `--met-easing-standard`, `--met-math-size`) and component tokens (`--met-figure-*`) that default to referencing the globals but stay independently overridable. `::part()` is exposed on `media`/`image`/`caption` (Figure), `items`/`caption` (FigureGrid), and - since Phase 7's native-`<dialog>` migration, see §4b - the lightbox internals too: `lightbox` (the dialog itself, including the chained `::part(lightbox)::backdrop` form), `lightbox-frame`, `lightbox-image`, `lightbox-caption`, `lightbox-close`. All verified working from real light-DOM CSS, including the lightbox ones (confirmed via Playwright against the real built output, not assumed from the migration alone).

`--met-math-size` (default `1.21em`, matching KaTeX's own built-in default) controls math size in KaTeX mode only (`build.config.yaml`'s `math.font: null`) - it has no effect under the new MathJax default (Phase 6, see §4), whose sizing is automatic via `matchFontHeight` instead. The underlying KaTeX-mode rule's `!important` is deliberate and verified-necessary: KaTeX's own stylesheet lands at a different position in the effective cascade depending on which component renders it, so a plain override would inconsistently win or lose depending on context.

### The lightbox: now a native `<dialog>`, not a portal (Phase 7, this session)
The lightbox used to render via `shared/LightboxPortal.tsx`, which portaled its content to `document.body`, entirely outside the custom element's own Shadow DOM - needed because a `position: fixed` lightbox INSIDE a Shadow DOM gets broken by any ancestor with `transform`/`filter`/`contain` set (a real, confirmed browser behavior). **That file is deleted.** `shared/Lightbox.tsx` now renders a native `<dialog class="met-lightbox">` directly inside the shadow root, shown via `.showModal()`/`.close()` - top-layer promotion resolves the same `position: fixed` containment problem without needing to leave the shadow tree at all (confirmed empirically before this was built - see §4b). If you're touching the lightbox, read `shared/Lightbox.tsx`'s own header comment first - it documents everything that changed and, just as importantly, everything that was confirmed to NOT change (see §4b).

### Math rendering: KaTeX ordering bug (a prior session) and the Phase 6 migration (this session)
A prior session found and fixed a real bug: KaTeX's generated HTML was being inserted into the DOM *before* its stylesheet attached to the shadow root - unstyled KaTeX has no usable fallback, so subscripts/superscripts could visually overlap. Fixed by reordering: stylesheet now attaches first. That session also delivered a professional comparison document (`.docx`) evaluating KaTeX at 4 sizes against MathJax v4 at 3 font choices, recommending New Computer Modern + matchFontHeight - see §4 for what was actually implemented from that recommendation this session (both engines now coexist, dispatched by `build.config.yaml`'s `math.font`, defaulting to MathJax).

---

## 3. Backward-compatibility philosophy (apply this to any future change)

This project has real, already-published content depending on it (the actual wiki pages, e.g. a CORSIPP figure with a real multi-paragraph caption, fixed earlier in this project's life). The established pattern for evolving anything wiki-authors can type:

1. **Tag/syntax renames**: old form keeps working permanently (see naming section above) - not a deprecation window.
2. **Prop/attribute changes**: add a new, better-named prop; keep the old one fully functional; make them additive/compatible, not conflicting.
3. Only remove/break something if there's a very strong reason, and say so explicitly rather than doing it quietly.

This is why, e.g., `modifiers="card"` and `variant="card"` both exist and do the same thing, and why both `wiki-figure` and `met-figure` are registered.

---

## 4. Phase 6 — Math rendering migration to MathJax v4 (DONE this session)

**What changed**: math now renders via MathJax v4 (New Computer Modern font, `matchFontHeight` enabled) by default, instead of KaTeX. `matchFontHeight` automatically scales math to match the surrounding text's ex-height - confirmed via a real Playwright run that a caption's math correctly computed `font-size: 135.7%` relative to its context, no manual tuning.

**KaTeX was NOT removed** - both engines' code stays in the codebase, dispatched by a build-time config value:
- `build.config.yaml`'s `math.font` now defaults to `"mathjax-newcm"` (was `null`). Set it back to `null` to fully restore the previous KaTeX-only behavior - genuinely a live switch, not a one-way migration flag.
- `src/shared/mathConfig.ts` reads that value from `generated-config.json` once, at module scope (`MATH_FONT`).
- `src/shared/mathRenderer.ts` dispatches `<met-math>`'s single-expression rendering to whichever engine is configured; `src/shared/RichCaption.tsx` has its own, separate dispatch for scanning mixed prose+math caption text (a different underlying primitive per engine - KaTeX's auto-render contrib vs. MathJax's findMath-in-scope).
- Both branches are reached only via dynamic `import()`, so only the ONE configured engine's code (and, for MathJax, only the ONE configured font's assets) ever ships in a real build - verified directly by inspecting the built chunks (`pnpm run check:bundle-size`, extended this session to check for MathJax leakage the same way it already checked for KaTeX).

**If you need to touch math rendering, read `src/shared/mathjax/engine.ts` first** - it documents (from directly reading `@mathjax/src`'s installed source, since MathJax's docs site was unreachable from the session that wrote this) several non-obvious things: why the direct/modular API is used instead of MathJax's "combined component" bundles, the exact `clearMathItemsWithin`/`options.elements`/`reset`/`renderPromise()` recipe (copied from MathJax's own internal `typesetPromise` implementation, not invented), why MathJax's CSS is adaptive and needs `stylesheets.ts`'s new `updateSheet()` instead of `getSheet()`, and two real bugs that were found and fixed empirically (a Vite `new URL(..., import.meta.url)` static-asset-rewriting gotcha that mangled the self-hosted font URL, and a MathJax internal-state crash when `<met-math>`'s `convertPromise()` path runs before any caption's `renderPromise()` path has - both documented in PROJECT_PLAN.md §5's Phase 6 entry in full, with the exact fix and how each was confirmed).

**Fonts are self-hosted**, not pulled from MathJax's own jsdelivr CDN default - `vite.config.ts`'s `mathjaxFontAssets` plugin copies the configured font's woff2 files into `dist/mathjax-fonts/<font>/` at build time (and serves the same files during `pnpm dev` too), for the same "deploy path unknown at build time, no external runtime dependency" reason KaTeX's fonts are base64-embedded.

**`--met-math-size` (the CSS token from the build-time config system, see §7) now only takes effect in KaTeX mode** - it's a CSS override of KaTeX's own hardcoded font-size rule, which has no equivalent under MathJax (sizing is automatic via `matchFontHeight` instead). Documented in `REFERENCE.md`.

**Error handling is intentionally asymmetric**: KaTeX mode keeps `<met-math>`'s original custom "LaTeX error: ..." red-bordered UI, unchanged. MathJax mode uses the engine's own default (non-throwing) error handling, which renders its own inline highlighted error indicator naming the specific problem (e.g. "Missing close brace") - confirmed via Playwright, not a hypothetical fallback.

**Verified, not assumed**: full pipeline (115 tests, typecheck via both `tsconfig.json` and the new `tsconfig.node.json`, lint, production build, bundle-size budget) passes. Real-browser Playwright verification against the actual built `dist/` output confirmed standalone `<met-math>`, inline math in prose, a figure caption's math, and that same math re-rendered inside the portaled lightbox all produce genuine New-Computer-Modern-rendered MathJax output with no console errors (beyond an unrelated browser-default favicon 404), and that zoom/pan/lightbox interactions are completely unaffected by the migration.

---

## 4b. Phase 7 — Native `<dialog>` lightbox migration (DONE this session)

Prototyped in isolation first, per the plan: a standalone Playwright test - a bare custom element with an open shadow root, deliberately nested inside an ancestor with `transform` set, reproducing the exact containment hazard `LightboxPortal.tsx` existed to route around - confirmed a `<dialog>` shown via `.showModal()` from inside a Shadow DOM behaves correctly BEFORE any real code was touched. The findings from that prototype (some of them genuine surprises) decided every non-obvious call in the real migration - see PROJECT_PLAN.md §5's Phase 7 entry for the complete writeup; the essentials:

**What changed**: `shared/Lightbox.tsx`'s outer `<div class="met-lightbox">` (portaled to `document.body`) is now a native `<dialog class="met-lightbox">`, rendered directly inside the shadow root and shown via `.showModal()`/`.close()`. `shared/LightboxPortal.tsx` is deleted outright - no replacement needed. The `Lightbox` component's `portalStyleKey`/`portalCss`/`styleVars` props are gone too: the dialog now gets its CSS from the shadow root's already-adopted stylesheets and its design tokens from ordinary DOM-tree inheritance, exactly like everything else in the shadow root - no special-casing needed anymore. `::backdrop` replaces the old separate `.met-lightbox-backdrop` div.

**Confirmed, not assumed, and it changed the plan** - three real platform gaps the prototype caught before they could become production bugs:
1. Native "restore focus to the previously-focused element on close" does **not** actually work for a `<dialog>` inside a Shadow DOM, in this Chromium build - `restoreFocusRef`'s manual `.focus()` call is kept, unchanged.
2. Native autofocus-on-open targets the first focusable DOM-order descendant, not necessarily the close button (which sits last in this project's toolbar markup) - the explicit `closeButtonRef.current.focus()` call is kept too.
3. **A real modal `<dialog>` does not, by itself, stop the rest of the page from scrolling** - "inert" blocks focus/click, not scroll-chaining. Measured directly: a wheel/PageDown input still scroll-chained through to the real document even with the dialog covering the full viewport and `overscroll-behavior: contain` set. **`useScrollLock.ts` is therefore kept, unmodified** - this phase's own earlier "can likely be deleted entirely" expectation turned out to be wrong, and the real measurement is what caught that, not assumption.

One more confirmed-but-minor finding, documented rather than silently worked around: Tab from the last focusable element inside the dialog transiently lands on `<body>` for one step (mirrored on Shift+Tab) before correctly wrapping back on the very next Tab - a real Chromium quirk for a shadow-DOM-hosted dialog's focus trap, but focus never actually escapes to page content, and it's still a strict improvement over the PREVIOUS implementation's total lack of focus trapping.

**What got simpler as a direct result**: `::part()` now reaches lightbox internals (`lightbox`, `lightbox-frame`, `lightbox-image`, `lightbox-caption`, `lightbox-close`, including the chained `::part(lightbox)::backdrop` form) - documented in `REFERENCE.md`. KaTeX/MathJax CSS reaches the lightbox's caption exactly like an on-page caption now (no lightbox-specific plumbing left in `RichCaption.tsx`); `getCachedKatexCss()` was deleted from `katexStyles.ts` as genuinely dead code once nothing called it; `useMathPreload.ts`'s KaTeX branch no longer needs its own re-render trigger.

**A real jsdom gap, bridged the established way**: jsdom implements `HTMLDialogElement.open` but neither `.showModal()` nor `.close()` - a minimal stand-in was added to `src/test-setup.ts` (same policy as the existing `ResizeObserver`/Constructable-Stylesheets stubs - a jsdom completeness gap, not a signal to touch production code). The pre-existing Escape/backdrop-click unit tests were updated to dispatch the same events a real browser actually fires (a `cancel` `Event` on the dialog; a click on the dialog element itself) rather than a plain `keydown`, since that's what the real `onCancel` handler and backdrop-dismiss `onClick` check are actually listening for.

**Verified, not assumed**: full pipeline (113 tests, typecheck, lint, production build, bundle-size budget) passes. Real-browser Playwright verification against the actual built `dist/` output confirmed, end to end: correct positioning even nested inside a deliberately hostile `transform`-bearing ancestor; `::backdrop` and `::part()` (including the chained form) both work; a caption's math renders correctly inside the lightbox with zero extra wiring; wheel-zoom still engages; initial focus/backdrop-click-dismiss/Escape-with-animation/focus-restore-to-trigger all behave exactly as before; background `scrollY` stays pinned at 0 while the lightbox is open; FigureGrid's gallery prev/next/arrow-key navigation and wraparound are unaffected; `@media print` still hides the dialog; `prefers-reduced-motion` still disables the backdrop's animation.

---

## 5. Immediate next step: Phase 8 — Testing, CI, and accessibility maturity

From `PROJECT_PLAN.md` §5:
1. Promote the many ad hoc Playwright verification scripts used throughout this project's history into a committed `tests/browser/` suite, added as a CI step alongside the existing lint/test/build/bundle-size gates.
2. WCAG 2.2 SC 2.5.7: keyboard (arrow-key) panning alternative for zoomed images.
3. Automated accessibility checks (axe + Playwright) for the lightbox's focus/dialog semantics - genuinely easier to write now that the lightbox is a real, natively-semantic `<dialog>` rather than a hand-rolled `role="dialog"` div (Phase 7).
4. A real DokuWiki integration test: source markup → PHP parser → rendered HTML → custom element upgrade, for representative pages (quotes, Unicode, HTML-in-captions, malformed markup).
5. Typed Custom Element declarations (`HTMLElementTagNameMap`) and a small set of meaningful custom events (`met-figure-open`, `met-figure-close`, etc.).

---

## 6. Everything after Phase 8

- **Phase 9 - longer-term polish (P2)**: first-party Custom Element adapter (replacing the `@r2wc/core` internals bypass); responsive image API (`srcset`/`sizes`/`fetchpriority`); optional `source`/`credit`/`license` metadata fields; dependency-update automation (Renovate/Dependabot); formal semver/backward-compat rules for the public API.

None of these are urgent; do them in roughly this order unless told otherwise.

---

## 7. Tooling & dependency state

Checked directly against current registry data, not assumed. Current, safe, and left alone: Vite (8.2.x via Rolldown, already the default bundler), React (19.2.x), TypeScript (5.9.x) - all resolve to current-enough versions via their existing `^` ranges, no changes needed. Bumped in an earlier session: Biome (`biome.json` schema was stale at 2.5.7 despite the CLI already being 2.5.12 - fixed; the newer CLI's stricter `noNonNullAssertion` rule was applied properly, not suppressed), pnpm (10.11.0 → 10.34.5, staying on the supported 10.x line). `tsconfig.json` gained `noUncheckedIndexedAccess` (tested first - only 4 genuine, fixed issues, no noise) and, this session, `resolveJsonModule` (for `mathConfig.ts`'s typed `generated-config.json` import). `vite.config.ts` gained an explicit `build.target: "es2022"` matching tsconfig.

**This session (Phase 6)**: `@mathjax/src@^4.1.3` + one font package each for newcm/stix2/fira (all confirmed current via a real `pnpm install`, not documentation - see PROJECT_PLAN.md §5's Phase 6 entry), `@types/node@^22.0.0` (matches CI's Node 22 - `vite.config.ts` gained its first real Node-side logic), and a new `tsconfig.node.json` (type-checks `vite.config.ts` separately, since it needs Node types/no DOM - wired into `package.json`'s `build` script).

**pnpm build-script approval lives in `pnpm-workspace.yaml` now, not `package.json`** - confirmed directly against pnpm's own migration docs that pnpm v11 removed the `pnpm` field from `package.json` entirely (`onlyBuiltDependencies` and friends → a single `allowBuilds` map, read from `pnpm-workspace.yaml`/global config only). `allowBuilds` in `pnpm-workspace.yaml` has also been how `pnpm approve-builds` writes its answers since v10.1.0, so this location works correctly regardless of whether the pinned 10.34.5 or some newer local/global pnpm actually runs `install` (if you're seeing the "ignored build scripts" warning despite this file existing, that's a separate issue - your shell isn't respecting the `packageManager` pin, fixed by running `corepack enable`, not by editing this file further).

**Deliberately NOT upgraded, with reasons** (don't revisit without new information):
- **Vitest** stays on 3.x. Version 5.0.0 shipped 3 days before this check, with explicitly documented breaking changes - too new to trust yet.
- **pnpm** stays on the 10.x line, not 11.x (released ~5 months prior) or 12.x (a from-scratch TypeScript→Rust rewrite, ~11 days old at the time of this check) - both are real releases, but adopting a package-manager rewrite within days of release is exactly the kind of move this project's own stated dependency philosophy warns against.

General policy going forward, stated explicitly because it's easy to forget: **verify a package's actual current-stable status via real lookup before bumping it, prefer the newest version within an already-adopted major/line over jumping majors, and don't adopt something released in the last few days just because it's newer.**

### Build-time design-token configuration (added this session)

A YAML config system was added to manage design tokens without editing source code. `build.config.yaml` is the single source of truth; `scripts/generate-design-tokens.mjs` reads it at build time and writes `src/shared/generated-tokens.css` (checked in, so CSS values are always visible). The generator runs automatically via `predev`/`prebuild` in `package.json`, and also via `npm run generate-tokens` if needed manually.

Currently manages: colors (accent, text, text-muted, surface), border radii (sm/md/lg), animation durations (instant/fast/normal), easing curves, `--met-math-size` (default 1.21em, KaTeX mode only - see §4), and `math.font` (now actually used - see §4's Phase 6 writeup; `scripts/generate-design-tokens.mjs` validates it against the known engine list, failing loudly on a typo).

Never edit the generated CSS file. The generator validates: missing required keys fail the build loudly with a clear error message.

---

## 8. How to actually work on this repo

```bash
pnpm install          # or npm install - both lockfiles are kept in sync
pnpm dev              # Vite dev server against index.html (a DokuWiki-page stand-in - see its own header comment)
pnpm build            # tsc --noEmit + vite build -> dokuwiki-plugin/metcomponents/dist/
pnpm test             # vitest run - full unit suite
pnpm lint             # biome check .
pnpm lint:fix         # biome check --write .
pnpm run check:bundle-size   # asserts both math engines stay isolated + per-chunk budgets - run after any build
```

**Before any code change**: read the relevant section of `PROJECT_PLAN.md` §3 (Current Status) if touching something with non-obvious history (the lightbox, the caption pipeline, the width-tracking fix, anything with a long comment explaining "why" - those comments exist because the reasoning wasn't obvious the first time either).

**Verification standard for this project** (established and repeated many times): don't declare something fixed because it typechecks or because the code reads correctly - actually run it. For CSS/JS: a real Playwright browser session, checking real computed styles/DOM/behavior. For PHP (`syntax.php`): a standalone harness stubbing just enough of DokuWiki's `SyntaxPlugin`/`Doku_Handler`/`Doku_Renderer` types to instantiate and run the REAL class directly (examples of this exact pattern exist throughout this project's history if you need to reconstruct it) - `test-syntax.php` in `dokuwiki-plugin/metcomponents/` is the maintained, permanent version of this for regression coverage.

**Before considering any task done**: typecheck clean, lint clean, full test suite passes, and for anything touching rendering/CSS/PHP, real-browser or real-PHP-class verification specifically of the thing that changed - then package a checkpoint zip and deliver it. Don't batch multiple completed tasks before delivering.

---

## Keeping this file current

**This file must be updated at the end of every work session, before the final checkpoint of that session is delivered** - treat it as part of "done," not an optional extra. Specifically update:
- §2 (Current state) - what's newly done, moved from §4/§5 into "done."
- §5 (Immediate next step) - currently Phase 8 (testing/CI/accessibility maturity); replace when that's done.
- §7 (Tooling) - only if a dependency/tooling change was made.
- Anything in §1-3 that's no longer accurate (a philosophy/pattern that changed, a constraint that got resolved).

If you're an LLM finishing a session: do this update yourself, as one of the last things you do, before the final checkpoint zip - don't leave it for "next time." A stale HANDOVER.md is worse than a slightly-too-long one; when in doubt, include the detail.
