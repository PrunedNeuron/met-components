/**
 * The one function every builder, example and story uses to turn the
 * shared model into its three code views plus the AST the live preview
 * mounts - so the DokuWiki, HTML and React tabs and the preview can never
 * be generated from different states.
 */

import { type CompileResult, compile } from "./compile";
import type { DocDocument } from "./docNode";
import { printHtml } from "./hast";
import { type Diagnostic, parseDokuWiki } from "./parse";
import { printDokuWiki } from "./printDokuWiki";
import { printJsx } from "./printJsx";

export type DocOutputs = {
  dokuwiki: string;
  /** Null when the content is DokuWiki-only (see `compiled.unsupported`). */
  html: string | null;
  react: string | null;
  compiled: CompileResult;
  diagnostics: Diagnostic[];
};

/**
 * Whether the DokuWiki text printed for `doc` really means `doc` - a text
 * control can hold characters that DokuWiki would read as markup (`**`,
 * `[[`, a smiley, ...). Re-parsing the printed source and comparing is
 * the exact test, rather than a list of characters to forbid.
 */
function expressibilityProblems(
  doc: DocDocument,
  source: string,
): Diagnostic[] {
  const reparsed = parseDokuWiki(source);
  if (!reparsed.ok) {
    return reparsed.diagnostics
      .filter((d) => d.severity === "error")
      .map((d) => ({
        severity: "error" as const,
        message: `The generated DokuWiki markup does not parse back: ${d.message}`,
      }));
  }
  if (JSON.stringify(reparsed.doc) !== JSON.stringify(doc)) {
    return [
      {
        severity: "error",
        message:
          "Some text contains DokuWiki markup characters that change its meaning when written as wiki source (for example ** or [[ in a plain text field). Edit it in DokuWiki source mode, or remove the markup characters.",
      },
    ];
  }
  return [];
}

export function renderDocument(
  doc: DocDocument,
  options: { componentName?: string; checkExpressible?: boolean } = {},
): DocOutputs {
  const printed = printDokuWiki(doc);
  const compiled = compile(doc);
  const diagnostics: Diagnostic[] = [
    ...printed.issues.map((i) => ({
      severity: "error" as const,
      message: i.message,
    })),
    ...compiled.diagnostics,
  ];
  if (options.checkExpressible !== false) {
    diagnostics.push(...expressibilityProblems(doc, printed.code));
  }
  const supported = compiled.unsupported.length === 0;
  const jsx = supported
    ? printJsx(compiled.nodes, options.componentName)
    : null;
  if (jsx) {
    diagnostics.push(
      ...jsx.warnings.map((message) => ({
        severity: "warning" as const,
        message,
      })),
    );
  }
  return {
    dokuwiki: printed.code,
    html: supported ? printHtml(compiled.nodes) : null,
    react: jsx?.code ?? null,
    compiled,
    diagnostics,
  };
}

/** Parses DokuWiki source and renders it; `doc` is undefined on a parse failure. */
export function renderSource(
  source: string,
  options: { componentName?: string } = {},
):
  | (DocOutputs & { doc: DocDocument })
  | { doc: undefined; diagnostics: Diagnostic[] } {
  const parsed = parseDokuWiki(source);
  if (!parsed.ok) return { doc: undefined, diagnostics: parsed.diagnostics };
  const outputs = renderDocument(parsed.doc, {
    ...options,
    checkExpressible: false,
  });
  return {
    ...outputs,
    doc: parsed.doc,
    diagnostics: [...parsed.diagnostics, ...outputs.diagnostics],
  };
}
