/**
 * Break opportunities for long bare URLs in prose.
 *
 * A bare link like `https://unileipzig.pageflow.io/dem-schnee-auf-der-spur`
 * is one unbreakable "word" to the line breaker. In justified text the
 * line before it then has to stretch all of its spaces to fill the
 * measure (the widest gaps left in otherwise evenly hyphenated prose), and
 * in ragged text it leaves a large void at the end of that line. Print
 * typography solves this by allowing a URL to break at its own
 * punctuation (Chicago Manual of Style 7.47): after a double slash, and
 * before a single slash, period, comma, hyphen, underscore, question mark,
 * number sign, percent sign or tilde, and before or after `=`/`&`.
 *
 * This inserts invisible `<wbr>` elements at exactly those points inside
 * the text of a link whose text IS its URL. `<wbr>` is an invisible break
 * opportunity: it renders nothing, is ignored by copy/paste, screen
 * readers and search engines, and the link's `href` is untouched. Links
 * with their own text (`[[url|SAIL]]`) are left alone, and a link's text
 * is only rewritten when it is a single plain text node.
 */

/** Shortest link text worth breaking - a short URL wraps fine on its own. */
const MIN_LENGTH = 24;

const URL_TEXT = /^(?:https?:\/\/|www\.|doi:)\S+$/i;

/** Splits a URL into chunks with a break opportunity between each. */
export function splitUrlForBreaking(url: string): string[] {
  const chunks: string[] = [];
  let current = "";
  for (let i = 0; i < url.length; i++) {
    const ch = url.charAt(i);
    const prev = url.charAt(i - 1);
    const next = url.charAt(i + 1);
    // Before single punctuation - never inside "//" or "://".
    const breakBefore =
      current !== "" &&
      ((ch === "/" && prev !== "/" && prev !== ":" && next !== "/") ||
        ".,-_?#%~=&".includes(ch));
    if (breakBefore) {
      chunks.push(current);
      current = "";
    }
    current += ch;
    // After "//", "=" and "&".
    if ((ch === "/" && prev === "/") || ch === "=" || ch === "&") {
      chunks.push(current);
      current = "";
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Adds `<wbr>` break opportunities to every bare-URL link inside `root`. */
export function addUrlBreaks(root: ParentNode): void {
  for (const link of root.querySelectorAll("a[href]")) {
    if (link.hasAttribute("data-met-url-breaks")) continue;
    const only = link.firstChild;
    if (!only || only !== link.lastChild || only.nodeType !== Node.TEXT_NODE)
      continue;
    const text = only.textContent ?? "";
    const trimmed = text.trim();
    if (trimmed.length < MIN_LENGTH || !URL_TEXT.test(trimmed)) continue;
    const chunks = splitUrlForBreaking(text);
    if (chunks.length < 2) continue;
    const doc = link.ownerDocument;
    const fragment = doc.createDocumentFragment();
    chunks.forEach((chunk, i) => {
      if (i > 0) fragment.append(doc.createElement("wbr"));
      fragment.append(chunk);
    });
    link.replaceChildren(fragment);
    link.setAttribute("data-met-url-breaks", "");
  }
}

/**
 * The `createBehavior` hook for a light prose element (`<met-text>`,
 * `<met-project-body>`, ...): adds the break opportunities once its
 * authored content is in place.
 */
export function urlBreaksBehavior(host: HTMLElement) {
  return {
    connected: () => {
      // Light elements can upgrade while their content is still being
      // parsed; a microtask runs after the current parse chunk.
      queueMicrotask(() => addUrlBreaks(host));
    },
  };
}
