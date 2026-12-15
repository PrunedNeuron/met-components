import { findDelimitedMath } from "./mathDelimiters.mjs";
import { NO_MATH_SELECTOR } from "./mathDetect";

const observers = new WeakMap<HTMLElement, MutationObserver>();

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
    const texts: Text[] = [];
    if (scope instanceof Text) texts.push(scope);
    else {
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (/[$\\]/.test((node as Text).data)) texts.push(node as Text);
      }
    }
    outer: for (const text of texts) {
      let caption = false;
      for (
        let el = text.parentElement;
        el && el !== root;
        el = el.parentElement
      ) {
        if (el.matches(NO_MATH_SELECTOR)) continue outer;
        if (el.parentElement === root && el.slot === "caption") caption = true;
        if (
          /^(met|wiki)-/.test(el.localName) &&
          (!flowTags.has(el.localName) ||
            observers.has(el) ||
            customElements.get(el.localName))
        )
          continue outer;
      }
      if (!captionOnly || caption) wrapText(text);
    }
  }
  scan(root);
  const observer = new MutationObserver((records) => {
    if (!root.isConnected) return;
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
  observer.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
    attributeFilter: ["data-no-math", "contenteditable", "slot"],
  });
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
