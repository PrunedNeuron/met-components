import { REQUEST_ELEMENTS_EVENT } from "./shared/domEvents";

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
    /**
     * The site's runtime-config override itself, inlined as data by the
     * DokuWiki plugin (`action.php`'s `injectAssets`) in the same way -
     * preferred over `__MET_COMPONENTS_CONFIG_URL__` because applying it
     * needs no network request, so components never wait on one before
     * their first render. Absent when the site has no config file.
     */
    __MET_COMPONENTS_CONFIG__?: unknown;
    /**
     * Set synchronously (see `loadRuntimeConfigOnce` below) the moment
     * this page's one shared config fetch is kicked off - read by
     * `custom-elements/defineMetElement.ts`'s `connectedCallback`, which
     * awaits it once per instance (first render only) before painting,
     * so a component already in the DOM when it upgrades never flashes
     * built-in semantic defaults before snapping to the site's real
     * configuration a moment later. See that file's own comment on this
     * same global for the full reasoning.
     */
    __MET_COMPONENTS_CONFIG_READY__?: Promise<void>;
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

/**
 * Delays before re-trying a component chunk whose import failed (a dropped
 * connection, a deploy replacing chunk files mid-visit). Bounded: after
 * the last one the tag is given up on for this page view, so a broken
 * deployment cannot cause a request storm. A retry is not guaranteed to
 * refetch - some browsers remember a failed module URL for the rest of the
 * page's life and fail it again instantly (cheaply, with no request) - so
 * the final error says that only a reload can recover. A cache-busting URL
 * would not help: the chunk's own shared dependencies keep their URLs.
 */
const RETRY_DELAYS_MS = [1000, 5000];
const failedAttempts = new Map<string, number>();

// A dynamic import, not a static one at module top - shared/runtimeConfigStore.ts
// pulls in every component's own contract (for runtimeConfig.schema.ts's
// validation) plus Valibot, real weight this loader script otherwise has
// no reason to always fetch - see this module's own header comment on
// "fetched on demand." A component chunk's own defineMetElement.ts call
// already has an unconditional static dependency on the same module, so
// this only actually matters (avoids the fetch entirely) on a page with
// no recognized tags at all - action.php injects this loader
// unconditionally, on every page.
//
// `window.__MET_COMPONENTS_CONFIG_READY__` is assigned SYNCHRONOUSLY,
// before the `import()` above it has any chance to resolve - this is
// what makes the ordering in `upgrade()` below actually reliable: two
// competing dynamic imports (this one, and the component chunk's own
// `load()`) settling in an unpredictable order would otherwise make "did
// the config promise exist yet when the component's first instance
// connected" a genuine race. Assigning the OUTER promise (this whole
// async function's own return value, captured before any `await` inside
// it has run) to the global sidesteps that race entirely: by the time
// any dynamically-imported module's top-level code can possibly run
// (nothing else executes between two synchronous statements in the same
// JS tick), the global is already set to a real, eventually-settling
// promise, whichever import "wins" the race to actually finish first.
//
// Inline config data (`__MET_COMPONENTS_CONFIG__`) only waits on the store
// module itself, which every component chunk statically imports anyway,
// so it adds no latency to a first render; only the URL form fetches.
function loadRuntimeConfigOnce(source: {
  data?: unknown;
  url?: string;
}): Promise<void> {
  if (runtimeConfigRequested) {
    return window.__MET_COMPONENTS_CONFIG_READY__ ?? Promise.resolve();
  }
  runtimeConfigRequested = true;
  const from = source.url ? `"${source.url}"` : "the page";
  const ready = (async () => {
    try {
      const { applyRuntimeConfig, loadRuntimeConfig } = await import(
        "./shared/runtimeConfigStore"
      );
      if (source.data !== undefined) applyRuntimeConfig(source.data);
      else if (source.url) await loadRuntimeConfig(source.url);
    } catch (err) {
      // `loadRuntimeConfig` itself already fails open on every fetch/
      // validation error (see its own header comment) - this catch is
      // for a DIFFERENT failure mode: the dynamic import above (this
      // chunk's own network fetch) failing outright, which would
      // otherwise reject `ready` with nothing at this call site to catch
      // it (this function is deliberately fire-and-forget - see
      // `upgrade()` below). Every consumer of `window.__MET_COMPONENTS_CONFIG_READY__`
      // only needs to know "settled, one way or another" - resolving
      // here (never rejecting `ready`) keeps that contract true even in
      // this outer failure mode too, and avoids an unhandled-rejection
      // warning for a promise nothing at this call site was ever going
      // to await directly.
      console.error(
        `met-components: could not load the runtime-config module to apply the config from ${from} - continuing with built-in defaults. ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  })();
  window.__MET_COMPONENTS_CONFIG_READY__ = ready;
  return ready;
}

function upgrade(tagName: string): void {
  if (requested.has(tagName) || customElements.get(tagName)) return;
  const load = loadersByTag.get(tagName);
  if (!load) return;
  requested.add(tagName);

  // Started FIRST, and not awaited here (still fire-and-forget at this
  // call site) - `defineMetElement.ts`'s own `connectedCallback` is what
  // actually waits on this, per instance, not this function. Absent
  // global -> no-op (see its own comment above) - covers Storybook/
  // tests/a future non-DokuWiki embedding, none of which set it.
  if (window.__MET_COMPONENTS_CONFIG__ !== undefined) {
    loadRuntimeConfigOnce({ data: window.__MET_COMPONENTS_CONFIG__ });
  } else if (window.__MET_COMPONENTS_CONFIG_URL__) {
    loadRuntimeConfigOnce({ url: window.__MET_COMPONENTS_CONFIG_URL__ });
  }
  load().catch((err: unknown) => onLoadFailed(tagName, err));
}

function onLoadFailed(tagName: string, err: unknown): void {
  // Two entry files share one module (`met-x`/`wiki-x`): the other may
  // have registered this tag in the meantime.
  if (customElements.get(tagName)) return;
  const attempt = (failedAttempts.get(tagName) ?? 0) + 1;
  failedAttempts.set(tagName, attempt);
  const reason = err instanceof Error ? err.message : String(err);
  const delay = RETRY_DELAYS_MS[attempt - 1];
  if (delay === undefined) {
    // Left in `requested`: no further attempts on this page view. The
    // element keeps its un-upgraded fallback rendering (fallback.css).
    console.error(
      `met-components: could not load <${tagName}> after ${attempt} attempts - it stays in its unenhanced form until the page is reloaded. ${reason}`,
    );
    // Ends <met-tabs>' pre-upgrade look (fallback.css) now rather than
    // when its CSS timeout runs out: the stacked fallback is final.
    for (const el of document.querySelectorAll(
      `${tagName}[data-met-preview]`,
    )) {
      el.removeAttribute("data-met-preview");
    }
    // The server-rendered text and links (fallbackText() in
    // component.php) will never be rendered by the component now:
    // fallback.css makes them available again to assistive technology
    // and keyboard users, without changing the page's layout.
    for (const el of document.querySelectorAll(tagName)) {
      el.setAttribute("data-met-unenhanced", "");
    }
    return;
  }
  console.warn(
    `met-components: could not load <${tagName}> (attempt ${attempt}), retrying in ${delay / 1000}s. ${reason}`,
  );
  setTimeout(() => {
    requested.delete(tagName);
    // If none is left, the next inserted one triggers the retry instead.
    if (document.querySelector(tagName)) upgrade(tagName);
  }, delay);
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

// Elements rendered inside a component's shadow root (a citation in a
// figure caption) are invisible to the document scan and observer above:
// the rendering component asks for them by name instead.
document.addEventListener(REQUEST_ELEMENTS_EVENT, (event) => {
  const tags = (event as CustomEvent<unknown>).detail;
  if (!Array.isArray(tags)) return;
  for (const tag of tags) if (typeof tag === "string") upgrade(tag);
});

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
