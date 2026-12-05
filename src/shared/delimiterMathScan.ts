/**
 * The lazily loaded half of delimiterMath.ts: wraps each delimited
 * expression in a light-DOM text node as a <met-math> element, and keeps
 * doing so for text added to that content later.
 */
import { NO_MATH_SELECTOR } from "./delimiterMath";
import { findDelimitedMath } from "./mathDelimiters.mjs";

/**
 * Elements whose text is never math: code, editable text, already
 * rendered math (ours, MathJax's, KaTeX's), fallback copies of what a
 * component renders, and anything the author opts out with data-no-math.
 */
const SKIP = `${NO_MATH_SELECTOR}, met-math, wiki-math, mjx-container, .katex, .MathJax`;

const observed = new WeakSet<HTMLElement>();
let flowTagsRef: ReadonlySet<string> = new Set();

/**
 * Renders the delimited math inside `root`'s light DOM. Descends into
 * nested prose components (`flowTags`) but not into other components,
 * whose light DOM is their data.
 */
export function renderDelimitedMath(
  root: HTMLElement,
  flowTags: ReadonlySet<string>,
): void {
  flowTagsRef = flowTags;
  // The component itself or a region around it may be opted out too.
  if (root.closest(NO_MATH_SELECTOR)) return;
  wrapWithin(root, root);
  observe(root);
}

function excluded(element: Element, root: HTMLElement): boolean {
  for (
    let current: Element | null = element;
    current && current !== root;
    current = current.parentElement
  ) {
    if (current.matches(SKIP)) return true;
    const tag = current.localName;
    if (
      (tag.startsWith("met-") || tag.startsWith("wiki-")) &&
      !flowTagsRef.has(tag)
    ) {
      return true;
    }
  }
  return false;
}

function wrapWithin(scope: Node, root: HTMLElement): void {
  const texts: Text[] = [];
  if (scope instanceof Text) {
    texts.push(scope);
  } else {
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      texts.push(node as Text);
    }
  }
  for (const text of texts) {
    const parent = text.parentElement;
    if (!parent || excluded(parent, root)) continue;
    wrapText(text);
  }
}

function wrapText(text: Text): void {
  const value = text.data;
  const matches = findDelimitedMath(value);
  if (matches.length === 0) return;
  const fragment = document.createDocumentFragment();
  let position = 0;
  for (const match of matches) {
    if (match.start > position) {
      fragment.append(value.slice(position, match.start));
    }
    const math = document.createElement("met-math");
    math.setAttribute("tex", match.tex);
    if (match.display) math.setAttribute("display", "");
    fragment.append(math);
    position = match.end;
  }
  if (position < value.length) fragment.append(value.slice(position));
  text.replaceWith(fragment);
}

function observe(root: HTMLElement): void {
  if (observed.has(root)) return;
  observed.add(root);
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "characterData") {
        if (record.target instanceof Text) wrapWithin(record.target, root);
        continue;
      }
      for (const node of record.addedNodes) {
        if (node.isConnected && root.contains(node)) wrapWithin(node, root);
      }
    }
    // What this pass inserted holds no further math.
    observer.takeRecords();
  });
  observer.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}
