# Card, card grid, card section and math overhaul: audit

Branch `feat/card-layout-math-overhaul` (from `next`). Nothing was written to the
`current` or `main` branches of the PROM or RealPEP repositories; their
production pages were only read (`git show current:<path>`) and copied verbatim
into `tests/fixtures/production/`.

## What changed

| Area | Change | Opt-in? |
| --- | --- | --- |
| `met-card` | `appearance`, `density`, `text-align`, `clickable`, `layout`, `media-position`, `media-width`, `preset`, `badge`, `span`, `schema` | All optional; unset renders exactly as before |
| `met-card-grid` | `layout` (`auto`/`list`/`editorial`), `max-card-width`, `schema`; runs on the shared light-element adapter; trailing row gap removed | Optional; default layout unchanged |
| `met-card-section` | variants `tags`, `quote` (real `<blockquote>`), `stats`, `actions` | Optional |
| `met-math` | MathML alternative for assistive technology, copy-as-LaTeX on standalone math, `tag`, `align`, `numbered`, site macros (`math.macros`), page-wide equation numbering with `\label`/`\eqref` (`math.numbering`, default `ams`), on-demand packages (mhchem, gensymb, cancel, color, boldsymbol; physics opt-in), TeX mistakes fire `met-math-error`, unselected font chunks pruned, build-time MathML pre-render | Mostly additive; the MathML alternative and the error event are on by default |
| Delimiter math | `$...$`, `$$...$$`, `\(...\)`, `\[...\]` and display environments inside every component's text become `<met-math>`: on the server (DokuWiki syntax mode, setting `math_delimiters`) and, lazily, in the browser | Default on inside components (as decided) |
| SEO | Card grids described as a schema.org `ItemList` in the page JSON-LD (on by default; `schema="none"` / `seo_cards` opt out) | Default-on, as decided |
| Performance | Pages upgrading more than 24 elements render near-viewport ones first and the rest in chunks (yielding with `scheduler.yield()`); pre-upgrade card holds its hidden header's space; every math package, the numbering registry and the delimiter scanner load only on pages that use them | Automatic |

### How cards stay aligned

Cards in the default (vertical, media on top) mode still share the grid's row
tracks through subgrid, exactly as before. A card that is not that plain stack
(`layout` other than vertical, or `media-position` other than top) lays out its
own named areas instead: it still spans the grid's rows and stretches to the
row height, but contributes nothing to the grid's shared track count
(`data-stretch`, read by the grid's aggregate). `layout="auto"` is a container
query on the card itself (breakpoint 32rem), not the viewport. Column spans
(`span`, the editorial first card) are clamped by the grid to the columns
it really has at its current width, so they never add an implicit column.

### Structured data

Per card only what the author wrote is emitted: name (`title`), description
(`subtitle`), `url` (`href`, only when safe) and `image`. No entity type, date or
place is inferred from card text. Each grid lists only its own cards (a grid
nested in a card section has its own list; a card inside a card is not an
item), in the order the page shows them when the server sorts the grid. A page
whose content is a top-level grid (at most one heading, no project and no
author-chosen page type) becomes a `CollectionPage` with the list as its
`mainEntity`; any other list is its own node of the page's `@graph` (an
`ItemList` is not a `CreativeWork`, so never a `hasPart`). Card links resolve
like wiki links: `//host` becomes `https:`, `?id=` and `doku.php?id=` links go
through the page resolver.

## Compatibility

Production DokuWiki usage was extracted into regression fixtures
(`tests/fixtures/production/`: PROM excursions and invited scientists, RealPEP
projects and excursions, PROM math excerpts). A Playwright geometry oracle
(`tests/browser/production-fixtures.spec.ts`, 12 snapshots: four fixtures at
1280/768/360 px) records card, section, media and header boxes. After every
commit on this branch the snapshots are unchanged, apart from the one deliberate
delta shipped in the first commit: the blank row gap under the last row of cards
is gone.

| Production usage | Status |
| --- | --- |
| `variant` flush/inset, `min-card-width`, `columns`, `fill-width="false"`, `column-gap`/`row-gap`, `gap` | Unchanged |
| `sort-by`/`sort-type`/`sort` on a date key | Unchanged (physical DOM move) |
| `card-defaults` JSON (`variant`, `hoverEffect`, `loadAnimation`, `shadow`, ...) | Unchanged; the enum alias `shadow:"subtle"` is now also accepted in JSON (it previously dropped silently) |
| Sections default/metadata/emphasis, `label`, `label-width`, `label-align` | Unchanged |
| `<met math tex>` inline and one aligned display block | Unchanged visually; MathML alternative added |
| Existing attributes, defaults, aliases (`wiki-math`), events, slots, parts | Unchanged |

## Measurements

Harness: `scripts/measure/`, Chromium 158, median of 5, 1280 px viewport.
The original baseline reported CLS 0.675 for 60 and 200 cards. That figure was
largely an artifact of the harness page: it lacked the plugin's pre-upgrade
`<img slot="met-fallback">`, so every card started as a bare tag. The harness now
emits production-shaped markup; the baseline below was re-measured with it
on the unmodified `next` commit (`fcbd5e4`).

| Scenario | CLS before | CLS after | Long-task ms before | after |
| --- | --- | --- | --- | --- |
| 12 cards | 0 | 0 | 0 | 0 (51: harness noise) |
| 60 cards | 0.080 | 0.028 | 0 | 54 |
| 200 cards | 0.080 | 0.028 | 234 | 103 |

(`docs/perf/baseline-runtime-fallback-aware.json`,
`docs/perf/after-card-math-runtime.json`.) Long-task totals are noisy; the 200-card
improvement is the chunked first render, the 60-card figure is within noise of
the 50 ms threshold. Scripting time for 200 cards is unchanged (about 340 ms);
it is spread across tasks, not removed.

`met-math` with 25 inline expressions now has about 1.5x the shadow DOM nodes
(790 to 1215): the cost of the MathML alternative. Without a pre-render cache its
CLS is unchanged (0.086).

| Bundle (all `dist` files) | raw | gzip | brotli |
| --- | --- | --- | --- |
| `next` baseline | 2,429,378 | 657,640 | 547,815 |
| This branch | 2,284,793 | 624,716 | 524,329 |

The saving comes from pruning math-font chunks for fonts the site did not select;
the card/grid/section/math features add about 23 KB raw (6 KB gzip) on top of
the pruned build.

## Verification

- `pnpm check` (plugin-info, lint, markdown lint, spellcheck, unit tests
  [3489], docs examples, typecheck, generated files, bundle build and size
  budget): passes.
- Playwright (chromium and storybook projects): 598 passed; the 4
  `carousel-visual` screenshot tests fail identically on `next` (unrelated).
- New tests: `card-axes`, `card-layout-modes` (modes, grid layouts),
  `card-section-variants`, `production-fixtures`, math (error event, tag, align,
  MathML, copy), unit tests for card structure, defaults schema, sections,
  prerender and macro handling.

## Limitations and unverified items

- **Only Chromium was exercised.** Subgrid, container queries and `:has()` are
  baseline in current Firefox and Safari but were not run here.
- **PHP suites run locally against DokuWiki `release-2026-07-14c`.** Both
  `test-syntax.php` and `test-docs-fixtures.php` pass; the math examples
  (numbering, chemistry, delimiter math) have goldens rendered by that release.
- **Numbered equations are not pre-rendered.** Their number depends on the
  page, so they upgrade from the TeX source; unnumbered math is pre-rendered.
- **KaTeX builds get none of the new math features.** Numbering and physics
  are build errors there and mhchem is unavailable; KaTeX is slated for
  removal.
- **Delimiter math on the production sites.** About 1,400 delimited
  expressions inside components on PROM and RealPEP now render as math, all
  in MathJax (gensymb was added for `\degree`) except one staging-page
  expression using the KaTeX-only `\char`, which shows as a TeX error.
- **Clickable cards** lift links, buttons, form fields and focusable
  elements in their sections above the card link. Interactive content inside
  a nested component's own shadow tree (a nested tab strip) is not lifted.
- **Column spans need JavaScript**: before the grid upgrades (and without
  JavaScript) every card takes one column.
- **Math pre-render is a deploy step.** The cache must be regenerated when page
  math changes (`node scripts/prerender-math.mjs <pages dir>`); until then (or
  on a miss) the previous TeX-source fallback is used.
- `layout="auto"` collapses at a fixed 32rem (container queries cannot read
  custom properties). `profile`'s round portrait (top-media stack only) changes the media track height;
  mix it with other presets in one grid only if a row of unequal media heights is
  acceptable.
- Overlay/background media force light text; an explicit `text-color` is
  overridden there by design.
- The override-variable duplication in `cardStyleVars.ts` and the
  `VARIANT_BUILTIN_DEFAULTS` table were left as they are: collapsing them is a
  refactor with no behavior change and a nonzero regression risk against the
  production oracle.
