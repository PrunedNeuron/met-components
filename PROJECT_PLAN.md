# met-components — Project Plan

**Purpose of this document:** a single reference for what this project is, how it's built, where it actually stands today, what an external review got right (and where it didn't), and what to do next — in priority order. Meant to be updated as work gets done, not written once and forgotten. See `HANDOVER.md` for a shorter, self-contained orientation for anyone (or any LLM) picking this project up fresh - that file is kept current alongside this one at the end of every session.

*Last updated: this session - Phase 6 (MathJax v4 migration) implemented, verified, and shipped; see §5's Phase 6 entry for the full detail, and §7's tooling note on `@mathjax/src`/`@types/node`. Phases 1 through 5 remain complete and verified as of the previous update. Everything under "Current Status" and "Verified Findings" was checked directly against the real source or a real running build, not assumed.*

---

## 1. Project Description

**wiki-components** is a small library of rich, interactive content components — `<wiki-figure>`, `<wiki-figure-grid>`, `<wiki-math>`, `<wiki-carousel>` — authored in React/TypeScript, compiled to native Custom Elements, and embedded in a DokuWiki-based meteorology research wiki (University of Bonn, SPP2115/REALPEP/PROM projects) via a small PHP syntax plugin.

**Why this shape:** the deployment target is a DokuWiki server with no Node/npm at runtime and no build step on the server itself. The project is built locally/in CI, and only the build *output* ever touches the server. Authors write wiki markup like `<wc figure src="..." caption="...">`, the PHP syntax plugin translates it to `<wiki-figure src="..." caption="..."></wiki-figure>`, and a small loader script (injected via `TPL_METAHEADER_OUTPUT`) upgrades that tag into a fully interactive component with its own Shadow DOM — fetching only the code that specific page actually needs (see §2).

**Who authors content:** researchers writing wiki pages with figures, image galleries, inline/display math, and (eventually) image carousels — mostly scientific figures, plots, and multi-panel diagrams that benefit from lightbox viewing, captions with LaTeX, and responsive layout.

**Trust model** (confirmed directly with the project owner): edit access is restricted to fully trusted individuals — currently almost entirely one person. This matters concretely: it's why the caption sanitization allowlist (`RichCaption.tsx`) stays reasonably permissive (real HTML in captions is treated the same trust level as the project's own `htmlok`-style passthrough elsewhere) rather than being locked down further, and it's why `syntax.php`'s attribute handling (see §3) is fixed with a generic safety net (blocking event-handler attributes, escaping quote characters) rather than a strict per-component allowlist that would need updating every time a new component is added.

### Technologies used, and why

| Technology | Used for | Why this one |
|---|---|---|
| React 19 | Component implementation | Team familiarity; hooks fit the interactive-state-heavy components (zoom/pan, lightbox, expandable captions) well |
| TypeScript | Type safety across the whole codebase | Catches an entire class of bugs (found several this session) before they ever reach a browser |
| Vite 8 (Rolldown-based) + Lightning CSS | Build tool, bundling, CSS transform | Fast Rust-based tooling; genuine multi-entry code-splitting (critical - see §2/§3) |
| `@r2wc/react-to-web-component` (+ `@r2wc/core` directly) | Wraps each React component as a native Custom Element | Small, does exactly one job well; `@r2wc/core`'s custom-renderer hook is what made constructable stylesheets possible without replacing it (see §3) |
| DOMPurify | Sanitizes rich caption HTML | Defense-in-depth against accidental markup issues, not a hostile-author threat model (see Trust model above) |
| MathJax v4 (`@mathjax/src`) + KaTeX | Renders LaTeX math in captions and `<met-math>` | MathJax v4 is the default as of Phase 6 - New Computer Modern font + `matchFontHeight` auto-aligns math to the surrounding text's ex-height, pairing well with Inter. KaTeX remains fully supported as a build-time fallback (`build.config.yaml`'s `math.font: null`) - both engines' code stays in the codebase, dispatched via `src/shared/mathRenderer.ts`/`src/shared/RichCaption.tsx`, and only the configured one ever ships in a real build (see §5 Phase 6). Both engines' font payloads are large (KaTeX ~1.4MB, MathJax's core+font comparable) - lazily loaded and, for MathJax, self-hosted rather than CDN-loaded (see §5 Phase 6) so pages without math never pay for it |
| `lucide-react` | All icons project-wide (close, chevrons, zoom, download, etc.) | Single consistent icon set, replacing a growing pile of hand-drawn inline SVGs |
| Vitest + Testing Library | Component-logic unit tests | Fast, jsdom-based - good for logic, not for real layout/Shadow-DOM/pointer-event behavior (see Playwright note below) |
| Playwright (ad hoc scripts this session) | Real-browser verification | jsdom can't see real CSS layout, `position: fixed` behavior, or genuine pointer/wheel events - several real bugs this session were ONLY caught this way, not by unit tests |
| PHP (DokuWiki plugin API) | `syntax.php` (wiki markup → custom element tags), `action.php` (script injection) | The only two files that ever run on the actual server; everything else is pre-built |
| Biome | Linting + formatting | Fast, single tool for both, already caught several real bugs this session (not just style nits) via its rules-of-hooks and exhaustive-deps checks |

---

## 2. Architecture (as it actually exists today)

```
DokuWiki page markup
   <wc figure src="..." caption="...">
        │
        ▼
dokuwiki-plugin/wikicomponents/syntax.php  (PHP, parses <wc ...> tags,
        │                                   whitelists/escapes attributes)
        ▼
<wiki-figure src="..." caption="..."></wiki-figure>   (raw HTML in the page)
        │
        ▼
wiki-components.js  (~2.4KB loader, the ONLY thing every page fetches -
        │            loaded via action.php as <script type="module">)
        ▼
src/bootstrap.ts → scans the page for which wiki-* tags actually exist
        │           (+ a MutationObserver for content added later, e.g.
        │           DokuWiki's own live edit preview)
        ▼
Dynamically imports ONLY the matching chunk(s) - e.g. a page with just a
        │   figure never fetches Carousel's code, or KaTeX's ~1.4MB font
        │   payload, at all
        ▼
Each *.element.ts registers its component via r2wcWithStyles (a thin
        │   wrapper around @r2wc/core with one addition: adopts shared,
        │   pre-parsed CSSStyleSheet objects onto the new shadow root)
        ▼
Shadow DOM root, adoptedStyleSheets (not per-instance <style> tags),
    React renders inside
```

**This is a real architectural change from earlier in the project's life** (see §3) - previously `src/register.ts` eagerly bundled every component, KaTeX, and React into one ~2MB file every page paid for regardless of what it actually used. `register.ts` still exists, unchanged, as the **dev-only** entry point (`index.html` loads it eagerly for local iteration convenience) - `src/bootstrap.ts` is the real, lazy, page-aware production entry.

**Components** (`src/components/`): `Figure`, `FigureGrid`, `MathTex`, `Carousel` — each is a folder with `X.tsx` (the React component), `X.element.ts` (registers the custom element via `r2wcWithStyles`, builds its adopted stylesheet list), `X.css` (component styles, imported as an inline string), and usually `X.test.tsx` (Vitest + Testing Library).

**Entry points** (`src/entries/`): one tiny file per custom element **tag name** (`wiki-figure.ts`, `wiki-math.ts`, etc. - named after the TAG, not the component folder, since those don't always match: `MathTex`'s tag is `wiki-math`, not `wiki-math-tex`). Each file is a single side-effect import of its component's `.element.ts`. This is the layer `bootstrap.ts`'s `import.meta.glob` discovers dynamically - adding a new component means adding `Component/Component.element.ts` (as always) plus one new one-line file here, and zero other files need to change.

**Shared code** (`src/shared/`): the lightbox system (`LightboxPortal.tsx`, `useLightboxZoom.ts`, `useScrollLock.ts`, `useDismissableOverlay.ts`, `useExpandableCaption.ts`, `ScrollZoomHint.tsx`), the caption/sanitization pipeline (`RichCaption.tsx`, `useCaptionHtml.ts`), lazy KaTeX loading (`katexStyles.ts` - `loadKatexCss()` async + `getCachedKatexCss()` sync, see §3 for why both exist), the constructable-stylesheets machinery (`stylesheets.ts`'s cache, `r2wcWithStyles.ts`'s r2wc wrapper), shared CSS tokens (`figure-base.css`), small utilities (`cssVars.ts`, `shadowPresets.ts`, `modifiers.ts`, `icons.tsx`, `useImageLoadStatus.ts`, `useImageDownload.ts`).

**Build**: Vite 8, multi-entry (`src/bootstrap.ts` is the one real entry Rollup is told about directly; every component/vendor chunk is discovered automatically via the dynamic `import()` calls inside it) → many small, content-hashed chunks → `dokuwiki-plugin/wikicomponents/dist/`. A bundle-size budget script (`scripts/check-bundle-size.mjs`, wired into CI) fails the build if the loader or any component chunk regresses back toward eager-bundling everything. Deployed via GitHub Actions (rsync over SSH) to the correct path (fixed this session - see §3).

**Testing**: Vitest + Testing Library (jsdom) for component logic (103 tests, all passing); ad hoc Playwright scripts have been used extensively this session for real-browser verification of things jsdom can't see (CSS layout, Shadow DOM, `position: fixed`, pointer events, real chunk-loading behavior over an actual HTTP server) — promoting these into a committed, repeatable suite is still pending (Phase 5 below).

---

## 3. Current Status

### Lightbox chrome & interaction fixes (this session) — done and verified
A round of concrete, user-reported bugs in the lightbox, each root-caused (not just patched) and confirmed in a real browser:
- **Pan felt jerky/tiny, "the cursor just drags the image"**: root cause was native browser image-drag - an `<img>` is draggable by default, and mousedown+move on one starts the browser's own ghost-preview drag operation, fighting the custom pointer-based pan logic for the same gesture. Fixed with `draggable={false}` plus `-webkit-user-drag: none` as defense-in-depth. Verified with a real, slow, multi-step mouse drag (not synthetic event dispatch, which would have missed this bug entirely) - `dragstart` never fires, and a 150×75px drag now produces exactly `translate(150px, 75px)`.
- **Buttons sometimes invisible or overlapping the image**: root cause was that the figure box has no background of its own, so buttons positioned at fixed corner offsets landed on whichever was underneath - the dark backdrop or the image's own background - purely depending on that image's size and aspect ratio. Fixed structurally, not cosmetically: the lightbox figure is now a three-row grid (`auto minmax(0,1fr) auto` - toolbar, viewport, caption), with close/download/zoom controls living in a dedicated toolbar row that the image viewport can never grow into, regardless of the image's own dimensions. Verified across a large white image, a tiny image, and a very tall image - the toolbar's bottom edge never overlaps the image's top edge in any case.
- **Caption fading away on zoom even when unnecessary**: this behavior made sense under an earlier, non-transform-based zoom implementation, but became actively wrong once zoom became a pure CSS transform - the viewport's layout size never changes regardless of zoom level, so collapsing the caption never freed any real space at all. Removed entirely; verified caption height/opacity are now unchanged before and after zooming.
- **Investigated (not a bug) — CORRECTED, see below**: a caption showing only "Figure 1" with nothing else, for a `title`-only figure with no separate `caption` attribute - confirmed via direct test that this is correct behavior given *that* input (`buildCaptionHtml` correctly renders just the title when there's no caption body). This conclusion was correct only for the narrow case actually tested (no `caption` attribute at all) - it did NOT generalize to the real, separately-reported case of a figure with BOTH `title` and a rich, multi-line `caption`, which is a genuine bug (see "Multi-line caption attribute silently dropped" below, next session).

### Multi-line caption attribute silently dropped (`syntax.php`) — found and fixed
A real, reported regression: `<wc figure ... title="Figure 1" caption="<long, multi-line, multi-paragraph rich text>">` rendered showing only "Figure 1", with the entire caption missing - easy to mistake for the *already-investigated, already-correct* "title-only, no caption attribute" case directly above, but this input DID have a `caption` attribute; it was silently vanishing during PHP parsing, not going unrendered by design.

**Root cause, confirmed via a standalone PHP reproduction of the actual reported input (not assumed from reading the regex):** `parseAttrs()`'s regex, `/([a-zA-Z][a-zA-Z0-9-]*)\s*=\s*(["\'])(.*?)\2/`, has no `s` (DOTALL) modifier. In PCRE, `.` never matches a literal newline without it. A multi-line `caption="..."` value - a completely normal, expected way to author a long rich caption across several lines - therefore fails to match AT ALL, since the lazy `.*?` can't cross the first `\n` it hits to reach the closing quote several lines later. The attribute isn't rendered empty; it's simply never added to the parsed attribute map at all. A second, confirmed-in-the-same-repro symptom: when the caption contains an embedded single-quoted HTML attribute (e.g. `<span style='...'>`, a common case for rich captions), the regex engine's next match attempt - resuming partway through the abandoned caption value - picks that up as if it were its own stray top-level `style` attribute, which then also got silently passed through (harmless, since it's not one of the `on*` attributes the security fix drops, but visibly wrong and a symptom worth documenting since it's what actually surfaces when debugging this by inspecting parsed attributes).

**Fix**: added the `s` modifier: `/(...)\2/s`. Verified two ways, not just one: (1) a standalone PHP harness stubbing just enough of DokuWiki's `SyntaxPlugin`/`Doku_Handler`/`Doku_Renderer` types to instantiate the REAL `syntax_plugin_wikicomponents` class directly and run `handle()`+`render()` against the exact reported markup - full rich caption now renders correctly, no stray `style` attribute, and the existing `onclick`-stripping/quote-escaping security behavior is unaffected; (2) `test-syntax.php` (the project's existing standalone regression harness, run against a real DokuWiki checkout) updated accordingly.

**A real gap in the existing test suite was found and closed, not just the bug**: the pre-existing multi-line-caption test only asserted that a LATER, single-line sibling attribute (`caption-align="left"`) survived - which it did even WITH this bug present, since that attribute is parsed by a separate, unaffected regex match. This is exactly why the bug shipped despite a test that looked like it covered "multi-line captions." Fixed by asserting on the actual caption content itself, and added a second, dedicated test reproducing the exact embedded-single-quoted-style-attribute shape from the real report.

### Lightbox toolbar/caption not hugging the image's actual rendered edges (height-constrained images) — found and fixed
A second real, reported bug from the same session: in a figure's lightbox, the toolbar (close/download/zoom buttons) and caption were visibly wider than the image itself - "far away" from its actual edges - specifically for any image where HEIGHT, not width, is the binding constraint (a portrait-oriented or multi-panel scientific figure, the exact shape of figures this wiki actually hosts, is a common case for this). Confirmed via screenshots showing toolbar buttons stretched close to the full lightbox width while the image rendered much narrower, height-capped well inside that width.

**Root cause, confirmed via a real-browser Playwright measurement (a controlled 1000×1800 test image), not assumed from reading the CSS:** `.dw-figure__lightbox-figure`/`.dw-figure-grid__lightbox-figure` (the CSS Grid box containing the toolbar/viewport/caption rows) has no explicit width - its "auto" column-width sizing is left to the browser. For a WIDTH-constrained image (the common case, and the only case this had previously been checked against), the image's rendered width and its natural/intrinsic width are close enough that this was never noticed. For a HEIGHT-constrained image, they diverge sharply: the browser's max-content track-sizing pass has no way to know, in advance, what width the image will actually render at once its height is capped - that resolution is itself circular (the available height depends on the box's own height, which depends on the toolbar/caption rows, which is what's being solved for) - so it falls back to the image's natural pixel width instead. Measured directly: a 1000×1800 test image, height-constrained down to a 404px rendered width, produced a 1000px-wide toolbar/caption/figure box - not 404px. Confirmed independent of zoom state (identical box width before and after a click-to-zoom test) since zoom is a pure paint-only CSS `transform`, never a layout change.

A second, related gap in the same area: `.dw-lightbox-viewport` had `overflow:hidden` (needed for pan/zoom clipping) but no `border-radius`, unlike the on-page `.dw-figure__media` frame, which pairs the two - so the lightbox's clipped viewing area didn't carry the same subtle rounded-corner look used everywhere else in the component whenever the image was larger than the viewport (any time zoom is engaged).

**Fix**: added a `ResizeObserver` in the shared `useLightboxZoom.ts` hook - used by both `Figure` and `FigureGrid`, so one fix covers both - that tracks the lightbox `<img>`'s actual, already-layout-resolved rendered width (found via `imgEl.closest(".dw-figure__lightbox-figure, .dw-figure-grid__lightbox-figure")`, since both components nest the viewport as that element's direct descendant) and applies it directly to that ancestor box's `width`. A matching `transition: width var(--dw-figure-duration-smooth) var(--dw-figure-easing)` was added to both components' own `.dw-figure__lightbox-figure`/`.dw-figure-grid__lightbox-figure` rules (already covered by the existing `prefers-reduced-motion` override on those same selectors, no extra work needed there) so the correction animates smoothly - in sync with the entrance animation on open, and smoothly on any later change such as a window resize altering how much height a height-constrained image actually gets - rather than snapping. `border-radius: var(--dw-figure-radius)` was added to the shared `.dw-lightbox-viewport` rule in `figure-base.css`.

**Verified empirically, on both components, not assumed from the diff:**
- Toolbar, caption, viewport, and image all now measure identically (e.g. 395.3px wide, matching left/right edges to sub-pixel precision) for the same 1000×1800 repro image, both at rest and while zoomed - confirmed via `getBoundingClientRect()` in a real Playwright Chromium session, and visually via screenshots.
- Confirmed on `FigureGrid`'s gallery lightbox too (383px, matching edges) - including that prev/next controls remain correctly, independently positioned at the LIGHTBOX SCRIM's own screen edges (by design - they navigate between images, a different concern from the toolbar's "act on the current view" buttons, and were never part of this bug).
- Confirmed the width correction genuinely ANIMATES, not snaps: shrinking the browser viewport mid-test showed an intermediate width value between the before/after states, with `getComputedStyle` confirming an active `width` transition.
- Confirmed the rounded corner via `getComputedStyle(...).borderRadius === "6px"` and visually via a magnified screenshot crop.
- Confirmed no regression for the common (width-constrained) case with a separate wide 1600×900 control image - toolbar/caption continued to hug the image correctly there too.
- jsdom has no `ResizeObserver` implementation at all - added a minimal no-op stub to `src/test-setup.ts`, following the exact same established policy this file already uses for jsdom's missing Constructable Stylesheets support (a test-environment gap, not a signal to add environment-detection branches to production code). Full 103-test suite passes; typecheck clean.



### Site-wide animation system (this session) — done and verified
Previously, a handful of ad hoc, slightly-inconsistent animations (some hardcoded durations like `0.4s`, `0.08s` instead of shared tokens). Now formalized as one documented system in `figure-base.css`'s `:host` block: one easing curve (`--dw-figure-easing`, Material's "standard" curve, deliberately used for everything rather than different curves for different situations) and three durations (`--dw-figure-duration-instant` for press/active micro-feedback, `-fast` for hover/toggle, `-smooth` for entrances/exits) - documented inline as the canonical reference for any future animation work, anywhere in the project.
- Icon buttons (close, download, zoom, prev/next) now have a layered hover/active animation: background + a soft box-shadow lift on the **button**, scale + a subtle stroke-width increase (2 → 2.4) on the **icon** itself - deliberately split this way so the icon-level scale never collides with position-critical transforms some buttons already carry (FigureGrid's prev/next use `translateY(-50%)` for centering).
- The download button's success checkmark now animates through its actual stroke (`stroke-dasharray`/`stroke-dashoffset`, "drawing" the checkmark), layered on top of the existing scale/opacity pop - a concrete example of an icon animating via its stroke, not just size.
- Extended the SAME shared token system to `Carousel` and `MathTex`, which previously didn't even adopt `figure-base.css` and so had no access to these tokens at all (each custom element's shadow root is its own isolated scope) - a real architectural gap for "site-wide consistency," now closed. `Carousel`'s dot buttons (otherwise still deferred, see §6) got a minimal, consistent hover/active treatment using the same tokens as a result, at essentially no cost.
- All new animations respect `prefers-reduced-motion`, consistent with the project's existing approach elsewhere.

### P0 and P1 (see §5's roadmap) — done and verified this session

**P0 - critical fixes:**
- **Security**: `syntax.php` no longer interpolates raw wiki-markup attributes into the output tag. Attributes are now parsed individually; any attribute NAME starting with `on` (case-insensitive - `onclick`, `onerror`, etc.) is dropped entirely, and every value's quote character is escaped so a crafted value can't break out of its attribute boundary. Verified with a standalone PHP test harness (installed a real PHP interpreter to run it, since no `php` binary or DokuWiki checkout was available) covering both the exploit cases AND that legitimate embedded HTML in captions (`<br>`, `<strong>`, `<a href>` - a real, separately-fixed bug from earlier in this project's life) still survives correctly.
- **CI deploy path**: fixed - was rsyncing a nonexistent root `dist/`, now correctly points at `dokuwiki-plugin/wikicomponents/dist/`.
- **Documentation**: `README.md` no longer references the nonexistent `WIKI-COMPONENTS-GUIDE.md` - it now correctly routes to this file (`PROJECT_PLAN.md`) for project/architecture/status context and `REFERENCE.md` for the component API reference.

**P1 - bundle size & load performance:**
- **Code splitting**: real, verified multi-chunk loading (see §2's diagram). Confirmed directly over a local HTTP server (not `file://`, which doesn't support ES modules correctly) that a page with only a figure fetches ONLY the figure + shared-React chunks - not KaTeX, not Carousel, not FigureGrid. The loader itself shrank from a single ~2.04MB bundle to ~2.4KB.
- **Lazy KaTeX**: KaTeX's JS and CSS/fonts (~1.4MB) are now behind a dynamic `import()`, triggered only when a caption is actually detected to contain math (`mightContainMath`). Verified: a math-containing caption correctly triggers the fetch and renders with the correct font; a non-math caption never fetches it at all. Handles a real subtlety - the lightbox's own CSS is built via synchronous string concatenation (can't await a promise mid-render), so `Figure`/`FigureGrid` proactively trigger the load on mount (covering both the on-page caption and any lightbox-only caption override) well before a user could plausibly open the lightbox.
- **Constructable stylesheets**: every component now shares parsed `CSSStyleSheet` objects via `adoptedStyleSheets` instead of each instance injecting its own `<style>` tag. Verified via reference-equality checks in a real browser - two `Figure` instances literally share the same `CSSStyleSheet` object, not separately-parsed copies. Required a small, custom wrapper around `@r2wc/core` (`r2wcWithStyles.ts`) since the higher-level `@r2wc/react-to-web-component` package doesn't expose a hook for this - found by reading its actual source.
- **Bundle-size budget in CI**: `scripts/check-bundle-size.mjs` fails the build if the loader exceeds 15KB or any component/shared chunk exceeds its budget, and flags KaTeX font data appearing outside its own chunk. Verified it correctly passes on the real build and correctly fails when a regression is simulated.

**A real bug was found and fixed mid-implementation, not glossed over**: switching to multi-chunk output caused Vite to emit KaTeX's fonts as separate files referenced by a root-relative `url(/assets/...)` path - broken on the real deployment (this bundle lives under `/lib/plugins/wikicomponents/dist/`, not the domain root), and fundamentally incompatible with how this CSS is actually loaded (`CSSStyleSheet.replaceSync()` on a plain string has no "base URL" to resolve a relative path against at all, unlike a real external stylesheet). Fixed by raising the asset-inlining threshold so fonts stay base64-embedded, self-contained regardless of where the CSS string is parsed or adopted. Confirmed fixed by inspecting the actual built output for both the broken and corrected states.

**Full pipeline verified clean throughout**: 103/103 unit tests, lint, and type-check all pass; comprehensive real-browser Playwright checks confirm all four components render and function correctly (including the full lightbox feature set - zoom, click-to-toggle, download, math rendering both on-page and inside the lightbox) under the new loading architecture, with no regressions to any of this session's earlier lightbox work.

### Figure & FigureGrid — mature, extensively hardened this session
These two are the actual center of gravity of the project. Earlier this session (before the P0/P1 work above): a completely broken pan/zoom implementation (wrong transform-math, verified against a real browser transform-order test), click-to-toggle-zoom, zoom in/out buttons, an animated scroll hint, a download button, a caption that could disappear entirely under a large image (flexbox automatic-minimum-size gotcha), an "ugly vignette" gradient replaced with a plain "Show more" toggle, and - the big one - the lightbox being captured by `position: fixed`'s "any ancestor with `transform`/`filter`/`contain` breaks fixed positioning" behavior, fixed via `LightboxPortal.tsx` portaling the lightbox to `document.body`. A related flexbox limitation (`max-height` on a column container not reliably constraining a large image) was fixed by switching that layout to CSS Grid.

### MathTex — renamed to Math this session (see §5 Phase 1)
53 lines. Renders LaTeX via KaTeX (now with lazily-loaded CSS, unconditionally for this component specifically - see §2 - since `<wiki-math>`/`<met-math>` always needs it, unlike Figure/FigureGrid where math is optional).

### Carousel — REMOVED from the codebase (this session)
Was genuinely early-stage (39 lines: an `<img>`, a track, dot buttons - no keyboard nav, no accessible slide semantics, no touch support, no captions, no lightbox integration). Per explicit project-owner decision, deleted entirely rather than carried forward as unfinished scaffolding - `src/components/Carousel/`, `src/entries/wiki-carousel.ts`, and all references removed. If/when carousel-style functionality is wanted again, it will be designed fresh under whatever conventions exist at that time (naming, architecture, accessibility baseline), not resurrected from this version. `bootstrap.ts`/`register.ts` needed zero changes for this removal - both are glob-based auto-discovery, confirmed by inspection, which is exactly the property that made this a clean, low-risk deletion.

### Known, verified problems not yet fixed
- **Mobile responsiveness**: real, but partial - Container queries are already used well for width-based layout adaptation. But there's been no dedicated mobile/touch pass: touch target sizing in the lightbox toolbar (zoom buttons, download button, close button), the touch equivalent of "scroll to zoom" (pinch-to-zoom isn't currently handled), and small-viewport lightbox chrome density haven't been specifically audited or tested on a real small viewport. Scheduled as Phase 4 below.

---

## 4. External Code Review — Triage, Round 2

Two further AI-authored reviews were provided this session: (A) a proposed `met-` naming specification, and (B) a broad architecture/standards review claiming to have "inspected the actual repository." Both were checked against the real source rather than accepted at face value - several claims in (B) were verified **empirically** (real browser tests via Playwright, not just reading code), which caught things reading alone would have missed, and also caught at least one claim that was flatly wrong.

### Confirmed correct via direct empirical verification — high-confidence, real findings
| Finding | How it was verified |
|---|---|
| The current `syntax.php` comment's own reasoning - "htmlspecialchars() would break embedded HTML like `<br>`" - is **wrong**. Browsers decode HTML entities in attribute values before JS ever reads them, so escaping `<`/`>`/`&` would NOT break the embedded-HTML feature. | Playwright test against a real DOM: `title="&lt;strong&gt;hi&lt;/strong&gt;"` → `element.title === "<strong>hi</strong>"`, decoded. |
| **A real, previously-unknown corruption bug exists today** because of the above: a caption containing a bare `&` immediately followed by certain words (`&copy`, `&amp`, `&reg`, etc. - HTML5's ~106 legacy semicolon-optional named entities) gets silently corrupted (`&copy` → `©`) since `&` is never escaped to `&amp;`. | Playwright test with `caption="...&copy"` on the actual output pattern `syntax.php` produces today - confirmed the corruption directly, not hypothesized. |
| Figure's on-page lightbox trigger is `<div role="button" tabIndex={0}>` with manual Enter/Space handling, not a real `<button>` - inconsistent with FigureGrid, which already uses a real `<button>`. | Read both files directly; confirmed FigureGrid's pattern is the better, already-proven one. |
| `useScrollLock`'s `unlock()` unconditionally clears `document.body.style.paddingRight`, without ever having saved the page's own pre-existing value - a real, currently-shipping bug for any page with its own inline `paddingRight`. | Read `useScrollLock.ts` directly - `previousBodyStyle` captures `position`/`top`/`width`/`overflow` but never `paddingRight`. |
| No `:host { display }` rule exists on any component, and no URL/protocol allowlist exists for `src`/`fullSrc`/`href`. | Playwright: `getComputedStyle(document.querySelector('wiki-figure')).display === "inline"` today. `grep` for any sanitizer/protocol check in `src/`: zero matches. |
| Boolean props (`zoomPan`, etc.) require an explicit `="true"` value - bare attribute presence (`<wiki-figure zoom-pan>`) does NOT work as `true`. | Read `@r2wc/core`'s actual `boolean` transform: `parse: (value) => /^[ty1-9]/i.test(value)`. A bare attribute yields `""` via `getAttribute`, which fails that regex. |

### Confirmed **factually wrong** in review (B), despite its "I inspected the actual repository" framing
| Claim | Reality |
|---|---|
| "The repository does not currently contain a `.github/workflows` directory... CI claims are a documentation/repository mismatch." | **False.** `.github/workflows/deploy.yml` exists and already runs `lint → test → build → check:bundle-size` before every deploy. Confirmed by reading the file directly. |

This is the second time in this project's life an AI review has made a confident, specific, checkable claim about the repo that turned out to be false on direct inspection (the first was an earlier review's `.gitignore` claim, §4 Round 1). The lesson stands: verify, don't trust the framing.

### Adopted as-is (this session's work, see §5 below)
- The `htmlspecialchars`/`&`-escaping fix, URL protocol allowlist, `useScrollLock` paddingRight fix, `:host`/`[hidden]` contract, Figure's real-`<button>` conversion, and `plugin.info.txt`/`LICENSE` cleanup - all confirmed real, all small and low-risk. Scheduled as Phase 3.
- The `met-` naming specification (review A) - adopted, starting immediately (Phase 1), **with a legacy-compatibility layer the original document never addressed** (see §5).
- Figure/FigureGrid's genuinely duplicated ~24-prop surface (confirmed by direct comparison: `radius`, `shadow`, `accentColor`, `background`, `borderWidth`, `borderColor`, `borderOpacity`, `hoverEffect`, `hoverIntensity`, `hoverDuration`, `loadAnimation`, `clickAction`, `zoomPan`, `maxZoom`, `captionAlign`, `captionStyle`, `captionMinWidth` are identical between the two components' `.element.ts` files) - confirms the project owner's own independent observation. Scheduled as Phase 2, combined with the previously-deferred modifier/prop-grouping refactor (§4 Round 1) into one deliberate redesign.
- WCAG 2.2 SC 2.5.7 (dragging alternative for zoom/pan) - real, current WCAG 2.2 AA criterion. Scheduled as Phase 7.
- Native `<dialog>` migration, first-party Custom Element adapter (replacing the `@r2wc/core` bypass), typed CE declarations, custom events, print styles, responsive image API, `::part()` contract, DokuWiki attribute schema validation, dependency automation, release/semver governance - all judged genuinely valuable, all scheduled at appropriate later phases (see §5), none discarded.

### Explicitly discarded, with reasons
| Recommendation | Why discarded |
|---|---|
| "Reconsider the Liquid Glass / frosted-blur visual direction" (review B, §34) | **Overridden by explicit project-owner preference.** The current design is being kept: it's judged good enough for academic use, consistent, and modern. Not revisited. |
| Institutional npm scope (`@uni-bonn/met-components`) | Review A's own advice was "don't prematurely invent this" - agreed, no such scope currently exists. Revisit only if one is actually issued. |
| Promoting `<met-lightbox>`, `<met-gallery>`, `<met-zoom>` to public standalone components | Review A explicitly argues against this ("don't promote an internal mechanism to a public name without an explicit API decision") - agreed, these stay internal implementation details of Figure/FigureGrid. |
| Storybook or a dedicated component playground | Review B's own reasoning was "only if it materially improves component development" - it wouldn't, for a 2-3-component library with a working `index.html` harness. Not planned. |
| Rearchitecting `@r2wc/core`'s boolean-attribute parsing to support bare-presence booleans (`<met-figure lightbox>` instead of `lightbox="true"`) | Valid nuance, but DokuWiki's own authoring syntax is fundamentally `name="value"`-oriented (confirmed: `syntax.php`'s `parseAttrs` only ever produces value pairs) - explicit `="true"`/`="false"` is the natural, already-documented convention for this specific authoring surface, not a bug. Not changing. |
| Carousel-specific naming/accessibility recommendations from both reviews (`<met-carousel>` vs `<met-gallery>`, carousel keyboard/touch/ARIA work) | Moot - Carousel was removed entirely this session (see §3). |
| Chasing "latest" dependency versions | Both reviews explicitly agree this isn't a goal in itself. Current versions (React ^19.1, TypeScript ^5.9, etc.) are current enough; dependency updates happen via the existing update process, not a version-chasing pass. |

---

## 5. Roadmap (priority order, current)

### ~~Phase 0 — Critical, low-risk fixes~~ — DONE
### ~~Phase 1 — Bundle size & load performance~~ — DONE
### ~~Carousel removal~~ — DONE (this session, see §3)

### Phase 1 — `met-` naming migration — DONE, see §3/§4
Adopting review A's naming specification (public tag names, DokuWiki authoring syntax, CSS namespace, PHP plugin identity, `MathTex` → `Math`), but - critically, since already-published wiki pages exist using the current names (confirmed: the actual `corsipp_2025_1.png` figure fixed earlier this session uses live `<wc figure>` markup) - **with a legacy-compatibility layer the original document never considered**:
1. Custom Element tags: `wiki-figure`/`wiki-figure-grid`/`wiki-math` → `met-figure`/`met-figure-grid`/`met-math`. The OLD tag names remain registered as aliases pointing at the identical implementation, so any already-published page (or any raw HTML-embedded old tag) keeps working indefinitely, not just through a deprecation window.
2. DokuWiki authoring shorthand: `<wc figure ...>` → `<met figure ...>`. `<wc ...>` keeps working (both patterns parse to the same PHP handling), so no existing wiki page text needs to change.
3. CSS namespace: `.dw-*` → `.met-*`, `--dw-*` → `--met-*`, throughout.
4. PHP plugin identity: `dokuwiki-plugin/wikicomponents/` → `dokuwiki-plugin/metcomponents/`, `syntax_plugin_wikicomponents`/`action_plugin_wikicomponents` → `syntax_plugin_metcomponents`/`action_plugin_metcomponents`. **Requires a manual step outside this codebase**: the live DokuWiki server's actual plugin folder and the `DOKUWIKI_PLUGIN_PATH` deploy secret must be updated to match, since CI only rsyncs to whatever path that secret already points at - this repo change alone does not move anything on the server.
5. Bundle filename: `wiki-components.js` → `met-components.js`. Package name: `wiki-components` → `met-components`.
6. `MathTex` → `Math` (component, files, directory) - confirmed safe (no internal use of the global `Math` object in that file to shadow).
7. Directory restructuring (`Figure/` → `figure/`, etc., per review A's proposed tree) was **deliberately deferred to Phase 2b below**, not done alongside this - it would just get moved again during the Figure/FigureGrid architectural rewrite, so doing it twice would have been wasted churn.

### Phase 2 — Figure/FigureGrid architectural unification — DONE this session (prop/modifier grouping and directory restructuring deferred, see below)
Combined two previously-separate, previously-deferred items: the ~24-prop duplication between Figure and FigureGrid (confirmed this session), and the modifier-prop-grouping refactor first raised in Round 1. **The duplication-elimination half is done and verified; the prop/modifier-grouping half is deliberately deferred** (see note at the end of this section) rather than rushed alongside a large structural change.

**What was extracted, each replacing a previously-duplicated implementation in both Figure.tsx and FigureGrid.tsx:**
- `shared/frameStyleVars.ts` - the ~10-token CSS-custom-property builder (radius, shadow, accent, background, border, hover intensity/duration, width, captionMinWidth).
- `shared/useLightboxState.ts` - one open/close/navigate state machine, replacing `useDismissableOverlay` (deleted - had no other callers) AND FigureGrid's own separate inline `galleryIndex`/`galleryClosing` reimplementation of the identical idea. Represents "open" as "index is not null" rather than a separate boolean, which is what lets Figure (always index 0) and FigureGrid (any index, freely navigable) share one implementation.
- `shared/Lightbox.tsx` - the single implementation of the entire lightbox: toolbar, viewport, zoom/pan, collapsible caption, and - only once `images.length > 1` - prev/next navigation and a counter. Figure renders it with a one-element array; FigureGrid's gallery is the identical component with its full list. This is what eliminated the ~150 lines of near-verbatim duplicated JSX and behavior (focus management, Escape/arrow keys, scroll lock, zoom-reset-on-navigate) that previously existed separately in each component.
- `shared/frameProps.ts` - one shared `FrameProps` TypeScript type + matching r2wc attribute schema (`FRAME_PROP_SCHEMA`) for the ~18 props both components declare identically, spread into both `Figure.element.ts` and `FigureGrid.element.ts` instead of independently listed in both.
- `shared/useKatexPreload.ts` - the KaTeX CSS preloading pattern (also independently duplicated in both components).

**Verified, not assumed:**
- Real production build, before/after: `Figure.element` chunk 36.9 KB → 15.0 KB; `FigureGrid.element` chunk 30.3 KB → 11.6 KB - the duplicated code is now genuinely gone, not just moved, and a page using both components measurably downloads less (the shared logic now lives once in a common chunk instead of twice).
- Full 108-test suite, typecheck, lint, and bundle-size budget all pass.
- Real-browser Playwright verification of the merged lightbox specifically (the highest-risk part of this merge): Figure's single-image mode (no counter/prev/next, exactly as before); FigureGrid's gallery mode opening at the correct clicked index; next/prev/ArrowRight/ArrowLeft navigation including wraparound in both directions; zoom-in via click-to-zoom followed by navigation correctly resetting zoom (confirmed the reset fires on every index change, not just close); backdrop-click-to-dismiss (an initial test failure here turned out to be the test clicking the centered image rather than the exposed backdrop area - confirmed correct, unchanged behavior once verified against the right coordinate, not an actual regression).

**Deliberately deferred, not forgotten:**
- The flat `modifiers="natural fit card"` string plus ~10 flat style props into more discoverable groupings, and the `figure/`/`figure-grid/` kebab-case directory restructuring - both still genuinely valuable, but doing them in the SAME pass as the above risked conflating "did the merge preserve behavior" with "did the rename also preserve behavior" if something broke, making either harder to debug. With the merge now verified independently, prop/modifier regrouping is next in line (see Phase 2b below) with its own dedicated verification pass.

### ~~Phase 2b — Prop/modifier regrouping~~ — DONE this session
Directory restructuring: `Figure/`/`FigureGrid/`/`Math/` → `figure/`/`figure-grid/`/`math/` (kebab-case, matching the public tags; PascalCase filenames kept inside, per the original naming spec's own recommendation). All imports fixed, verified via typecheck and the full 108-test suite.

Modifier/prop split - each new prop checked against what its corresponding modifier token actually does in the CSS (read directly, not guessed) before designing the split:
- `variant` ("outline"|"card"|"frame"|"quiet") and `captionPosition` ("top"|"bottom") - shared between Figure and FigureGrid.
- `fit` ("natural"|"fit"), `position` ("float-left"|"float-right"|"side"|"full-bleed"), `captionOverlay` ("none"|"always"|"hover") - Figure-only; FigureGrid has no equivalent modifiers for these. `captionOverlay` deliberately models `overlay`/`reveal` as one 3-way choice rather than two independently-combinable tokens, since `reveal` never did anything without `overlay` also being set - the prop now expresses the real relationship directly.
- `hideLightboxCaption` (Figure, boolean) and `GridImage.hideLightboxCaption` (FigureGrid per-image, boolean) - real-boolean alternatives to the `lightboxCaption="false"` magic-string convention, now more attractive given Phase 1's bare-boolean-attribute support.
- All of the above are **additive, not replacements** - `modifiers="..."` keeps working completely unchanged for any already-published content; the new props simply union into the same underlying modifier set. Same reasoning as Phase 1's tag-name aliasing, applied to props this time.
- A new shared `addKnownModifier()` helper (in `shared/modifiers.ts`) keeps the new discrete-prop form and the legacy string form validated identically: an unsupported value (e.g. `variant="quiet"` on FigureGrid, which has no such modifier) warns and is ignored either way, rather than the string form warning while the discrete-prop form silently accepted anything the broader shared TypeScript union allows.

**A real bug was found and fixed via testing, not merely written and assumed correct**: `hideLightboxCaption` used alone (without also setting `lightboxCaption`) silently did nothing on first implementation - the "is a lightbox-caption override active" check only looked at the old string prop, so the boolean's effect was only ever applied inside a branch that was never reached. Caught by an actual Playwright check of the rendered lightbox, not by reading the code back. Fixed and re-verified.

**Verified, not assumed:**
- Real-browser checks of every new prop: `variant`+`captionPosition`+`fit` produce the correct classes and DOM ordering (caption-first when `captionPosition="top"`); `captionOverlay="hover"` correctly maps to both underlying CSS classes together; `hideLightboxCaption` genuinely suppresses the lightbox caption (after the fix above); FigureGrid's `variant`/`captionPosition` equivalents behave identically; the `addKnownModifier` runtime warning fires correctly for an unsupported value.
- Full 108-test suite, typecheck, lint, production build, and bundle-size budget all pass.
- `REFERENCE.md` updated: every new prop documented, framed as "recommended, `modifiers` still fully supported" rather than a replacement.

### ~~Phase 3 — P0 correctness fixes~~ — DONE this session
1. `syntax.php`: `htmlspecialchars(ENT_QUOTES | ENT_SUBSTITUTE)` escaping - fixed the `&copy`-style corruption bug, verified with 12 checks against the real class incl. the URL allowlist below.
2. URL protocol allowlist for `src`/`full-src`/`href` (relative URLs always allowed; `http`/`https`/`mailto` always; `data:` additionally for `src`/`full-src` only, not `href`) - verified `javascript:`/`vbscript:` dropped, ordinary URLs unaffected.
3. `useScrollLock`: now saves and restores the page's real pre-existing `paddingRight` instead of wiping it - regression test added.
4. `:host { display: block }` (`inline` for Math) + `:host([hidden]) { display: none }` added to all three components.
5. Figure's lightbox trigger: real `<button>` now, matching FigureGrid - verified via a real DOM tagName check, not just role-equivalence.
6. `LICENSE` added (MIT - swap if the department needs something else). `plugin.info.txt`'s email/URL are still placeholders - real values need to come from the project owner, not fabricated.

### ~~Phase 4 — Mobile responsiveness audit~~ — DONE this session
1. Touch target sizing: toolbar buttons (download/zoom/close) were 36x36, bumped to 44x44 to match prev/next (already correct). Verified via real mobile-emulation measurement, not just reading the CSS.
2. Zoom already has a touch-friendly path: `useLightboxZoom` is built on Pointer Events (unifies mouse/touch/pen), so tap-to-toggle-zoom and drag-to-pan already work on touch without any separate implementation - confirmed by reading the hook, not assumed. True two-finger pinch-to-zoom is not implemented; not pursued further this pass given tap-to-zoom already covers the core need.
3. **Found and fixed a real gap**: the dev harness `index.html` had no `<meta name="viewport">` tag at all, so mobile-emulation testing was silently defaulting to a ~980px desktop-assumption layout viewport - meaning this project's own container-query responsive behavior had never actually been exercised under real mobile conditions locally. This affects the dev harness only (real DokuWiki pages get their viewport tag from the site's own template, which any modern DokuWiki theme already has) - but it's what made every "does this work on mobile" question during development untrustworthy until fixed. Confirmed the fix directly: before, a 375px emulated viewport reported `window.innerWidth === 981`; after, it correctly reports 375, and the lightbox figure now measurably fits within it (32px-343px within a 0-375px viewport).
4. Container-query breakpoints re-verified at the now-correctly-reported 375px width - figure and lightbox both render correctly, no overflow.

### ~~Phase 5 — Design-token system unification~~ — DONE this session (keeping Liquid Glass, unchanged)
1. Two-tier tokens added to `figure-base.css`: global (`--met-color-text/text-muted/surface/accent/focus`, `--met-radius-sm/md/lg`, `--met-duration-instant/fast/normal`, `--met-easing-standard`) and the existing `--met-figure-*` component tokens updated to default to referencing them - verified via `getComputedStyle` that resolved values are byte-identical to before (e.g. `--met-figure-radius` still resolves to `6px`), confirming this is a pure tokenizing pass with zero visual change.
2. `::part()` added on `media`/`image`/`caption` (Figure) and `items`/`caption` (FigureGrid) - verified working from real light-DOM CSS (`met-figure::part(image) { ... }` actually applies). **Lightbox-internal elements (close/zoom/lightbox-image/lightbox-caption) are NOT exposed** - a real architectural constraint, not an oversight: the lightbox portals outside the custom element's own Shadow DOM entirely (to escape `position:fixed` containment issues), and `::part()` fundamentally cannot reach content that's no longer inside the selected element's shadow tree, regardless of any `part` attribute it carries. Documented clearly in REFERENCE.md rather than adding non-functional `part` attributes that would silently do nothing. May become reachable if Phase 6's native `<dialog>` migration removes the need for the portal.
3. Liquid Glass kept exactly as-is, per explicit prior decision - this phase never touched the blur/translucency styling itself.
4. Print styles (`break-inside: avoid` on figures/grid items, lightbox/zoom-hint hidden in print) and `forced-colors: active` support (focus rings using the `CanvasText` system color, not a hardcoded one) added.

### ~~Phase 6 — Math rendering: migrate to MathJax v4 with New Computer Modern + matchFontHeight~~ — DONE this session

**Both engines coexist, dispatched by build-time config** - not a one-way rip-and-replace. `build.config.yaml`'s `math.font` defaults to `"mathjax-newcm"` now (was `null`); setting it back to `null` fully restores the previous KaTeX-only behavior, since KaTeX's own code path was left completely intact, not deleted. This matters because the config system's own pre-existing documentation already promised exactly this escape hatch, and because switching math RENDERING (a visual choice, not a wiki-authoring-syntax one) doesn't carry the same "already-published content depends on it" weight as a tag/prop rename - but keeping a fast, verified revert path costs little and removes any pressure to get the visual choice perfectly right on the first try.

**Implementation** (`src/shared/mathjax/`, `src/shared/mathConfig.ts`, `src/shared/mathRenderer.ts`):
- Uses MathJax v4's "direct/modular" API (`@mathjax/src`) - `TeX` input + `CHTML` output + `browserAdaptor()` + a single shared `mathjax.document()` instance (`shared/mathjax/engine.ts`) - deliberately NOT the "combined component" bundles (`tex-chtml.js` etc.), which self-configure from a global `window.MathJax` object set before a `<script>` tag loads them and don't expose a clean way to get the generated stylesheet back as a plain string. The direct API's `adaptor.cssText(chtml.styleSheet(document))` is what makes Shadow DOM adoption possible at all, mirroring `katexStyles.ts`'s existing pattern.
- **Two rendering primitives, matching KaTeX's own two-primitive split**: `renderTexToHtml()` (single already-known expression → HTML string, `document.convertPromise()` - used by `<met-math>`, the equivalent of `katex.renderToString`) and `renderMathInScope()` (scans an element for delimiters and typesets in place, the exact `clearMathItemsWithin`/`options.elements`/`reset`/`renderPromise()` sequence MathJax's own `MathJax.typesetPromise()` uses internally, confirmed by reading `@mathjax/src`'s compiled `components/mjs/startup.js` directly - used by `RichCaption.tsx` for freeform caption text mixing prose and math).
- **MathJax's CSS is adaptive** (only contains rules for character/font variants actually typeset SO FAR, growing as more math renders anywhere on the page) - unlike KaTeX's fixed stylesheet, this can't be cached once (`getSheet()`); `stylesheets.ts` gained `updateSheet()` (mutates the same `CSSStyleSheet` object in place via `replaceSync`, so every shadow root that already adopted it sees the update automatically) and `adoptIntoShadowRoot()` (the shared shadow-root-adoption check, deduplicating what was separately written in `RichCaption.tsx` and `Math.tsx`).
- **Self-hosted fonts, not MathJax's own jsdelivr CDN default**: `vite.config.ts`'s `mathjaxFontAssets` plugin copies the configured font's `chtml/{woff2,dynamic}/` directories (confirmed via inspecting the installed `@mathjax/*-font` packages directly) into `dist/mathjax-fonts/<font>/` at build time, and serves the same files at a matching path during `pnpm dev` too (a `configureServer` middleware) - same "deploy path unknown at build time, no external runtime dependency" reasoning as KaTeX's base64-embedded fonts (see `vite.config.ts`'s `assetsInlineLimit` comment). `shared/mathjax/fonts.ts` computes the resulting `fontURL`/`dynamicPrefix` relative to its OWN chunk's `import.meta.url` at runtime.
- **A real Vite gotcha found and fixed**: `new URL(`../mathjax-fonts/${font}/`, import.meta.url)` - Vite recognizes the EXACT literal syntactic shape `new URL(<template>, import.meta.url)` as its own "reference a static asset" convention and rewrites it at build time; since `mathjax-fonts/` isn't a real source-tree asset Vite can resolve (it's created by the plugin above, after the fact), this rewrite silently mangled the URL into `undefinedwoff2/mjx-ncm-zero.woff2` - confirmed via a real 404 in a Playwright run, not assumed. Fixed by reading `import.meta.url` into a plain local variable first (`const moduleUrl = import.meta.url`), which routes around Vite's pattern-matcher entirely - a known, common workaround for this exact ambiguity.
- **A real MathJax internal-state bug found and fixed**: `document.convert()`/`convertPromise()` (the `<met-math>` single-expression path) deliberately bypasses MathJax's normal `updateDocument()` pipeline stage (by design - it's what keeps a standalone conversion from registering into the page's persistent math list). But `updateDocument()`'s `addStyleSheet()` is also the ONLY thing that ever attaches the CHTML output's `<style>` node to the real DOM - and `adaptor.cssText()` reads `node.sheet.cssRules` directly (confirmed in `@mathjax/src`'s own `HTMLAdaptor.cssText()`), which throws on a still-detached node's null `.sheet`. Whichever of `renderTexToHtml`/`renderMathInScope` happened to run FIRST on a given page decided whether this crashed - reproduced with a real browser (a standalone `<met-math>` as the first math content on a page threw "Cannot read properties of null (reading 'cssRules')"). Fixed by calling `document.updateDocument()` once during engine setup, before any real content exists (a safe no-op beyond attaching the then-empty stylesheet, confirmed by reading `HTMLDocument.updateDocument()`'s source), which primes the attachment regardless of which primitive runs first afterward.
- **The lightbox needs less wiring under MathJax, not more**: KaTeX's CSS needed explicit plumbing into the portaled lightbox (`LightboxPortal`'s `css` prop, string-concatenated) since KaTeX has zero DOM-management side effects of its own. MathJax, by contrast, already manages a real `<style>` tag in the true `document.head` as an intrinsic part of typesetting (`HTMLDocument.addStyleSheet()`) - and the lightbox portals to `document.body`, in that same real document, outside any shadow root - so it's reached by that global stylesheet for free. Confirmed via Playwright: lightbox captions with math render correctly under MathJax with zero equivalent `LightboxPortal` change.
- **`--met-math-size` only applies in KaTeX mode now** - its whole mechanism is a CSS override of KaTeX's own hardcoded `.katex { font-size }` rule (`figure-base.css`), which doesn't exist for MathJax's differently-classed output at all. Documented explicitly in `REFERENCE.md` rather than left as a silent no-op under the new default.
- **Error handling is intentionally asymmetric between engines** - KaTeX's path keeps `throwOnError: true` + `<met-math>`'s own custom "LaTeX error: ..." red-bordered span, unchanged. MathJax's default (non-overridden) `formatError` is left as-is: it produces its own inline, non-throwing error node (confirmed via Playwright: a "Missing close brace" case renders a highlighted inline message, doesn't crash the surrounding render) - this is both the graceful-degradation behavior `RichCaption.tsx`'s scanning needs (one bad expression inside a caption shouldn't abandon the rest of it) and a reasonable, honestly-documented visual difference for `<met-math>`'s error case specifically, rather than fighting the engine to reproduce KaTeX's exact custom UI.

**Verified, not assumed:**
- Full pipeline: 115 tests (113 pre-existing + `mathRenderer.test.ts`'s 2 new dispatch tests), typecheck (both `tsconfig.json` and the new `tsconfig.node.json`, added specifically because `vite.config.ts` gained real Node-side logic worth type-checking - see §7), lint, production build, and `check:bundle-size` (extended with content-marker-based detection - `"mjx-"`, MathJax's universal CSS prefix - so both engines are checked for accidental static/eager bundling, not just KaTeX) all pass.
- Real-browser Playwright verification against the actual built `dist/` output (not the dev server, not `file://`) confirmed: a standalone display `<met-math>`, inline `<met-math>` inside a text paragraph, a `<met-figure>` caption containing `$...$` math, and that SAME math re-rendered correctly inside the portaled lightbox - all produce genuine `mjx-container`/`mjx-math` output using the `MJX-NCM-*` (New Computer Modern) font family, not a fallback. `matchFontHeight` confirmed actually scaling math relative to surrounding text (a caption context showed `font-size: 135.7%` computed automatically, no manual override). Invalid LaTeX (`\frac{1}{`) confirmed non-crashing, rendering MathJax's own "Missing close brace" indicator. Zoom-in inside the lightbox confirmed still functional (image `transform` measurably changes on a real click), and every font woff2 file requested during the run resolved 200 from the self-hosted path - none from jsdelivr, and the only 404 across the whole run was an unrelated browser-default `/favicon.ico` request.
- Jsdom-based unit tests deliberately do NOT exercise either engine's real rendering output directly (`Math.test.tsx`/`Math.element.test.ts`/the Figure math regression test all mock the renderer) - real MathJax rendering needs a DOM/CSSOM/font-loading environment jsdom doesn't meaningfully provide, consistent with this project's existing jsdom-for-logic/Playwright-for-real-DOM split. `mathRenderer.test.ts` covers the KaTeX-vs-MathJax dispatch logic itself in isolation.

### Phase 7 — Native `<dialog>` lightbox migration
Unchanged from earlier reasoning: prototype in a branch first, confirm pan/zoom/click-to-zoom/download all survive, before committing. If it works, `LightboxPortal.tsx` and `useScrollLock.ts` can likely be deleted entirely, and `::part()` might finally reach lightbox internals.

### Phase 8 — Testing, CI, and accessibility maturity
1. Promote ad hoc Playwright scripts (used extensively this session) into a committed `tests/browser/` suite, added as a CI step alongside the existing lint/test/build/bundle-size gates.
2. WCAG 2.2 SC 2.5.7: keyboard (arrow-key) panning alternative for zoomed images.
3. Automated accessibility checks (axe + Playwright) for the lightbox's focus/dialog semantics.
4. A real DokuWiki integration test: source markup → PHP parser → rendered HTML → custom element upgrade, for representative pages (quotes, Unicode, HTML-in-captions, malformed markup).
5. Typed Custom Element declarations (`HTMLElementTagNameMap`) and a small set of meaningful custom events (`met-figure-open`, `met-figure-close`, etc.).

### Phase 8 — Longer-term polish (P2)
- First-party Custom Element adapter, replacing the current `@r2wc/core` bypass (`r2wcWithStyles.ts`) - not urgent, but removes a dependency on internals the published package doesn't officially expose.
- Responsive image API (`srcset`/`sizes`/`fetchpriority`).
- Optional structured `source`/`credit`/`license` metadata fields for figures.
- Dependency update automation (Renovate/Dependabot) and formal semver + backward-compatibility rules for the public API.

### Tooling audit — done this session (between Phase 5 and 6)
Checked every tool's actual current-stable version via direct research (not assumed), then applied only what's genuinely low-risk:
- **Biome**: `biome.json`'s schema URL was stale (`2.5.7`) despite the installed CLI already resolving to the current `2.5.12` via its existing `^2.3.0` range - the mismatch warning seen throughout this whole project's earlier sessions was purely a stale hardcoded string, not an actual outdated install. Fixed the schema URL, tightened the version floor to `^2.5.12`. The newer CLI's own updated lint rules caught something real in the process: `noNonNullAssertion` correctly flagged 4 `!` assertions added moments earlier (see below) as less safe than `?.` optional chaining - applied Biome's own suggested fix for the 3 where it was semantically valid, kept `!` with a scoped, justified `biome-ignore` for the 1 case where it wasn't (a function argument, not a property-access chain, so `?.` doesn't apply the same way).
- **pnpm**: bumped the pinned version (`packageManager` field + `deploy.yml`'s CI pin) from `10.11.0` to `10.34.5` - the latest patch within the SAME major version, which is still actively supported through April 2027. Deliberately did NOT jump to pnpm 11 (released ~5 months ago) or pnpm 12 (an entire TypeScript→Rust rewrite, released ~11 days before this check) - both are real, but adopting a major rewrite of the package manager itself within days of its release is exactly the kind of bleeding-edge move this project's own stated policy already warns against ("don't chase latest as a design principle... supported, secure, compatible, tested, reproducible - not maximum version numbers").
- **Vitest**: deliberately left alone. Vitest 5.0.0 shipped 3 days before this check, with explicitly documented breaking changes and tightened defaults - the current `^3.2.0` range (resolving to 3.2.7, itself current within the 3.x line) stays untouched. Confirmed the existing caret range can't accidentally pull in 5.x on its own (semver-correct).
- **Vite/React/TypeScript**: already effectively current via their existing caret ranges (resolving to Vite 8.2.x, React 19.2.8, TypeScript 5.9.3 on a fresh install) - no package.json changes needed.
- **tsconfig.json**: added `noUncheckedIndexedAccess` - tested first rather than enabled blindly (per Round 1's own stated caution about these flags): produced exactly 4 errors, all genuine, all in one test file, none noise. Fixed properly (see above) rather than suppressed.
- **vite.config.ts**: added an explicit `build.target: "es2022"`, matching tsconfig's own target - avoids Vite/Rolldown down-leveling ES2022 syntax to a more conservative default baseline that offers no real benefit here, since every browser old enough to need that down-leveling already lacks Shadow DOM's `adoptedStyleSheets`/Container Queries, which this project depends on outright with no polyfill regardless.
- Full pipeline re-verified after every change: typecheck, lint, all 111 tests, production build, bundle-size budget.

### Math rendering investigation and build-time config system — done this session (post-Phase 5)

**Issue**: User reported that math on the live site sometimes looked disproportionate or glitchy - subscripts/superscripts occasionally overlapping the base character, especially at 1rem size.

**Investigation findings**:
- Real, genuine bug discovered: KaTeX's generated HTML was being inserted into the DOM BEFORE its stylesheet was attached to the shadow root (in `RichCaption.tsx`'s post-process function). KaTeX markup has no usable unstyled appearance - without its CSS, sub/superscript positioning collapses and characters visually overlap. **This is exactly the symptom described.**
- Fix: reordered the pipeline - stylesheet now attaches first, closing the render window where unstyled KaTeX markup could paint.
- Verification: the exact real caption text from live figures (nested `\mathrm{}`, `\,` spacing, combined subscripts like `Z_H^{2.5}`) was rendered in real Chromium via Playwright at 1.21em, 1.1em, 1em, and 1rem (the exact "reported as bad" size), with pixel-level bounding-box measurements on every subscript/superscript element. No overlap found in any configuration after the fix.

**Comparison document delivered**: a professional Word doc (`math-rendering-comparison.docx`, included in checkpoint) with 8 real, rendered screenshots comparing KaTeX at 4 sizes against MathJax v4 with 3 font choices (New Computer Modern, STIX2, Fira Math), all with Inter loaded for surrounding text. No mocks, no illustrations - literal rendered output of each configuration. Includes detailed assessment of each variant, summary table, and recommendation: migrate to MathJax v4 + mathjax-fira for best Inter pairing (or mathjax-stix2 for more traditional academic styling).

**Build-time design-token config system added**: user explicitly requested a YAML config file to manage settings like math font/size without editing source code. Delivered:
- `build.config.yaml` - the single source of truth for colors, radius, duration, easing, and math sizing
- `scripts/generate-design-tokens.mjs` - build-time generator that parses the YAML and writes `src/shared/generated-tokens.css`
- `package.json` gains `predev`/`prebuild` hooks and a `generate-tokens` command - the CSS is auto-regenerated (and checked in) on every build
- Updated `src/shared/figure-base.css` to `@import` the generated file rather than hardcoding values
- Validation in the generator: missing required keys fail the build loudly with clear error message (intentional; a typo in the config should stop the build, not silently produce wrong CSS)
- Verified: full pipeline (typecheck, 111 tests, lint, build, bundle-size budget) passes with this integrated; the generated CSS is correct; broken configs fail as designed

This prepared the groundwork for Phase 6's actual MathJax v4 migration, done in a later session - see that phase's own entry above for what was implemented.

### Tooling additions for Phase 6

- **`@mathjax/src@^4.1.3`** (the direct/modular API - MathJax v4's successor to `mathjax-full`) plus one npm package per font (`@mathjax/mathjax-newcm-font`, `@mathjax/mathjax-stix2-font`, `@mathjax/mathjax-fira-font`) - all confirmed current via a real `pnpm install` and direct inspection of the installed packages' own source/exports, not from documentation alone (MathJax's docs site, `docs.mathjax.org`, was unreachable from this environment - see Phase 6's own entry for what had to be verified this way instead).
- **`@types/node@^22.0.0`** (devDependency) - `vite.config.ts` gained real Node-side logic (the font-copying/dev-serving plugin) using `node:fs`/`node:path`/`node:url`, its first-ever use of Node built-ins; matches this project's CI Node version (22, see `.github/workflows/deploy.yml`) rather than jumping to whatever's newest.
- **`tsconfig.node.json`** (new) - type-checks `vite.config.ts` separately from `tsconfig.json` (browser-shipped `src/`, DOM libs, no Node) since it needs Node types and no DOM assumptions; wired into `package.json`'s `build` script alongside the existing `tsconfig.json` check. Deliberately does NOT include `vitest.config.ts` - vitest pulls its own nested `vite` (7.x) independent of this project's own pinned `vite` (8.x), and their two `Plugin` types are structurally incompatible, a pre-existing version-skew issue unrelated to anything Phase 6 touched.
- **`resolveJsonModule: true`** added to `tsconfig.json` - `mathConfig.ts` imports `generated-config.json` directly (typed) rather than duplicating its shape by hand.

---

## 6. Future / Deferred Features (not current priorities, but on the radar)
- Carousel: **removed**, not deferred - see §3. Would be designed fresh if ever revisited.
- Native `<dialog>` migration (Phase 7) - deliberately scheduled last, substantial enough to deserve unhurried, dedicated attention.

---

## 7. Resolved Open Questions
- **Trust model for wiki editors**: confirmed - fully trusted individuals only. Informs `syntax.php`'s security design.
- **`<dialog>` migration appetite**: confirmed - keep it in the pipeline, scheduled last.
- **Naming**: confirmed - adopt the `met-` namespace (Phase 1), with a legacy-compatibility layer for already-published content that the original proposal didn't address.
- **Visual design direction**: confirmed - keep the current glassmorphism/"Liquid Glass" look; not revisited.
- **Carousel**: confirmed - removed from the codebase, not merely deferred.
- **Format for this document**: confirmed - a living Markdown file in the repo root, updated as work gets done.
- **Math rendering engine**: confirmed - MathJax v4 + New Computer Modern + matchFontHeight is now the live default (Phase 6), with KaTeX kept as a fully-supported, one-line (`build.config.yaml`'s `math.font: null`) fallback rather than removed outright.
