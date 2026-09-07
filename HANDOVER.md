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

**Everything through Phase 5 of the roadmap is done, verified, and shipped.** A tooling/dependency audit has also just been completed. Phase 6 (native `<dialog>` migration) has **not** been started - see §4 below.

### The three public components
- `<met-figure>` - a single image with caption, optional lightbox (zoom/pan), many styling props.
- `<met-figure-grid>` - a grid/row of images sharing a gallery lightbox (prev/next navigation, counter).
- `<met-math>` - standalone LaTeX rendering via KaTeX.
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
- **`shared/useKatexPreload.ts`** - shared KaTeX-CSS-preloading pattern.
- Directory structure is kebab-case matching the public tags: `src/components/figure/`, `src/components/figure-grid/`, `src/components/math/` (PascalCase filenames kept inside: `Figure.tsx`, `FigureGrid.tsx`, `Math.tsx`).

**If you're about to change something in Figure or FigureGrid and find yourself editing the same logic in both files, stop - that logic almost certainly belongs in `shared/` instead, and probably already partially does.**

### Props - two ways to write the same thing
Every prop that used to require the flat `modifiers="natural fit outline"` string now ALSO has discoverable, dedicated props (`fit`, `variant`, `position`, `captionPosition`, `captionOverlay`) - purely additive, `modifiers="..."` still works exactly as before. Same pattern for `lightboxCaption="false"` (still works) vs. the newer real-boolean `hideLightboxCaption` (Figure) / `GridImage.hideLightboxCaption` (per-image, FigureGrid). Full prop reference: `REFERENCE.md`.

**Boolean attributes** (`zoomPan`, etc.) support real HTML boolean-attribute semantics - `<met figure zoom-pan>` works, not just `zoom-pan="true"` - but **only through the DokuWiki `<met>`/`<wc>` authoring layer** (handled server-side in `syntax.php`'s `parseAttrs()`). This does NOT work for raw hand-written `<met-figure zoom-pan>` HTML bypassing that layer - a real, confirmed, permanent constraint in `@r2wc/core`'s internals (its constructor never even calls the attribute parser for a bare/valueless attribute), not something worth forking the library over. This doesn't matter in practice since 100% of real content goes through the DokuWiki layer.

### Design tokens & styling
Two-tier CSS custom properties in `shared/figure-base.css`: global (`--met-color-*`, `--met-radius-*`, `--met-duration-*`, `--met-easing-standard`, `--met-math-size`) and component tokens (`--met-figure-*`) that default to referencing the globals but stay independently overridable. `::part()` is exposed on `media`/`image`/`caption` (Figure) and `items`/`caption` (FigureGrid) - verified working from real light-DOM CSS. **Lightbox-internal parts (close button, zoom controls, lightbox image/caption) cannot be exposed via `::part()`** - the lightbox portals outside the custom element's Shadow DOM entirely (see next section), and `::part()` fundamentally can't reach content outside the shadow tree it's selecting from, regardless of any `part` attribute. This may become possible if Phase 6 removes the need for the portal.

`--met-math-size` (default `1.21em`, matching KaTeX's own built-in default) controls math size globally across every context math can appear in (standalone `<met-math>`, inside a caption, inside the lightbox) - overridable from any embedding page's own CSS without needing `::part()`, since custom properties already pierce Shadow DOM. The underlying rule's `!important` is deliberate and verified-necessary: KaTeX's own stylesheet lands at a different position in the effective cascade depending on which component renders it, so a plain override would inconsistently win or lose depending on context.

### The lightbox portal (context for Phase 6)
The lightbox renders via `shared/LightboxPortal.tsx`, which portals its content to `document.body`, entirely outside the custom element's own Shadow DOM. This exists because a `position: fixed` lightbox INSIDE a Shadow DOM gets broken by any ancestor with `transform`/`filter`/`contain` set (a real, confirmed browser behavior) - portaling to `document.body` sidesteps that. It's also why `useScrollLock.ts` exists (manual scroll-locking, since there's no native modal to do it for us) and why `::part()` can't reach lightbox internals (see above). **Phase 6's native `<dialog>` migration might eliminate the need for all of this** - see §4.

---

## 3. Backward-compatibility philosophy (apply this to any future change)

This project has real, already-published content depending on it (the actual wiki pages, e.g. a CORSIPP figure with a real multi-paragraph caption, fixed earlier in this project's life). The established pattern for evolving anything wiki-authors can type:

1. **Tag/syntax renames**: old form keeps working permanently (see naming section above) - not a deprecation window.
2. **Prop/attribute changes**: add a new, better-named prop; keep the old one fully functional; make them additive/compatible, not conflicting.
3. Only remove/break something if there's a very strong reason, and say so explicitly rather than doing it quietly.

This is why, e.g., `modifiers="card"` and `variant="card"` both exist and do the same thing, and why both `wiki-figure` and `met-figure` are registered.

---

## 4. Immediate next step: Phase 6 — native `<dialog>` migration

This is the next item on the roadmap (`PROJECT_PLAN.md` §5, Phase 6) and the largest remaining piece of architectural work. Not started yet.

**What it is**: replace the hand-rolled lightbox (portal to `document.body`, manual scroll-lock, manual focus management, manual Escape/arrow-key handling - all in `shared/Lightbox.tsx` and its supporting hooks) with the browser's native `<dialog>` element and `.showModal()`. Native dialogs get focus trapping, top-layer rendering (no more `position:fixed`-breaks-inside-Shadow-DOM problem), a `::backdrop` pseudo-element, and `Escape`-to-close for free.

**Why it's last**: if it works, it's a genuine simplification - `LightboxPortal.tsx` and `useScrollLock.ts` could likely both be deleted entirely, and `::part()` might finally be able to reach lightbox internals since there'd be no portal taking them outside the shadow tree. But it's also the highest-risk remaining change, since it touches the most load-bearing, most-recently-unified piece of the whole codebase (the shared `Lightbox.tsx` from Phase 2).

**How to approach it** (per the project's own established caution, repeated across multiple planning rounds): prototype in isolation first - confirm a `<dialog>` rendered *inside* a Shadow DOM actually behaves correctly (focus trap, `::backdrop`, `showModal()`/`close()`) before touching the real `Lightbox.tsx`. Specifically verify, empirically, in a real browser:
- Does `<dialog>` work correctly when it's a descendant of a Shadow DOM at all, or does it need to be a direct child of `document`/`document.body` too (in which case the portal might still be needed, just simplified)?
- Does zoom/pan (mouse wheel + drag, from `shared/useLightboxZoom.ts`) still work inside a `<dialog>`?
- Does the existing entrance/exit animation approach (CSS `animation`, `isClosing` state from `useLightboxState.ts`) still work, given `<dialog>` has its own open/close lifecycle that doesn't natively support a "closing" animated state - the current `useLightboxState` hook's whole reason for existing is to keep the DOM node around long enough to animate closed, which `dialog.close()` doesn't do by itself.
- Does FigureGrid's prev/next/counter navigation (changing which image is "current" while the SAME dialog instance stays open) still work correctly?

**Do not start rewriting `Lightbox.tsx` outright.** Prototype the `<dialog>` behavior standalone first, verify it holds up, THEN migrate - and if it turns out `<dialog>` doesn't cleanly solve the Shadow DOM + portal problem, it's fine to conclude this phase isn't worth doing and say so, rather than forcing it.

---

## 5. Everything after Phase 6

From `PROJECT_PLAN.md` §5 - not started, lower priority than Phase 6:

- **Phase 7 - Testing/CI/accessibility maturity**: promote the many ad hoc Playwright verification scripts used throughout this project's history into a committed `tests/browser/` suite in CI; WCAG 2.2 SC 2.5.7 keyboard-pan alternative for zoomed images; automated a11y checks (axe); real DokuWiki integration tests (source → PHP → HTML → upgraded element); typed Custom Element declarations + a few meaningful custom events (`met-figure-open`, etc.).
- **Phase 8 - longer-term polish (P2)**: first-party Custom Element adapter (replacing the `@r2wc/core` internals bypass in `r2wcWithStyles.ts`); responsive image API (`srcset`/`sizes`/`fetchpriority`); optional `source`/`credit`/`license` metadata fields; dependency-update automation (Renovate/Dependabot); formal semver/backward-compat rules for the public API.

None of these are urgent; do them in roughly this order unless told otherwise.

---

## 6. Tooling & dependency state (just audited)

Checked directly against current registry data, not assumed. Current, safe, and left alone: Vite (8.2.x via Rolldown, already the default bundler), React (19.2.x), TypeScript (5.9.x) - all resolve to current-enough versions via their existing `^` ranges, no changes needed. Just bumped: Biome (`biome.json` schema was stale at 2.5.7 despite the CLI already being 2.5.12 - fixed; the newer CLI's stricter `noNonNullAssertion` rule was applied properly, not suppressed), pnpm (10.11.0 → 10.34.5, staying on the supported 10.x line). `tsconfig.json` gained `noUncheckedIndexedAccess` (tested first - only 4 genuine, fixed issues, no noise). `vite.config.ts` gained an explicit `build.target: "es2022"` matching tsconfig.

**pnpm build-script approval lives in `pnpm-workspace.yaml` now, not `package.json`** - confirmed directly against pnpm's own migration docs that pnpm v11 removed the `pnpm` field from `package.json` entirely (`onlyBuiltDependencies` and friends → a single `allowBuilds` map, read from `pnpm-workspace.yaml`/global config only). `allowBuilds` in `pnpm-workspace.yaml` has also been how `pnpm approve-builds` writes its answers since v10.1.0, so this location works correctly regardless of whether the pinned 10.34.5 or some newer local/global pnpm actually runs `install` (if you're seeing the "ignored build scripts" warning despite this file existing, that's a separate issue - your shell isn't respecting the `packageManager` pin, fixed by running `corepack enable`, not by editing this file further).

**Deliberately NOT upgraded, with reasons** (don't revisit without new information):
- **Vitest** stays on 3.x. Version 5.0.0 shipped 3 days before this check, with explicitly documented breaking changes - too new to trust yet.
- **pnpm** stays on the 10.x line, not 11.x (released ~5 months prior) or 12.x (a from-scratch TypeScript→Rust rewrite, ~11 days old at the time of this check) - both are real releases, but adopting a package-manager rewrite within days of release is exactly the kind of move this project's own stated dependency philosophy warns against.

General policy going forward, stated explicitly because it's easy to forget: **verify a package's actual current-stable status via real lookup before bumping it, prefer the newest version within an already-adopted major/line over jumping majors, and don't adopt something released in the last few days just because it's newer.**

---

## 7. How to actually work on this repo

```bash
pnpm install          # or npm install - both lockfiles are kept in sync
pnpm dev              # Vite dev server against index.html (a DokuWiki-page stand-in - see its own header comment)
pnpm build            # tsc --noEmit + vite build -> dokuwiki-plugin/metcomponents/dist/
pnpm test             # vitest run - full unit suite
pnpm lint             # biome check .
pnpm lint:fix         # biome check --write .
pnpm run check:bundle-size   # asserts KaTeX stays isolated + per-chunk budgets - run after any build
```

**Before any code change**: read the relevant section of `PROJECT_PLAN.md` §3 (Current Status) if touching something with non-obvious history (the lightbox, the caption pipeline, the width-tracking fix, anything with a long comment explaining "why" - those comments exist because the reasoning wasn't obvious the first time either).

**Verification standard for this project** (established and repeated many times): don't declare something fixed because it typechecks or because the code reads correctly - actually run it. For CSS/JS: a real Playwright browser session, checking real computed styles/DOM/behavior. For PHP (`syntax.php`): a standalone harness stubbing just enough of DokuWiki's `SyntaxPlugin`/`Doku_Handler`/`Doku_Renderer` types to instantiate and run the REAL class directly (examples of this exact pattern exist throughout this project's history if you need to reconstruct it) - `test-syntax.php` in `dokuwiki-plugin/metcomponents/` is the maintained, permanent version of this for regression coverage.

**Before considering any task done**: typecheck clean, lint clean, full test suite passes, and for anything touching rendering/CSS/PHP, real-browser or real-PHP-class verification specifically of the thing that changed - then package a checkpoint zip and deliver it. Don't batch multiple completed tasks before delivering.

---

## Keeping this file current

**This file must be updated at the end of every work session, before the final checkpoint of that session is delivered** - treat it as part of "done," not an optional extra. Specifically update:
- §2 (Current state) - what's newly done, moved from §4/§5 into "done."
- §4 (Immediate next step) - replace with whatever the new next step actually is.
- §6 (Tooling) - only if a dependency/tooling change was made.
- Anything in §1-3 that's no longer accurate (a philosophy/pattern that changed, a constraint that got resolved).

If you're an LLM finishing a session: do this update yourself, as one of the last things you do, before the final checkpoint zip - don't leave it for "next time." A stale HANDOVER.md is worse than a slightly-too-long one; when in doubt, include the detail.
