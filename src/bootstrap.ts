/**
 * The ONLY script a DokuWiki page actually loads directly (see
 * dokuwiki-plugin/metcomponents/action.php) - everything else is
 * fetched on demand, based on which `<met-*>` (or legacy `<wiki-*>`)
 * tags are actually present on THIS page. A page with only figures
 * never downloads Math's KaTeX-adjacent code at all, and vice versa.
 *
 * `import.meta.glob("./entries/*.ts")` (deliberately WITHOUT
 * `{ eager: true }`, unlike register.ts's dev-only equivalent) gives Vite
 * a map of `{ "./entries/met-figure.ts": () => import(...), ... }` -
 * each entry a lazy import function Vite turns into its own separately
 * fetchable chunk at build time. The entry FILENAME (not the file's
 * content, and not the component's own folder name - those don't always
 * match, e.g. Math's tag is "met-math") is what maps a tag name to
 * its loader here, which is what keeps this file needing ZERO changes
 * when a new component is added: create `ComponentName/ComponentName.
 * element.ts` (as always) plus one new `entries/met-newthing.ts`
 * (a single import line - see any existing one in that folder), and this
 * bootstrap picks it up automatically on the next build, exactly the
 * same "never edit the registration point" promise register.ts already
 * made for the eager/dev-only path.
 *
 * There are TWO entry files per component right now (e.g.
 * `entries/met-figure.ts` AND `entries/wiki-figure.ts`), both importing
 * the identical `.element.ts` module - this is the naming migration's
 * legacy-compatibility layer (see PROJECT_PLAN.md §5 Phase 1): whichever
 * tag name a given page actually uses, `scan()` below finds and loads
 * it correctly, and `.element.ts` itself registers BOTH tag names
 * (see shared/r2wcWithStyles.ts's `defineElementWithAliases`) so a page
 * using either - or, in principle, both at once - behaves identically.
 */
const entryLoaders = import.meta.glob("./entries/*.ts") as Record<
  string,
  () => Promise<unknown>
>;

const tagNameFromPath = (path: string): string =>
  path.replace("./entries/", "").replace(/\.tsx?$/, "");

const loadersByTag = new Map(
  Object.entries(entryLoaders).map(([path, load]) => [
    tagNameFromPath(path),
    load,
  ]),
);

const requested = new Set<string>();

function upgrade(tagName: string): void {
  if (requested.has(tagName) || customElements.get(tagName)) return;
  const load = loadersByTag.get(tagName);
  if (!load) return;
  requested.add(tagName);
  load();
}

function scan(root: ParentNode): void {
  for (const tagName of loadersByTag.keys()) {
    if (
      (root instanceof Element && root.localName === tagName) ||
      root.querySelector(tagName)
    ) {
      upgrade(tagName);
    }
  }
}

scan(document);

// Catches tags added AFTER initial page load - DokuWiki's own live edit
// preview (see the screenshots that originally surfaced the lightbox
// positioning bug this project fixed earlier) re-renders page content
// into the DOM dynamically, and a static one-time scan alone would miss
// any wiki component appearing for the first time in a preview rather
// than a fresh page load. Cheap to keep running indefinitely - each
// mutation is just a small Set lookup per already-known tag name, and
// upgrade() itself is a no-op for tags already requested or defined.
new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (node instanceof Element) scan(node);
    }
  }
}).observe(document.documentElement, { childList: true, subtree: true });
