import type { ReactNode } from "react";
import generatedTokensCss from "../../../shared/generated-tokens.css?raw";

/**
 * Makes the generated design tokens (src/shared/generated-tokens.css)
 * available to the content inside it - for the Foundations page, which
 * visualises the tokens themselves. Scoped to this wrapper on purpose: a
 * real DokuWiki page has no global `--met-*` tokens (each component carries
 * its own inside its Shadow DOM), so the Storybook preview must not define
 * them globally either.
 */
export function TokenScope({ children }: { children: ReactNode }) {
  return (
    <div className="mcb-token-scope">
      <style>
        {generatedTokensCss.replaceAll(":host", ".mcb-token-scope")}
      </style>
      {children}
    </div>
  );
}
