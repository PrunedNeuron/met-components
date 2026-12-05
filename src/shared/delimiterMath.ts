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
  if (contract.dokuwiki?.content !== "flow" || contract.tag === "met-table") {
    return;
  }
  for (const tag of [contract.tag, ...(contract.aliases ?? [])]) {
    flowTags.add(tag);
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
    if (!host.isConnected) continue;
    // A host inside another queued host is scanned with it.
    let ancestor = host.parentElement;
    while (ancestor && !queued.has(ancestor)) ancestor = ancestor.parentElement;
    if (ancestor) continue;
    if (hasDelimitedMath(host.textContent ?? "")) roots.push(host);
  }
  queued.clear();
  if (roots.length === 0) return;
  void import("./delimiterMathScan").then(({ renderDelimitedMath }) => {
    for (const root of roots) renderDelimitedMath(root, flowTags);
  });
}
