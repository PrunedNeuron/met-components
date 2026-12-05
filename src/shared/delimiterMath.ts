/**
 * Delimited math (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`, `\begin{equation}…`)
 * in a component's light-DOM body content - a card section, a tab, a text
 * block - renders as <met-math>, exactly as the DokuWiki plugin does on the
 * server (syntax/mathdelim.php). This covers content that never went
 * through the plugin: documentation pages, HTML inserted by script, and
 * math inside wiki formatting (`**$x$**`), where DokuWiki's lexer does not
 * look for it.
 *
 * Always loaded, so it is small: a flow component that connects queues its
 * host; one microtask later the grammar (mathDelimiters.mjs, about 0.6 KB
 * compressed) tells whether its text holds math, and only then does the
 * scanner (delimiterMathScan.ts, a lazy chunk) load. Pages without math -
 * prices included - or whose math the server already turned into
 * <met-math> load nothing more.
 */
import type { ComponentContract } from "../contracts/componentContract";
import { hasDelimitedMath } from "./mathDelimiters.mjs";

/**
 * Regions whose text is never math. The scanner skips them inside a
 * component; here they also cover the component itself and everything
 * around it, so an opted-out component never loads the scanner.
 */
export const NO_MATH_SELECTOR =
  "code, pre, kbd, samp, script, style, textarea, noscript, template, math, svg, [contenteditable], [data-no-math], [slot='met-fallback']";

/** The plugin's `math_delimiters=off` (action.php). */
export const disabledOnPage = (): boolean =>
  document
    .querySelector('meta[name="met-math-delimiters"]')
    ?.getAttribute("content") === "off";

/** Tags of the components whose light DOM is prose (dokuwiki content "flow"). */
const flowTags = new Set<string>();
const queued = new Set<HTMLElement>();
let flushScheduled = false;

/**
 * Called by the element adapters on connect. Components whose light DOM
 * is data rather than prose (a table's cells, read by its own caption
 * pipeline) are not scanned.
 */
export function scanDelimitedMathOnConnect(
  host: HTMLElement,
  contract: Pick<ComponentContract<object>, "tag" | "aliases" | "dokuwiki">,
): void {
  // A leaf with a body caption (`<met figure ...>caption</met>`, a
  // `[slot="caption"]` child) has prose light DOM too.
  const prose =
    contract.dokuwiki?.content === "flow" ||
    host.querySelector(':scope > [slot="caption"]') !== null;
  if (!prose || contract.tag === "met-table") return;
  if (disabledOnPage()) return;
  if (contract.dokuwiki?.content === "flow") {
    for (const tag of [contract.tag, ...(contract.aliases ?? [])]) {
      flowTags.add(tag);
    }
  }
  queued.add(host);
  if (flushScheduled) return;
  flushScheduled = true;
  queueMicrotask(flush);
}

function flush(): void {
  flushScheduled = false;
  const roots: HTMLElement[] = [];
  for (const host of queued) {
    if (!host.isConnected || host.closest(NO_MATH_SELECTOR)) continue;
    // A prose host inside another queued host is scanned with it; the
    // scan does not enter other components, so a figure is scanned itself.
    if (flowTags.has(host.localName)) {
      let ancestor = host.parentElement;
      while (ancestor && !queued.has(ancestor)) {
        ancestor = ancestor.parentElement;
      }
      if (ancestor) continue;
    }
    if (hasDelimitedMath(host.textContent ?? "")) roots.push(host);
  }
  queued.clear();
  if (roots.length === 0) return;
  void import("./delimiterMathScan").then(({ renderDelimitedMath }) => {
    for (const root of roots) renderDelimitedMath(root, flowTags);
  });
}
