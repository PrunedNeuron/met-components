/**
 * Page-wide equation numbering for <met-math>, like LaTeX: equations are
 * numbered in document order, and `\ref` / `\eqref` resolve across
 * elements, including forward references.
 *
 * Loaded only on a page whose math takes part in numbering (texSetup.mjs
 * usesNumbering). Each such <met-math> registers its source here and waits
 * for its context (its first equation number and the labels it references)
 * before rendering. Whenever an element connects, disconnects or changes,
 * one coalesced pass:
 *   1. orders registered hosts by document position;
 *   2. scans each (parse only, cached per source and start number) for the
 *      labels it declares and the numbers it uses up;
 *   3. hands every host whose context changed its new context, which makes
 *      it render again; unchanged hosts are left alone.
 * It also gives each numbered host an `eq-...` id (unless the author set
 * one), publishes the equation index used by <met-xref>, reports duplicate
 * labels, and routes `#eq-...` links from inside shadow roots.
 */
import {
  type EquationEntry,
  findEquation,
  publishEquations,
} from "../equationIndex";
import { writeFragment } from "../fragment";
import { navigateToScholarTarget } from "../scholarNavigation";
import {
  type EquationLabel,
  type NumberingContext,
  scanTexNumbering,
} from "./engine";
import { equationId } from "./mathSyntax.mjs";

type Registration = {
  host: HTMLElement;
  tex: string;
  display: boolean;
  onContext: (context: NumberingContext) => void;
  context?: NumberingContext;
  contextKey?: string;
};

type Scan = { labels: Record<string, EquationLabel>; count: number };

const registrations = new Map<HTMLElement, Registration>();
const scans = new Map<string, Promise<Scan>>();
/** Ids this registry put on hosts (never touches an author's id). */
const assignedIds = new WeakMap<HTMLElement, string>();
const reportedDuplicates = new WeakMap<HTMLElement, string>();

let scheduled = false;
let running: Promise<void> | null = null;
let rerun = false;

/**
 * Registers (or updates) a host's equation source. `onContext` is called
 * with the host's numbering context once known, and again whenever it
 * changes. Returns the unregister function.
 */
export function registerEquation(
  host: HTMLElement,
  tex: string,
  display: boolean,
  onContext: (context: NumberingContext) => void,
): () => void {
  const previous = registrations.get(host);
  const registration: Registration = {
    host,
    tex,
    display,
    onContext,
    // Kept across a source change so a host isn't re-rendered twice.
    context: previous?.context,
    contextKey:
      previous && previous.tex === tex && previous.display === display
        ? previous.contextKey
        : undefined,
  };
  registrations.set(host, registration);
  installLinkRouting();
  observeMoves();
  schedule();
  return () => {
    if (registrations.get(host) !== registration) return;
    registrations.delete(host);
    const assigned = assignedIds.get(host);
    if (assigned && host.id === assigned) host.removeAttribute("id");
    assignedIds.delete(host);
    host.removeAttribute("data-equation-number");
    schedule();
  };
}

let moveObserver: MutationObserver | null = null;

/**
 * A registered host that moves (card-grid sorting, a script reordering
 * content) keeps its React state, so nothing re-registers it; its number
 * may still change. Watches light-DOM insertions for registered hosts.
 */
function observeMoves(): void {
  if (moveObserver) return;
  moveObserver = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        for (const host of registrations.keys()) {
          if (node === host || node.contains(host)) {
            schedule();
            return;
          }
        }
      }
    }
  });
  moveObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  // One pass per task, however many hosts connect in it (a page upgrade
  // registers every equation in the same task).
  queueMicrotask(() => {
    scheduled = false;
    if (running) {
      rerun = true;
      return;
    }
    running = recompute().finally(() => {
      running = null;
      if (rerun) {
        rerun = false;
        schedule();
      }
    });
  });
}

function scan(tex: string, display: boolean, start: number): Promise<Scan> {
  const key = `${display ? "D" : "I"}|${start}|${tex}`;
  let result = scans.get(key);
  if (!result) {
    result = scanTexNumbering(tex, display, start);
    scans.set(key, result);
    // Bounded: old start numbers stop being looked up once a page settles.
    if (scans.size > 2000) scans.delete(scans.keys().next().value as string);
  }
  return result;
}

/** Labels a source refers to with \ref / \eqref. */
function referencedLabels(tex: string): string[] {
  return [...tex.matchAll(/\\(?:eq)?ref\s*\{([^}]*)\}/g)].map((m) =>
    (m[1] ?? "").trim(),
  );
}

function byDocumentOrder(a: Registration, b: Registration): number {
  const position = a.host.compareDocumentPosition(b.host);
  if (position & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
  if (position & Node.DOCUMENT_POSITION_PRECEDING) return 1;
  return 0;
}

async function recompute(): Promise<void> {
  const ordered = [...registrations.values()]
    .filter((r) => r.host.isConnected)
    .sort(byDocumentOrder);

  const pageLabels: Record<string, EquationLabel> = {};
  const owners = new Map<string, Registration>();
  const starts = new Map<Registration, number>();
  const declared = new Map<Registration, Scan>();
  let counter = 0;
  for (const registration of ordered) {
    starts.set(registration, counter);
    let result: Scan;
    try {
      result = await scan(registration.tex, registration.display, counter);
    } catch {
      result = { labels: {}, count: 0 };
    }
    // A host removed or changed while scanning: the pass that change
    // scheduled will redo it.
    if (registrations.get(registration.host) !== registration) return;
    declared.set(registration, result);
    counter += result.count;
    for (const [label, value] of Object.entries(result.labels)) {
      if (owners.has(label)) {
        reportDuplicate(registration.host, label);
        continue;
      }
      owners.set(label, registration);
      pageLabels[label] = value;
    }
  }

  const index = new Map<string, EquationEntry>();
  for (const registration of ordered) {
    const start = starts.get(registration) ?? 0;
    const own = declared.get(registration) ?? { labels: {}, count: 0 };
    const labels: Record<string, EquationLabel> = {};
    for (const label of referencedLabels(registration.tex)) {
      const known = pageLabels[label];
      if (known) labels[label] = known;
    }
    const contextKey = `${start}|${JSON.stringify(labels)}`;
    if (contextKey !== registration.contextKey) {
      registration.contextKey = contextKey;
      registration.context = { start, labels };
      registration.onContext(registration.context);
    }

    // Host anchor: its first own label, else its first equation number.
    const ownLabels = Object.entries(own.labels).filter(
      ([label]) => owners.get(label) === registration,
    );
    const firstNumber =
      ownLabels[0]?.[1].tag ?? (own.count > 0 ? String(start + 1) : undefined);
    const anchor =
      ownLabels[0]?.[1].id ??
      (own.count > 0 ? equationId(String(start + 1)) : undefined);
    applyHostAnchor(registration.host, anchor, firstNumber);
    for (const [, value] of ownLabels) {
      index.set(value.id, { host: registration.host, number: value.tag });
    }
    if (anchor && firstNumber && !index.has(anchor)) {
      index.set(anchor, { host: registration.host, number: firstNumber });
    }
    if (
      registration.host.id &&
      firstNumber &&
      !index.has(registration.host.id)
    ) {
      index.set(registration.host.id, {
        host: registration.host,
        number: firstNumber,
      });
    }
  }
  publishEquations(index);
  revealInitialFragment();
}

function applyHostAnchor(
  host: HTMLElement,
  anchor: string | undefined,
  number: string | undefined,
): void {
  const assigned = assignedIds.get(host);
  const authored = host.id !== "" && host.id !== assigned;
  if (!authored) {
    const owner = anchor ? document.getElementById(anchor) : null;
    if (anchor && (owner === null || owner === host)) {
      host.id = anchor;
      assignedIds.set(host, anchor);
    } else if (assigned) {
      // No anchor any more, or another element already owns that id (the
      // index still resolves the label).
      host.removeAttribute("id");
      assignedIds.delete(host);
    }
  }
  if (number) host.setAttribute("data-equation-number", number);
  else host.removeAttribute("data-equation-number");
}

function reportDuplicate(host: HTMLElement, label: string): void {
  if (reportedDuplicates.get(host) === label) return;
  reportedDuplicates.set(host, label);
  host.dispatchEvent(
    new CustomEvent("met-math-error", {
      bubbles: true,
      composed: true,
      detail: {
        message: `Duplicate equation label "${label}" (already used earlier on the page)`,
        kind: "duplicate-label",
      },
    }),
  );
}

let routing = false;

/**
 * `\eqref` renders a real `<a href="#eq-...">` inside the referencing
 * element's shadow root. A fragment that is a host's own id navigates on
 * its own; this adds the scroll offset, highlight and reveal (tabs,
 * collapsed sections) of every other scholarly link, and resolves labels
 * that are not a host id (further numbered rows of an `align`).
 */
function installLinkRouting(): void {
  if (routing) return;
  routing = true;
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const link = event
      .composedPath()
      .find(
        (node): node is HTMLAnchorElement =>
          node instanceof HTMLAnchorElement &&
          (node.getAttribute("href") ?? "").startsWith("#eq-"),
      );
    if (!link) return;
    const id = decodeURIComponent(link.getAttribute("href")?.slice(1) ?? "");
    const host = hostFor(id);
    if (!host) return;
    event.preventDefault();
    // One history entry, for the fragment the link asked for (a later
    // row's label may differ from the host's own id).
    writeFragment(id, "push");
    void navigateToScholarTarget(host, {
      focus: false,
      updateFragment: false,
    });
  });
}

function hostFor(id: string): HTMLElement | undefined {
  const element = document.getElementById(id);
  if (element instanceof HTMLElement && registrations.has(element)) {
    return element;
  }
  return findEquation(id)?.host;
}

let initialFragmentHandled = false;

/** A page opened at `#eq-...` scrolls to it once the equation exists. */
function revealInitialFragment(): void {
  if (initialFragmentHandled) return;
  const id = decodeURIComponent(window.location.hash.slice(1));
  if (!id.startsWith("eq-")) {
    initialFragmentHandled = true;
    return;
  }
  const host = hostFor(id);
  if (!host) return;
  initialFragmentHandled = true;
  void navigateToScholarTarget(host, { updateFragment: false, focus: false });
}
