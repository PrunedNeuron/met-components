/**
 * Delimited math (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`, `\begin{equation}…`)
 * in a component's light-DOM body content - a card section, a tab, a text
 * block - renders as <met-math>, exactly as the DokuWiki plugin does on the
 * server (syntax/mathdelim.php). This covers content that never went
 * through the plugin: documentation pages, HTML inserted by script, and
 * math inside wiki formatting (`**$x$**`), where DokuWiki's lexer does not
 * look for it.
 */
import type { ComponentContract } from "../contracts/componentContract";
import { renderDelimitedMath, stopDelimitedMath } from "./delimiterMathScan";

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
    contract.tag === "met-figure" ||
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

export function disconnectDelimitedMath(host: HTMLElement): void {
  queued.delete(host);
  stopDelimitedMath(host);
}

function flush(): void {
  flushScheduled = false;
  for (const host of queued) {
    if (host.isConnected) renderDelimitedMath(host, flowTags);
  }
  queued.clear();
}
