import { useEffect, useRef, useState } from "react";
import { renderMathToHtml } from "../../shared/mathRenderer";
import { adoptIntoShadowRoot, updateSheet } from "../../shared/stylesheets";

export type MathProps = {
  /** The LaTeX source to render, e.g. `"E = mc^2"`. */
  tex: string;
  /**
   * Renders as a centered, larger display-mode equation instead of
   * inline math.
   * @default false
   */
  display?: boolean;
};

type RenderState =
  | { status: "pending" }
  | { status: "ready"; html: string }
  | { status: "error"; message: string };

// The component is named Math (not MathTex/MathComponent) specifically so
// its internal name matches its public tag, <met-math>, rather than
// exposing the KaTeX implementation detail (see PROJECT_PLAN.md §5 Phase
// 1: "Math is the API, KaTeX is the implementation" - now "...the
// implementation" plural, since Phase 6 added MathJax v4 as a second,
// build-time-configurable one, see shared/mathConfig.ts). Safe in
// practice: this file never uses the global Math object, and consumers
// always import this as a named `{ Math }` import (Math.element.ts,
// Math.test.tsx), never alongside a bare reference to the global in the
// same scope.
// biome-ignore lint/suspicious/noShadowRestrictedNames: deliberate, see comment above.
export function Math({ tex, display = false }: MathProps) {
  const [state, setState] = useState<RenderState>({ status: "pending" });
  const ref = useRef<HTMLSpanElement>(null);

  // Both engines render asynchronously now (renderMathToHtml always
  // returns a Promise) - MathJax's font loading is inherently async
  // (dynamic per-glyph-range woff2 fetches), and KaTeX's own synchronous
  // renderToString is deliberately reached only via a dynamic import()
  // too (see mathRenderer.ts's own comment) so its ~258KB module is
  // never bundled into a page that's actually configured for MathJax.
  // The one-tick delay this adds to the KaTeX path specifically (a
  // previously perfectly synchronous render) is an accepted, minor
  // tradeoff for that - real-browser verification (PROJECT_PLAN.md
  // Phase 6) confirmed no visible flash in practice.
  useEffect(() => {
    let cancelled = false;
    setState({ status: "pending" });
    renderMathToHtml(tex, display)
      .then(({ html, css }) => {
        if (cancelled) return;
        // See mathRenderer.ts's own MathRenderResult doc - css is only
        // present for the MathJax path, whose stylesheet is adaptive
        // (grows over time) and therefore can't be adopted once,
        // statically, by Math.element.ts the way KaTeX's fixed CSS is.
        // Mirrors RichCaption.tsx's identical adoption logic for the
        // same reason.
        if (css !== null && ref.current) {
          adoptIntoShadowRoot(ref.current, updateSheet("mathjax", css));
        }
        setState({ status: "ready", html });
      })
      .catch((err) => {
        if (cancelled) return;
        // Wiki-authored LaTeX is hand-typed and untested until the page
        // is actually viewed - showing exactly what the engine objected
        // to is far more useful to whoever's editing than a blank space
        // or a crash. Under MathJax, this only fires for a genuine
        // engine/network failure, not an ordinary TeX syntax mistake -
        // see mathRenderer.ts's comment on why the two engines aren't
        // symmetric here.
        const message = err instanceof Error ? err.message : String(err);
        setState({ status: "error", message });
      });
    return () => {
      cancelled = true;
    };
  }, [tex, display]);

  if (state.status === "error") {
    return (
      <span className="met-math__error" role="alert">
        LaTeX error: {state.message}
      </span>
    );
  }

  return (
    <span
      ref={ref}
      className={`met-math${display ? " met-math--display" : ""}`}
      // Lets a copied <met-math> expression paste back out as its real
      // LaTeX source rather than the rendered markup/glyphs - the same
      // copy-as-LaTeX mechanism RichCaption.tsx uses for math embedded in
      // captions (see shared/copyableMath.ts). No scanning/pairing
      // needed here the way RichCaption needs it: this component IS one
      // whole expression, so the source is just `tex` itself, wrapped in
      // the same delimiters an author would type by hand.
      data-tex={
        state.status === "ready"
          ? display
            ? `\\[${tex}\\]`
            : `\\(${tex}\\)`
          : undefined
      }
      // biome-ignore lint/security/noDangerouslySetInnerHtml: the engine's own generated markup, not user HTML - neither katex.renderToString nor MathJax's CHTML output ever emit <script> or event-handler attributes.
      dangerouslySetInnerHTML={{
        __html: state.status === "ready" ? state.html : "",
      }}
    />
  );
}
