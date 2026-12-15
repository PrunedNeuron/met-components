import { findDelimitedMath } from "./mathDelimiters.mjs";
import { NO_MATH_SELECTOR } from "./mathDetect";

const observers = new WeakMap<Element, MutationObserver>();

export function stopDelimitedMath(root: HTMLElement): void {
  observers.get(root)?.disconnect();
  observers.delete(root);
}

/** Each connected component owns its prose, even when initially math-free. */
export function renderDelimitedMath(
  root: HTMLElement,
  flowTags: ReadonlySet<string>,
): void {
  stopDelimitedMath(root);
  const captionOnly = !flowTags.has(root.localName);
  function scan(scope: Node) {
    if (!root.contains(scope) || root.closest(NO_MATH_SELECTOR)) return;
    function excluded(el: Element) {
      return (
        el.matches(NO_MATH_SELECTOR) ||
        (/^(met|wiki)-/.test(el.localName) &&
          (!flowTags.has(el.localName) ||
            observers.has(el) ||
            customElements.get(el.localName)))
      );
    }
    // A mutation may start inside an excluded subtree. Check the path
    // once, then prune entire components and literal regions while walking.
    for (let n: Node | null = scope; n && n !== root; n = n.parentNode) {
      if (n instanceof Element && excluded(n)) return;
      if (
        captionOnly &&
        n.parentNode === root &&
        (!(n instanceof Element) || n.slot !== "caption")
      )
        return;
    }
    if (scope instanceof Text) {
      wrapText(scope);
      return;
    }
    const walker = document.createTreeWalker(
      scope,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (
            captionOnly &&
            node.parentNode === root &&
            (!(node instanceof Element) || node.slot !== "caption")
          )
            return NodeFilter.FILTER_REJECT;
          if (node instanceof Element)
            return excluded(node)
              ? NodeFilter.FILTER_REJECT
              : NodeFilter.FILTER_SKIP;
          return /[$\\]/.test((node as Text).data)
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_SKIP;
        },
      },
    );
    const texts: Text[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      texts.push(node as Text);
    for (const text of texts) wrapText(text);
  }
  // An excluded owner only needs to watch its nearest blocking ancestor.
  // Removing the opt-out re-evaluates the path, including nested blockers.
  function observe() {
    observer.disconnect();
    const blocker = root.closest(NO_MATH_SELECTOR);
    const attributeFilter = [
      "data-no-math",
      "contenteditable",
      "slot",
      "class",
    ];
    if (blocker) {
      observer.observe(blocker, { attributeFilter });
      return;
    }
    scan(root);
    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributeFilter: ["data-no-math", "contenteditable", "slot"],
    });
  }
  const observer = new MutationObserver((records) => {
    if (!root.isConnected) return;
    if (
      root.closest(NO_MATH_SELECTOR) ||
      records.some(
        (r) =>
          r.type === "attributes" &&
          (r.target === root || !root.contains(r.target)),
      )
    ) {
      observe();
      return;
    }
    const scopes = new Set<Node>();
    for (const record of records) {
      if (record.type !== "childList") scopes.add(record.target);
      else for (const node of record.addedNodes) scopes.add(node);
    }
    for (const scope of scopes) {
      if (!scope.parentNode || !scopes.has(scope.parentNode)) scan(scope);
    }
    observer.takeRecords();
  });
  observers.set(root, observer);
  observe();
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
