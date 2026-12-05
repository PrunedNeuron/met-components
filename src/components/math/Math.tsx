import { useEffect, useRef, useState } from "react";
import { dispatchHostEvent } from "../../shared/hostEvents";
import { MATH_NUMBERING, USING_MATHJAX } from "../../shared/mathConfig";
import type { NumberingContext } from "../../shared/mathjax/engine";
import { usesNumbering } from "../../shared/mathjax/mathSyntax.mjs";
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
  /** Equation label shown at the end of a display equation, e.g. `"1"` or `"2a"` - shorthand for `\\tag{...}`. */
  tag?: string;
  /** Horizontal alignment of a display equation. @default "center" */
  align?: "start" | "center" | "end";
  /**
   * Display math only: `true` numbers this equation in the page-wide
   * sequence, `false` keeps it unnumbered even when it uses a numbered
   * environment (`equation`, `align`, ...). Unset follows
   * build.config.yaml `math.numbering`.
   */
  numbered?: boolean;
};

/** Environments whose unstarred form numbers itself. */
const NUMBERED_ENVIRONMENTS =
  /\\(begin|end)\s*\{(equation|align|gather|multline|flalign|alignat|xalignat|xxalignat)\}/g;
const ANY_EQUATION_ENVIRONMENT =
  /\\begin\s*\{(?:equation|align|gather|multline|flalign|alignat|xalignat|xxalignat)\*?\}/;

/**
 * The TeX actually rendered: the author's source plus the `tag` and
 * `numbered` attributes, expressed in TeX so the engine, numbering and
 * copy-as-LaTeX all see one expression.
 */
export function texWithEquationOptions(
  tex: string,
  display: boolean,
  tag: string | undefined,
  numbered: boolean | undefined,
): string {
  if (!display) return tex;
  let source = tex;
  const hasTag = /\\tag\*?(?![a-zA-Z])/.test(source);
  // `\tag` is only meaningful in display math; braces, backslashes and the
  // other TeX specials are stripped so a label can never close the group
  // or inject a command.
  const label = tag ? tag.replace(/[{}\\$%&#^_~]/g, "").trim() : "";
  if (label && !hasTag) {
    // A trailing unpaired backslash would escape the newline; the newline
    // ends a trailing `%` comment that would otherwise swallow the tag.
    source = `${source.replace(/(^|[^\\])((?:\\\\)*)\\$/, "$1$2")}\n\\tag{${label}}`;
    return source;
  }
  if (numbered === false) {
    source = source.replace(NUMBERED_ENVIRONMENTS, "\\$1{$2*}");
    if (MATH_NUMBERING === "all" && !hasTag) source = `${source}\n\\notag`;
  } else if (
    numbered === true &&
    MATH_NUMBERING !== "none" &&
    !hasTag &&
    !ANY_EQUATION_ENVIRONMENT.test(source)
  ) {
    source = `\\begin{equation}${source}\n\\end{equation}`;
  }
  return source;
}

type RenderState =
  | { status: "pending" }
  | {
      status: "ready";
      html: string;
      mathml: string | null;
      error: string | null;
    }
  | { status: "error"; message: string };

const direction = (host: HTMLElement | null): string =>
  host ? getComputedStyle(host).direction : "ltr";

// Named Math (not MathTex) to match the public <met-math> tag rather than
// exposing the rendering engine as an implementation detail - see
// mathConfig.ts for the KaTeX/MathJax build-time switch. Safe in practice:
// this file never uses the global Math object, and consumers always
// import this as a named `{ Math }` import.
/**
 * Standalone LaTeX rendering (MathJax v4 by default, KaTeX as a build-time
 * fallback) - the React component behind `<met-math>`. See `mathContract`
 * (`src/contracts/math.contract.ts`) for the machine-readable version of
 * this same public API.
 */
// biome-ignore lint/suspicious/noShadowRestrictedNames: deliberate, see comment above.
export function Math({
  tex,
  display = false,
  tag,
  align,
  numbered,
  container,
}: MathProps & {
  // The custom-element adapter's injected ShadowRoot - see Figure.tsx's
  // identical parameter and shared/hostEvents.ts for what this is and
  // why it's kept out of the public MathProps type.
  container?: ShadowRoot;
}) {
  const [state, setState] = useState<RenderState>({ status: "pending" });
  const ref = useRef<HTMLSpanElement>(null);
  const host = container?.host instanceof HTMLElement ? container.host : null;
  const source = texWithEquationOptions(tex, display, tag, numbered);

  // Page-wide numbering (MathJax only): an expression that declares or
  // references labels, or numbers itself, waits for its place in the page
  // (its first equation number and the labels it refers to) from the
  // lazily loaded registry, and renders again whenever that changes.
  const numberingActive =
    USING_MATHJAX &&
    host !== null &&
    usesNumbering(source, display, MATH_NUMBERING);
  const [numbering, setNumbering] = useState<NumberingContext>();
  useEffect(() => {
    if (!numberingActive || !host) return;
    let cancelled = false;
    let unregister: (() => void) | undefined;
    import("../../shared/mathjax/numbering").then(({ registerEquation }) => {
      if (cancelled) return;
      unregister = registerEquation(host, source, display, setNumbering);
    });
    return () => {
      cancelled = true;
      unregister?.();
    };
  }, [numberingActive, host, source, display]);
  const numberingReady = !numberingActive || numbering !== undefined;

  // Both engines render asynchronously - MathJax's font loading is
  // inherently async, and KaTeX's synchronous renderToString is reached
  // only via dynamic import() so its module never ships in a
  // MathJax-configured build.
  // `start`/`end` follow the host's writing direction.
  const indent =
    display && (align === "start" || align === "end")
      ? (align === "start") === (direction(host) !== "rtl")
        ? "left"
        : "right"
      : undefined;

  useEffect(() => {
    if (!numberingReady) return;
    let cancelled = false;
    setState((previous) =>
      previous.status === "pending" ? previous : { status: "pending" },
    );
    renderMathToHtml(
      source,
      display,
      numberingActive ? numbering : undefined,
      indent,
    )
      .then(({ html, css, mathml, error }) => {
        if (cancelled) return;
        // css is only present for the MathJax path (adaptive stylesheet,
        // can't be adopted once statically like KaTeX's fixed CSS) - see
        // mathRenderer.ts's MathRenderResult.
        if (css !== null && ref.current) {
          adoptIntoShadowRoot(ref.current, updateSheet("mathjax", css));
        }
        setState({ status: "ready", html, mathml, error: error ?? null });
        // MathJax draws a syntax mistake as an inline error node rather than
        // throwing; report it the same way the thrown (KaTeX) errors are.
        if (error)
          dispatchHostEvent(container, "met-math-error", { message: error });
      })
      .catch((err) => {
        if (cancelled) return;
        // Wiki-authored LaTeX is untested until viewed - show exactly
        // what the engine objected to. Under MathJax this only fires for
        // a genuine engine/network failure, not an ordinary syntax
        // mistake (which renders its own inline error node instead).
        const message = err instanceof Error ? err.message : String(err);
        setState({ status: "error", message });
        dispatchHostEvent(container, "met-math-error", { message });
      });
    return () => {
      cancelled = true;
    };
  }, [
    source,
    display,
    numberingReady,
    numberingActive,
    numbering,
    container,
    indent,
  ]);

  const ready = state.status === "ready";
  // An expression holding a link (`\eqref`, `\ref`) keeps its visual layer
  // as the accessible one: the link must stay focusable, which a hidden
  // layer cannot be, and a MathML `href` is not a real link in browsers.
  // The MathML alternative would then read the same expression twice, so
  // it is left out.
  const hasLink = ready && /<a\s[^>]*\bhref=/i.test(state.html);
  const assistiveMathml = ready && !hasLink ? state.mathml : null;
  // Copy-as-LaTeX gives back what the author wrote (not the generated
  // \tag / environment wrapping).
  const copySource = display ? `\\[${tex}\\]` : `\\(${tex}\\)`;

  // Keeps the host itself copy-as-LaTeX aware: a selection made in the
  // surrounding light DOM clones only the <met-math> host (never its
  // shadow tree), so the source has to be on the host too.
  useEffect(() => {
    const host = container?.host;
    if (!host) return;
    if (ready) host.setAttribute("data-tex", copySource);
    else host.removeAttribute("data-tex");
  }, [container, ready, copySource]);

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
      // Lets a copied expression paste back as its real LaTeX source
      // rather than rendered glyphs - see shared/copyableMath.ts.
      data-tex={ready ? copySource : undefined}
      data-align={display && align ? align : undefined}
      data-error={ready && state.error ? "" : undefined}
    >
      {/* The visual glyphs carry no semantics - hidden from assistive
          technology in favour of the MathML alternative below. KaTeX
          mode has no separate alternative (its output embeds one). */}
      <span
        className="met-math__visual"
        aria-hidden={assistiveMathml ? "true" : undefined}
        // biome-ignore lint/security/noDangerouslySetInnerHtml: the engine's own generated markup, not user HTML - neither katex.renderToString nor MathJax's CHTML output ever emit <script> or event-handler attributes.
        dangerouslySetInnerHTML={{ __html: ready ? state.html : "" }}
      />
      {assistiveMathml ? (
        <span
          className="met-math__mml"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: serialized from MathJax's own MathML tree (text is entity-escaped by SerializedMmlVisitor); no HTML/script nodes are possible in that tree.
          dangerouslySetInnerHTML={{ __html: assistiveMathml }}
        />
      ) : null}
    </span>
  );
}
