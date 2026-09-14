declare global {
  interface Window {
    /**
     * Set by a classic (non-module, non-deferred) inline script
     * `dokuwiki-plugin/metcomponents/action.php`'s `injectAssets` emits
     * right before this module script - see that file's own comment for
     * why a global rather than a data-* attribute (module scripts have no
     * `document.currentScript`). Absent entirely in any embedding that
     * isn't this DokuWiki plugin (Storybook, a future non-DokuWiki
     * embedding) - runtime config simply never loads there, every
     * component keeps using its own built-in defaults, exactly as if the
     * whole runtime-config pipeline didn't exist.
     */
    __MET_COMPONENTS_CONFIG_URL__?: string;
  }
}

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
let runtimeConfigRequested = false;

// A dynamic import, not a static one at module top - shared/runtimeConfigStore.ts
// pulls in every component's own contract (for runtimeConfig.schema.ts's
// validation) plus Valibot, real weight this loader script otherwise has
// no reason to always fetch - see this module's own header comment on
// "fetched on demand." A component chunk's own defineMetElement.ts call
// already has an unconditional static dependency on the same module, so
// this only actually matters (avoids the fetch entirely) on a page with
// no recognized tags at all - action.php injects this loader
// unconditionally, on every page.
async function loadRuntimeConfigOnce(url: string): Promise<void> {
  if (runtimeConfigRequested) return;
  runtimeConfigRequested = true;
  const { loadRuntimeConfig } = await import("./shared/runtimeConfigStore");
  loadRuntimeConfig(url);
}

function upgrade(tagName: string): void {
  if (requested.has(tagName) || customElements.get(tagName)) return;
  const load = loadersByTag.get(tagName);
  if (!load) return;
  requested.add(tagName);
  load();

  // Fire-and-forget, deliberately not awaited - the whole point of
  // shared/runtimeConfigStore.ts's async, fail-open design (see its own
  // header comment) is that a component's first paint never waits on
  // this; it renders immediately against the built-in default and
  // re-renders later if/when this resolves (defineMetElement.ts's own
  // subscribeRuntimeConfig). Absent global -> no-op (see its own comment
  // above) - covers Storybook/tests/a future non-DokuWiki embedding,
  // none of which set it.
  if (window.__MET_COMPONENTS_CONFIG_URL__) {
    loadRuntimeConfigOnce(window.__MET_COMPONENTS_CONFIG_URL__);
  }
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
