// MathJax v4's "direct/modular" API (@mathjax/src), not the "combined
// component" bundles (tex-chtml.js etc.): those self-configure from a
// global `window.MathJax = {...}` set before a <script> tag loads them,
// which has no equivalent in a Vite-bundled, dynamic-import()-based setup,
// and don't expose the generated stylesheet as a plain string the way
// this project's Shadow DOM adoption needs. The direct API gives exactly
// that: adaptor.cssText(chtml.styleSheet(document)).
import { browserAdaptor } from "@mathjax/src/mjs/adaptors/browserAdaptor.js";
import { STATE } from "@mathjax/src/mjs/core/MathItem.js";
import { SerializedMmlVisitor } from "@mathjax/src/mjs/core/MmlTree/SerializedMmlVisitor.js";
import { RegisterHTMLHandler } from "@mathjax/src/mjs/handlers/html.js";
import { Label } from "@mathjax/src/mjs/input/tex/Tags.js";
import { TeX } from "@mathjax/src/mjs/input/tex.js";
import { mathjax } from "@mathjax/src/mjs/mathjax.js";
import { CHTML } from "@mathjax/src/mjs/output/chtml.js";
import { handleRetriesFor } from "@mathjax/src/mjs/util/Retries.js";
import {
  MATH_FONT,
  MATH_MACROS,
  MATH_NUMBERING,
  MATH_PACKAGES,
} from "../mathConfig";
import { dynamicFontLoader, loadMathFont } from "./fonts";
import { packagesUsedBy, registerPackages } from "./optionalPackages.mjs";
import { texOptions, UNDEFINED_ATTRIBUTE } from "./texSetup.mjs";

type Engine = {
  document: ReturnType<typeof mathjax.document>;
  adaptor: ReturnType<typeof browserAdaptor>;
  chtml: CHTML<HTMLElement, Text, Document>;
  tex: TeX<HTMLElement, Text, Document>;
  fontBase: string;
};

/** An equation label as the page numbering registry tracks it. */
export type EquationLabel = { tag: string; id: string };

/**
 * Page-wide numbering state for one render: the equation counter to start
 * from and every label on the page (so `\eqref` to another element, or a
 * forward reference, resolves).
 */
export type NumberingContext = {
  start: number;
  labels: Record<string, EquationLabel>;
};

let enginePromise: Promise<Engine> | null = null;

const mmlVisitor = new SerializedMmlVisitor();

/**
 * Lazily builds one shared MathDocument (+ TeX input, CHTML output, DOM
 * adaptor) for the whole page. MathJax's CHTML output is stateful and
 * adaptive - its stylesheet only contains rules for character/font
 * variants typeset so far, growing as more math renders anywhere on the
 * page. Sharing one instance across every `<met-math>` and caption makes
 * that growth cumulative instead of each starting from an incomplete
 * stylesheet.
 */
function ensureEngine(): Promise<Engine> {
  if (enginePromise) return enginePromise;
  enginePromise = (async () => {
    const font = await loadMathFont(MATH_FONT);
    // Without this MathJax cannot fetch any glyph outside the font's base
    // set and falls back to a system font with guessed metrics.
    mathjax.asyncLoad = dynamicFontLoader(MATH_FONT, font.FontClass);

    const adaptor = browserAdaptor();
    RegisterHTMLHandler(adaptor);

    // Packages, site macros, numbering and the macros neutralised for
    // safety all come from texSetup.mjs, shared with the build-time
    // pre-render so server MathML matches what the page renders.
    const tex = new TeX<HTMLElement, Text, Document>({
      ...texOptions({ macros: MATH_MACROS, numbering: MATH_NUMBERING }),
      // MathJax's own default inlineMath is `\(...\)` only, not `$...$` -
      // added here to keep existing captions working unchanged.
      // `$$...$$`/`\[...\]` are already MathJax's display-math defaults.
      inlineMath: [
        ["$", "$"],
        ["\\(", "\\)"],
      ],
      // formatError left at its default (renders a visible inline error
      // node rather than throwing), so one bad expression in a caption's
      // mixed prose+math can't take down the rest of it.
    });

    const chtml = new CHTML<HTMLElement, Text, Document>({
      fontData: font.FontClass,
      fontURL: font.fontURL,
      dynamicPrefix: font.dynamicPrefix,
      // Auto-scales math to match the surrounding text's ex-height -
      // pixel-perfect baseline alignment with no manual size tuning.
      matchFontHeight: true,
    });

    const document = mathjax.document(window.document, {
      InputJax: tex,
      OutputJax: chtml,
    });

    // Attaches the CHTML stylesheet to document.head once, up front, with
    // nothing typeset yet: renderTexToHtml's conversion never attaches the
    // stylesheet itself (unlike renderMathInScope's renderPromise()), so
    // adaptor.cssText() would read a still-detached node's null `.sheet`.
    document.updateDocument();

    return {
      document,
      adaptor,
      chtml,
      tex,
      fontBase: new URL("../../", `${font.fontURL}/`).href,
    };
  })().catch((error) => {
    enginePromise = null;
    throw error;
  });
  return enginePromise;
}

/** Cumulative CSS for whatever math has been typeset so far on the page. */
function currentCss(engine: Engine): string {
  return engine.adaptor.cssText(engine.chtml.styleSheet(engine.document));
}

let mhchemFont: Promise<void> | null = null;

/**
 * mhchem draws its arrows from a separate glyph set (Private Use Area
 * characters in the `-mhchem` variant) that no math font contains. Loaded
 * and registered with the CHTML output the first time a page uses
 * mhchem; its woff2 files are copied next to the main font's by
 * vite.config.ts.
 */
function ensureMhchemFont(engine: Engine): Promise<void> {
  mhchemFont ??= import(
    "@mathjax/mathjax-mhchem-font-extension/js/chtml.js"
  ).then(({ MathJaxMhchemFontExtension }) => {
    engine.chtml.addExtension({
      ...MathJaxMhchemFontExtension,
      fontURL: `${engine.fontBase}mathjax-mhchem/woff2`,
    } as Parameters<typeof engine.chtml.addExtension>[0]);
  });
  return mhchemFont;
}

/** Imports and registers the optional packages `source` uses. */
async function preparePackages(engine: Engine, source: string): Promise<void> {
  const names = packagesUsedBy(source, MATH_PACKAGES, MATH_MACROS);
  if (names.length === 0) return;
  await Promise.all([
    registerPackages(engine.tex, names),
    names.includes("mhchem") ? ensureMhchemFont(engine) : undefined,
  ]);
}

type Tags = {
  reset(offset?: number): void;
  allLabels: Record<string, Label>;
  allCounter: number;
};

function tagsOf(engine: Engine): Tags {
  return (engine.tex.parseOptions as unknown as { tags: Tags }).tags;
}

/**
 * Points the shared tag state at one element's place on the page: its
 * first equation number and every label known page-wide. Without a
 * context the counter restarts at 0 and no labels are known (captions,
 * pages without numbering).
 */
function prepareTags(engine: Engine, numbering?: NumberingContext): void {
  const tags = tagsOf(engine);
  tags.reset(numbering?.start ?? 0);
  for (const [key, label] of Object.entries(numbering?.labels ?? {})) {
    tags.allLabels[key] = new Label(label.tag, label.id);
  }
}

/** Labels the last conversion declared, and how many equations it numbered. */
function readTags(
  engine: Engine,
  start: number,
  known: Record<string, EquationLabel> | undefined,
): { labels: Record<string, EquationLabel>; count: number } {
  const tags = tagsOf(engine);
  const labels: Record<string, EquationLabel> = {};
  for (const [key, label] of Object.entries(tags.allLabels)) {
    const seeded = known?.[key];
    if (seeded && seeded.tag === label.tag && seeded.id === label.id) continue;
    labels[key] = { tag: label.tag, id: label.id };
  }
  return { labels, count: Math.max(0, tags.allCounter - start) };
}

type MathItem = {
  root: Parameters<typeof mmlVisitor.visitTree>[0];
  typesetRoot: HTMLElement | null;
  start: { node: unknown };
  setMetrics(em: number, ex: number, width: number, scale: number): void;
  convert(document: unknown, end?: number): void;
};

/** Display-equation placement other than MathJax's default centre. */
export type DisplayIndent = "left" | "right";

/**
 * Sets the MathML `indentalign` MathJax places a display equation by, on
 * the root and on a top-level table (a tagged equation or an `align`
 * environment is one; it resolves its own alignment and puts the tag
 * on the opposite side). CSS cannot do this: MathJax positions both
 * kinds itself, inside a box as wide as the line.
 */
function setIndentAlign(root: MathItem["root"], align: DisplayIndent): void {
  type Node = {
    attributes: { set(name: string, value: string): void };
    childNodes: Node[];
    isKind(kind: string): boolean;
    isInferred?: boolean;
  };
  const top = root as unknown as Node;
  top.attributes.set("indentalign", align);
  let children = top.childNodes;
  // The math node's single child is an inferred row around its content.
  if (children.length === 1 && children[0]?.isInferred) {
    children = children[0].childNodes;
  }
  if (children.length === 1 && children[0]?.isKind("mtable")) {
    children[0].attributes.set("indentalign", align);
  }
}

/**
 * Converts once, to `end`, inside MathJax's ready queue and retry loop (a
 * dynamic font chunk can interrupt typesetting and re-run the whole
 * conversion). The tag state is reset at the start of every attempt, so a
 * retry can't double-count equations or re-declare labels.
 */
async function convertItem(
  engine: Engine,
  tex: string,
  display: boolean,
  end: number,
  numbering: NumberingContext | undefined,
  indent?: DisplayIndent,
): Promise<{
  item: MathItem;
  tags: { labels: Record<string, EquationLabel>; count: number };
}> {
  const { document } = engine;
  const MathItemClass = (
    document.options as {
      MathItem: new (math: string, jax: unknown, display: boolean) => MathItem;
    }
  ).MathItem;
  return document.whenReady(() =>
    handleRetriesFor(async () => {
      prepareTags(engine, numbering);
      const item = new MathItemClass(tex, engine.tex, display);
      item.start.node = engine.adaptor.body(window.document);
      // MathDocument.convert()'s defaults (16px em, 8px ex, 80ex width).
      item.setMetrics(16, 8, 640, 1);
      document.clearPromises();
      if (indent && display && end > (STATE.COMPILED as number)) {
        item.convert(document, STATE.COMPILED as number);
        await document.actionPromises();
        setIndentAlign(item.root, indent);
      }
      item.convert(document, end);
      await document.actionPromises();
      document.clearPromises();
      // Read before leaving the document's queue: the next queued
      // conversion resets the shared tag state.
      return {
        item,
        tags: readTags(engine, numbering?.start ?? 0, numbering?.labels),
      };
    }),
  ) as Promise<{
    item: MathItem;
    tags: { labels: Record<string, EquationLabel>; count: number };
  }>;
}

export type TexRender = {
  html: string;
  css: string;
  mathml: string;
  error: string | null;
  /** Labels this expression declared (page numbering registry input). */
  labels: Record<string, EquationLabel>;
  /** Equation numbers this expression used up. */
  count: number;
};

/**
 * Renders one LaTeX expression to an HTML string, used by Math.tsx.
 * Returns the updated cumulative CSS alongside the HTML, plus the same
 * expression as serialized MathML (the screen-reader/crawler alternative
 * to the visual CHTML glyphs, which carry no semantics).
 *
 * One conversion serves both: the item's internal MathML tree (`root`) is
 * what CHTML typesets (`typesetRoot`), so TeX is parsed once and the tag
 * counter advances once.
 */
export async function renderTexToHtml(
  tex: string,
  display: boolean,
  numbering?: NumberingContext,
  indent?: DisplayIndent,
): Promise<TexRender> {
  const engine = await ensureEngine();
  await preparePackages(engine, tex);
  const { item, tags } = await convertItem(
    engine,
    tex,
    display,
    STATE.LAST as number,
    numbering,
    indent,
  );
  const mathml = mmlVisitor.visitTree(item.root);
  return {
    html: engine.adaptor.outerHTML(item.typesetRoot as HTMLElement),
    css: currentCss(engine),
    mathml,
    error: mathmlError(mathml),
    ...tags,
  };
}

/**
 * Parse-only pass for the page numbering registry: which labels `tex`
 * declares and how many equation numbers it uses, starting from `start`.
 * Stops after TeX -> MathML (no typesetting), so it is cheap.
 */
export async function scanTexNumbering(
  tex: string,
  display: boolean,
  start: number,
): Promise<{ labels: Record<string, EquationLabel>; count: number }> {
  const engine = await ensureEngine();
  await preparePackages(engine, tex);
  const { tags } = await convertItem(
    engine,
    tex,
    display,
    STATE.COMPILED as number,
    { start, labels: {} },
  );
  return tags;
}

/**
 * Typesets the eligible ranges supplied by the rich-text pipeline, used by
 * RichCaption.tsx for caption HTML mixing prose and math. Returns the
 * updated cumulative CSS, or `null` without touching `el` when
 * `isCurrent()` is false by the time the queued render runs.
 *
 * The options.elements/reset/renderPromise sequence
 * mirrors what MathJax's own combined bundles do internally for
 * `typesetPromise`, run by hand here so it targets this file's shared
 * document/CHTML instance. Wrapped in `document.whenReady()` rather than
 * mutating `options.elements` directly: that chains onto the document's
 * internal promise queue, serializing overlapping calls that share this
 * document so they can't race and clobber each other's target element.
 */
export async function renderMathInScope(
  el: HTMLElement,
  isCurrent: () => boolean,
  matches: {
    range: Range;
    source: string;
    original: string;
    eligible: () => boolean;
  }[],
  committed?: () => void,
): Promise<string | null> {
  const engine = await ensureEngine();
  await preparePackages(engine, matches.map((m) => m.source).join("\n"));
  let obsolete = false;
  await engine.document.whenReady(async () => {
    // Checked when this queued call actually runs, not when it was made:
    // the content may have been replaced while the engine loaded or an
    // earlier render held the queue.
    if (!isCurrent()) {
      obsolete = true;
      return;
    }
    // Caption math numbers on its own, from (1), and doesn't take part in
    // the page's equation numbering.
    prepareTags(engine);
    // Stage only approved expressions. Scanning the original root again
    // would reinterpret prices, excluded regions and stale content.
    const inputs = matches.map(({ source }) => {
      const input = document.createElement("span");
      input.textContent = source;
      return input;
    });
    engine.document.options.elements = inputs;
    engine.document.reset();
    try {
      await engine.document.renderPromise();
      if (!isCurrent()) {
        obsolete = true;
        return;
      }
      for (let i = matches.length - 1; i >= 0; i--) {
        const match = matches[i];
        const output = inputs[i]?.querySelector("mjx-container");
        if (
          !match ||
          !output ||
          !match.eligible() ||
          !el.contains(match.range.commonAncestorContainer) ||
          match.range.toString() !== match.original
        )
          continue;
        output.setAttribute("data-tex", match.source);
        match.range.deleteContents();
        // An inline (non-atomic) nowrap parent keeps following punctuation
        // attached to the atomic CHTML box without changing clipboard text.
        if (output.hasAttribute("display")) match.range.insertNode(output);
        else {
          const inline = document.createElement("span");
          inline.style.whiteSpace = "nowrap";
          inline.append(output);
          match.range.insertNode(inline);
        }
      }
      committed?.();
    } finally {
      // Output has moved into live ranges, so clearing by input subtree
      // would retain those DOM nodes in the shared document.
      engine.document.clear();
      engine.document.options.elements = [];
    }
  });
  return obsolete ? null : currentCss(engine);
}

/**
 * MathJax renders a TeX mistake as an `<merror>` node instead of throwing,
 * and an unknown control sequence as marked red text; pulls a message
 * out so callers can report it as an error. Null
 * when the expression is valid.
 */
export function mathmlError(mathml: string): string | null {
  if (mathml.includes("<merror")) {
    const message = /data-mjx-error="([^"]*)"/.exec(mathml)?.[1];
    return message ? unescapeAttribute(message) : "Invalid LaTeX";
  }
  const undefinedName = new RegExp(`${UNDEFINED_ATTRIBUTE}="([^"]*)"`).exec(
    mathml,
  )?.[1];
  return undefinedName
    ? `Undefined control sequence \\${unescapeAttribute(undefinedName)}`
    : null;
}

function unescapeAttribute(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}
