# Compatibility matrix

What this plugin actually depends on, on both sides (PHP/DokuWiki and the
browser) — implementation.md Phase 15. Where a version number below is
"tested against," that means CI or a manual verification session actually
exercised it, not that it's the only version that happens to work; where
it's "requires," that's a hard dependency on a specific API/feature. When
this file and the actual code ever disagree, trust the code — update this
file to match, per its own "Keeping this file current" note at the end.

## DokuWiki / PHP

| | |
| --- | --- |
| **DokuWiki, tested against** | "Mort" (`release-2026-07-14c`), the release production runs — CI's PHP suite (`.github/workflows/ci.yml`, `verify` job) runs the full `test-syntax.php` regression suite and the docs-fixtures check (`tests/fixtures/docs/expected/mort.json`) against a real, commit-pinned checkout of it, not mocks of DokuWiki's parser internals. "Jack Jackrum" (`release-2023-04-04a`) is no longer tested in CI: it was dropped when production moved to Mort on PHP 8.4, and its committed docs fixtures (`jack.json`) were removed at the same time, so nothing claims Jack output CI no longer verifies. Both suites last passed against it on PHP 7.4.33. |
| **PHP, tested against** | 8.4 (8.4.28 — CI's PHP suite runs in the official `php:8.4.28-cli` image, matching production and `docker/compose.yaml`'s `php:8.4.28-apache`; the job fails if the two disagree). |
| **PHP, intended minimum** | 7.4 — the actual syntax-level floor, not the looser "PHP 7.x" this file previously claimed. `inc/component.php` uses typed properties (`private static ?array $manifest = null;`, `private static bool $loadAttempted = false;`), a PHP 7.4 language feature; anything before 7.4 fails to *parse* this file at all, independent of any polyfill. Its own `str_starts_with()`/`str_ends_with()`/`str_contains()` polyfills (both only added to core in PHP 8.0, and not provided by DokuWiki releases that still run on 7.4) are what actually extend real *runtime* support down to 7.4 — without them, the floor would be 8.0 despite the typed properties parsing fine on 7.4–7.x (v2.2.0 shipped without the `str_ends_with()` one and failed on 7.4 with `Call to undefined function str_ends_with()`). CI exercises only 8.4.28; 7.4 last passed with "Jack Jackrum" before that job moved to Mort, and the polyfills are kept so the floor stays honest. DokuWiki's own PHP requirement governs a real deployment, this plugin's own 7.4 floor notwithstanding: "Jack Jackrum" requires PHP 7.2 or newer, "Mort" PHP 8.2 or newer. |
| **PHP, responsive images** | 8.1 — `inc/image/` (AVIF/WebP derivatives, see [IMAGE_OPTIMIZATION.md](./IMAGE_OPTIMIZATION.md)) uses 8.1 syntax and loads only on PHP ≥ 8.1; on older PHP the plugin keeps writing plain `<img>` fallbacks. Production (8.2) and CI (8.4) both have it. |

The plugin's PHP side (`dokuwiki-plugin/metcomponents/`) uses only
ordinary, long-standing DokuWiki extension mechanisms — `ActionPlugin`/
`EventHandler` (`action.php`), `SyntaxPlugin`'s `getType()`/`getPType()`/
`getSort()`/`connectTo()`/`handle()`/`render()` contract (`syntax/leaf.php`,
`syntax/inline.php`, `syntax/container.php`), the `AJAX_CALL_UNKNOWN`
hook (the runtime-config endpoint — see `ARCHITECTURE.md` §12), the
`MEDIA_SENDFILE` hook (a CORS header on public media, for the lightbox's
download button) — and the
`Doku_Handler` per-parse status bag (`setStatus()`/`getStatus()`) for
nested-container tracking (`ARCHITECTURE.md` §10). None of these are new
or unusual for a DokuWiki plugin.

One real, confirmed incompatibility with an older release: 2023-04-04a
"Jack Jackrum"'s `PluginController::getListByType()` only scans a
plugin's `syntax/` subdirectory for extra components (`container.php`,
`inline.php`) when the plugin has NO root `syntax.php` — it `continue`s
past the subdirectory scan the instant it finds one. A plugin with both a
root `syntax.php` AND `syntax/*.php` components (this plugin's shape
until this was caught) silently loses the subdirectory ones on that
release: no error, no warning, `<met figure-grid>...</met>` and inline
`<met math ...>` markup just render as plain/preformatted text. Verified
directly against a real `release-2023-04-04a` checkout, not assumed from
reading the changelog. Fixed by never using a root `syntax.php` at all —
every syntax class, including the block-leaf one, now lives under
`syntax/` as its own component (`syntax/leaf.php`) — which works
identically on both the old and new `PluginController` behavior, so
nothing about this needs a version check or a compatibility shim. A
newer `PluginController` (present by "Mort") falls through to the
subdirectory scan regardless of a root `syntax.php`'s presence, so this
fix is purely additive/harmless there too.

Beyond those two tested releases, another DokuWiki version is more likely
to trip over an unrelated PHP-version or `ModeRegistry`-internals
difference than any of this plugin's own mechanisms — run
`test-syntax.php` against the intended checkout first (see that file's
own header comment for the exact steps) rather than assuming.

## Browser (the actual rendered components)

There is no legacy-browser fallback path anywhere in this codebase —
every component is built once, for one baseline, targeting real,
current browser support for the features below (ES2022 output,
`vite.config.ts`'s own `build.target`). Check each on
[caniuse.com](https://caniuse.com) against your own actual audience
before deploying if you need a precise version cutoff; the list here is
what to check, not a claimed set of version numbers (those drift, this
file doesn't get re-verified against caniuse on every edit).

| Feature | Used for |
| --- | --- |
| Custom Elements v1 (`customElements.define`, `attributeChangedCallback`) | Every `<met-*>`/`<wiki-*>` tag itself — `custom-elements/defineMetElement.ts`. |
| Shadow DOM (`attachShadow`), `adoptedStyleSheets` | Style isolation per instance; the runtime-theme override mechanism specifically depends on `adoptedStyleSheets` being a live, shared, mutable list (`ARCHITECTURE.md` §12). |
| Native `<dialog>`, `.showModal()`, `::backdrop` | The lightbox (`shared/Lightbox.tsx`) — see `ARCHITECTURE.md` §5 for why a real `<dialog>` was chosen over a hand-rolled modal. |
| CSS Container Queries (`container-type`, `@container`) | Figure's side/float layout switch only (`Figure.css`) — deliberately *not* used by FigureGrid's own column/row/justified layouts, which use a plain formula-based approach instead (see `FigureGrid.css`'s own comments on why `container-type` would break their `width: fit-content` shrink-wrap). |
| `ResizeObserver` | `layout="justified"`'s container-width measurement (`shared/useJustifiedLayout.ts`); Figure's own `fit="original"` SVG-fallback-size handling. |
| `:has()` | A handful of ancestor-aware layout fixes (e.g. widening a figure/grid wrapper when a narrow caption needs more room than the image itself does). |
| `color-mix()` | Border-color/opacity composition (`--met-figure-border-opacity` applied to an author-given border color). |
| `aspect-ratio` | Figure's own `ratio` prop; row/justified-layout error-tile placeholders. |
| CSS Grid `subgrid` (`grid-template-rows: subgrid`) | **Required**, not a progressive-enhancement nicety — `<met-card>`'s cross-card section alignment (`Card.css`'s `:host` rule) depends on it entirely; there is deliberately no JS measurement fallback for a browser lacking it (see `ARCHITECTURE.md` §14). A browser without `subgrid` still renders every card's own content correctly, just without cross-card row alignment. |
| `Element.prototype.moveBefore` | Optional, feature-detected — `<met-card-grid>`'s sort engine and `defineMetElement.ts`'s `connectedMoveCallback` use it where available for a genuinely state-preserving physical reorder; a deferred-`disconnectedCallback` fallback (see `ARCHITECTURE.md` §14) keeps sorting equally correct, just via a different mechanism, where it's absent. |

Math rendering (`shared/mathjax/`) has its own, separate constraint:
MathJax v4 (the default) and KaTeX (the build-time alternative) each
have their own browser support statements — see `ARCHITECTURE.md` §4
rather than duplicating them here, since that's build-time-selected, not
something every deployment of this plugin necessarily uses at all (a
page with no `<met-math>` never loads either engine).

## What "supported" means here

This project has no LTS/support-window policy of its own — it tracks
current DokuWiki and current evergreen browsers, the same posture
`docs/ARCHITECTURE.md` §9's "Dependency policy" already states for its
own JS dependencies ("verify a package's actual current-stable status
via real lookup before bumping it"). If your DokuWiki install or browser
support requirement is materially older than what's described above,
the honest answer is "untested, verify yourself" rather than a
version-number guess this file would only get stale.

---

## Keeping this file current

Update this file when the actual minimum/tested versions change — a CI
matrix update, a new browser-only CSS/JS feature adopted, a DokuWiki API
this plugin starts (or stops) depending on. Routine feature work that
doesn't change what's *required* to run this plugin doesn't need an
entry here.
