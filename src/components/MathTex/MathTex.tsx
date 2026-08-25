import katex from "katex";
import { useMemo } from "react";
import { getKatexCss } from "../../shared/katexStyles";
import styles from "./MathTex.css?inline";

export type MathProps = {
  tex: string;
  display?: boolean;
};

export function MathTex({ tex, display = false }: MathProps) {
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
      <style>{getKatexCss()}</style>
      <style>{styles}</style>
      {result.error ? (
        <span className="dw-math__error" role="alert">
          LaTeX error: {result.error}
        </span>
      ) : (
        <span
          className={`dw-math${display ? " dw-math--display" : ""}`}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: KaTeX's own generated markup, not user HTML - katex.renderToString never emits <script> or event-handler attributes, and throwOnError:true above already rejected anything it couldn't parse as math.
          dangerouslySetInnerHTML={{ __html: result.html ?? "" }}
        />
      )}
    </>
  );
}
