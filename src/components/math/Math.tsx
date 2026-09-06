import katex from "katex";
import { useMemo } from "react";

export type MathProps = {
  tex: string;
  display?: boolean;
};

// The component is named Math (not MathTex/MathComponent) specifically so
// its internal name matches its public tag, <met-math>, rather than
// exposing the KaTeX implementation detail (see PROJECT_PLAN.md §5 Phase
// 1: "Math is the API, KaTeX is the implementation"). Safe in practice:
// this file never uses the global Math object, and consumers always
// import this as a named `{ Math }` import (Math.element.ts,
// Math.test.tsx), never alongside a bare reference to the global in the
// same scope.
// biome-ignore lint/suspicious/noShadowRestrictedNames: deliberate, see comment above.
export function Math({ tex, display = false }: MathProps) {
  const result = useMemo(() => {
    try {
      return {
        html: katex.renderToString(tex, {
          displayMode: display,
          throwOnError: true,
        }),
        error: null as string | null,
      };
    } catch (err) {
      // Wiki-authored LaTeX is hand-typed and untested until the page is
      // actually viewed - showing exactly what KaTeX objected to is far
      // more useful to whoever's editing than a blank space or a crash.
      const message = err instanceof Error ? err.message : String(err);
      return { html: null as string | null, error: message };
    }
  }, [tex, display]);

  return (
    <>
      {result.error ? (
        <span className="met-math__error" role="alert">
          LaTeX error: {result.error}
        </span>
      ) : (
        <span
          className={`met-math${display ? " met-math--display" : ""}`}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: KaTeX's own generated markup, not user HTML - katex.renderToString never emits <script> or event-handler attributes, and throwOnError:true above already rejected anything it couldn't parse as math.
          dangerouslySetInnerHTML={{ __html: result.html ?? "" }}
        />
      )}
    </>
  );
}
