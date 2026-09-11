/**
 * The only script a DokuWiki page loads directly - everything else is
 * fetched on demand based on which `<met-*>` (or legacy `<wiki-*>`) tags
 * are actually present on the page, so a page with only figures never
 * downloads Math's engine code, and vice versa.
 *
 * `import.meta.glob("./entries/*.ts")` (without `{ eager: true }`, unlike
 * register.ts's dev-only equivalent) gives a map of tag name -> lazy
 * import, each its own fetchable chunk. Adding a component needs no
 * change here: create `ComponentName.element.ts` as usual plus one new
 * `entries/met-newthing.ts` (a single import line).
 *
 * Two entry files per component (e.g. `met-figure.ts` and
 * `wiki-figure.ts`) both import the same `.element.ts` module, which
 * registers both tag names - the legacy naming compatibility layer.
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

// Catches tags added after initial page load - DokuWiki's live edit
// preview re-renders page content dynamically, which a one-time scan
// would miss. Cheap to keep running: each mutation is a small Set lookup
// per known tag name, and upgrade() no-ops for tags already handled.
new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (node instanceof Element) scan(node);
    }
  }
}).observe(document.documentElement, { childList: true, subtree: true });
