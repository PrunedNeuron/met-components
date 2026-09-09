// Ordered LaTeX-delimiter scan matching the same four delimiter pairs
// both KaTeX's auto-render and MathJax's own findMath are configured
// with (RichCaption.tsx's postProcessWithKatex/postProcessWithMathJax,
// and mathjax/engine.ts's own `inlineMath` option) - $$...$$ and \[...\]
// for display math, $...$ and \(...\) for inline. $$ is listed before a
// bare $ so a display expression is never mis-split into two adjacent
// inline ones.
const MATH_DELIMITER_RE =
  /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^\n$]+?\$|\\\([\s\S]+?\\\)/g;

/**
 * Every math expression's ORIGINAL source text, in document order,
 * exactly as the author wrote it (delimiters included) - the
 * copy-as-LaTeX mechanism's ground truth. Scans the RAW caption html
 * string (before either engine has replaced anything), so this never
 * depends on what a specific engine's own rendered output happens to
 * preserve.
 */
export function extractMathSources(html: string): string[] {
  return html.match(MATH_DELIMITER_RE) ?? [];
}

/**
 * Tags each of `el`'s rendered math elements (matching `rendererSelector`
 * - ".katex" or "mjx-container", in document order) with its own
 * original source as a `data-tex` attribute, IF AND ONLY IF the count
 * matches exactly what extractMathSources found in the original html.
 * A mismatch means something about this specific caption confused the
 * naive regex differently than the real renderer's own delimiter scanner
 * did (a stray literal "$" inside inline code, for instance) - rather
 * than risk pairing the wrong source to the wrong element, this simply
 * skips tagging entirely for that caption. Copying it then falls back to
 * the browser's own default selection behavior, not silently-wrong
 * LaTeX - a safe degradation, not a regression, since nothing was
 * copyable-as-LaTeX before this feature existed either.
 */
export function tagRenderedMathWithSources(
  el: HTMLElement,
  html: string,
  rendererSelector: string,
): void {
  const sources = extractMathSources(html);
  const rendered = el.querySelectorAll<HTMLElement>(rendererSelector);
  if (sources.length === 0 || sources.length !== rendered.length) return;
  rendered.forEach((node, i) => {
    const source = sources[i];
    if (source) node.setAttribute("data-tex", source);
  });
}

let copyListenerRegistered = false;

/**
 * Registers ONE document-level `copy` handler (idempotent - safe to call
 * from every RichCaption/Math mount) that swaps any rendered-math
 * element within the copied selection for its own original LaTeX source
 * text, so pasting a copied caption (or a standalone <met-math>
 * expression) back out gives real, pasteable LaTeX instead of MathJax/
 * KaTeX's rendered HTML or a garbled Unicode approximation of the
 * glyphs. Standard technique for this - the same one KaTeX's own
 * official `copy-tex` contrib module uses (https://katex.org/docs/browser)
 * - generalized here to work for either engine off one shared `data-tex`
 * attribute convention rather than depending on KaTeX's own embedded
 * MathML annotation, since this project's DEFAULT engine is MathJax, not
 * KaTeX (see mathConfig.ts) - MathJax's CHTML output has no equivalent
 * built in.
 *
 * `document.getSelection()`/`Range` operate on real node references
 * regardless of shadow-DOM boundaries, and a `copy` event is a composed,
 * bubbling event that reaches `document` from inside any open shadow
 * root (confirmed directly via Playwright against this project's actual
 * shadow-DOM-per-component structure, not assumed from the spec alone -
 * see PROJECT_PLAN.md) - so ONE listener here covers every
 * <met-figure>/<met-figure-grid>/<met-math> instance on the page, not
 * just whichever one happens to register it first.
 */
export function ensureCopyMathAsTexListener(): void {
  if (copyListenerRegistered) return;
  copyListenerRegistered = true;
  document.addEventListener("copy", (e) => {
    const selection = document.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      return;
    }
    const range = selection.getRangeAt(0);
    const fragment = range.cloneContents();
    const mathNodes = fragment.querySelectorAll("[data-tex]");
    if (mathNodes.length === 0) return;
    for (const node of mathNodes) {
      node.replaceWith(
        document.createTextNode(node.getAttribute("data-tex") ?? ""),
      );
    }
    const text = fragment.textContent ?? "";
    if (!text) return;
    // Only overrides the plain-text clipboard payload - rich-text apps
    // (a copy pasted into a word processor, say) still get the browser's
    // normal HTML fallback for everything outside the math, since this
    // never touches "text/html". preventDefault only once there's
    // actually a math node to substitute; an ordinary text-only
    // selection is left to the browser's own default copy behavior
    // entirely, untouched.
    e.clipboardData?.setData("text/plain", text);
    e.preventDefault();
  });
}
