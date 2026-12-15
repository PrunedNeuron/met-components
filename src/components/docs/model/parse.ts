/**
 * Parses DokuWiki page source containing met-components into the shared
 * `DocDocument` model (see docNode.ts).
 *
 * This is a browser-side PORT of the grammar the DokuWiki plugin registers
 * (`dokuwiki-plugin/metcomponents/syntax/*.php`) plus a deliberately small,
 * explicitly enumerated subset of core DokuWiki block/inline syntax. It is
 * not the PHP parser and does not claim to be: the real plugin, running
 * inside DokuWiki's own lexer, is the authority, and the committed
 * differential fixtures (tests/fixtures/docs/) are what keep this port
 * honest. Where the port cannot be sure it reproduces DokuWiki exactly, it
 * keeps the original text verbatim as a `RawSegment` (never dropping it)
 * and says why, instead of guessing.
 *
 * Mirrored plugin behavior, each matching the cited PHP:
 * - Tag recognition: `<met|wc NAME ...>` with the quote-aware token
 *   (`TAG_TOKEN`), names case-sensitive and registry-only (syntax/*.php
 *   `connectTo()`).
 * - Mode choice per component from its contract's content model
 *   (`modeNameForAuthoring()`), including FigureGrid's legacy `images=`
 *   leaf form (`legacyLeafWhenAttributes`), Table's composed-vs-flow form
 *   (`composedWhenFirstChild`), and Figure's body-caption form
 *   (`syntax/figurecaption.php`, which takes priority and - exactly like
 *   the real plugin - claims the next `</met>` when no blank line or
 *   non-inline component intervenes).
 * - Container bodies only recognize modes some container nests
 *   (`nestableModes()`); everything else inside them is stray text.
 * - Rich bodies are the text up to the next `</met>` (`syntax/rich.php`).
 * - Cell (`phrasing`) bodies are inline-only (`syntax/cell.php`).
 */

import { parseAttrs, TAG_TOKEN } from "./attrs";
import {
  CONTAINER_NESTABLE_MODES,
  type ComponentInfo,
  componentInfo,
  INLINE_COMPONENT_NAMES,
  type SyntaxMode,
  syntaxModeOf,
} from "./contractIndex";
import type {
  Block,
  DocBody,
  DocDocument,
  DocList,
  DocNode,
  Inline,
  InlineFormat,
  ListItem,
  RawSegment,
  WikiTableCell,
  WikiTableRow,
} from "./docNode";
import rules from "./dokuwikiTextRules.json";

type DiagnosticSeverity = "error" | "warning" | "info";

export type Diagnostic = {
  severity: DiagnosticSeverity;
  message: string;
  /** Offsets into the ORIGINAL source string (end exclusive). */
  start?: number;
  end?: number;
};

export type ParseResult =
  | { ok: true; doc: DocDocument; diagnostics: Diagnostic[] }
  | { ok: false; diagnostics: Diagnostic[] };

/** 1-based line/column of an offset - for displaying diagnostics. */
export function lineColumn(
  source: string,
  offset: number,
): { line: number; column: number } {
  let line = 1;
  let last = -1;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source[i] === "\n") {
      line++;
      last = i;
    }
  }
  return { line, column: offset - last };
}

class ParseError extends Error {
  constructor(
    message: string,
    readonly start: number,
    readonly end: number,
  ) {
    super(message);
  }
}

const OPEN_TAG = new RegExp(
  `<(met|wc)\\s+([a-zA-Z][a-zA-Z0-9-]*)(?=[\\s>])${TAG_TOKEN}*>`,
  "y",
);

const CLOSE = "</met>";

type Tag = {
  prefix: "met" | "wc";
  name: string;
  attrsRaw: string;
  start: number;
  end: number;
};

/** Context-dependent recognition of an open tag at `pos`. */
function matchTag(src: string, pos: number): Tag | null {
  OPEN_TAG.lastIndex = pos;
  const m = OPEN_TAG.exec(src);
  if (!m?.[2]) return null;
  // PHP: `$inner = trim(preg_replace('/^<(?:met|wc)\s+/', '', ...))`,
  // then split once on whitespace into name / attribute string.
  const inner = m[0]
    .slice(0, -1)
    .replace(/^<(?:met|wc)\s+/, "")
    .trim();
  const split = inner.match(/^(\S+)(?:\s+([\s\S]*))?$/);
  return {
    prefix: m[1] === "wc" ? "wc" : "met",
    name: split?.[1] ?? m[2],
    attrsRaw: split?.[2] ?? "",
    start: pos,
    end: pos + m[0].length,
  };
}

// Built once per attribute / component instead of once per parsed tag.
const discriminatorPatterns = new Map<string, RegExp>();
const composedFirstChildPatterns = new Map<string, RegExp>();

function hasLegacyDiscriminator(
  info: ComponentInfo,
  attrsRaw: string,
): boolean {
  // `(?=TOKEN*\bATTR\s*=)` - the discriminator is detected inside the raw
  // tag text, exactly like the PHP lookahead (not via parsed attributes).
  return info.legacyLeafDiscriminators.some((attr) => {
    let pattern = discriminatorPatterns.get(attr);
    if (!pattern) {
      pattern = new RegExp(`^${TAG_TOKEN}*\\b${attr}\\s*=`);
      discriminatorPatterns.set(attr, pattern);
    }
    return pattern.test(` ${attrsRaw}`);
  });
}

/** The mode a recognized tag compiles through, or null when DokuWiki would not match it at all. */
function modeForTag(src: string, tag: Tag): SyntaxMode | null {
  const info = componentInfo(tag.name);
  if (!info) return null;
  const base = syntaxModeOf(info);
  if (base === "container" && hasLegacyDiscriminator(info, tag.attrsRaw)) {
    return "leaf";
  }
  if (base === "flow" && (info.composedWhenFirstChild?.length ?? 0) > 0) {
    let composed = composedFirstChildPatterns.get(tag.name);
    if (!composed) {
      const names = info.composedWhenFirstChild?.join("|") ?? "";
      // Sticky: tested right at the tag's end, without slicing the rest of
      // the document.
      composed = new RegExp(`\\s*<(?:met|wc)\\s+(?:${names})(?:\\s|>)`, "y");
      composedFirstChildPatterns.set(tag.name, composed);
    }
    composed.lastIndex = tag.end;
    if (composed.test(src)) return "container";
  }
  return base;
}

/**
 * `syntax/figurecaption.php`: `<met figure ...>BODY</met>` where BODY has
 * no blank line and no non-inline met tag. Returns the body span or null.
 */
const NOT_ANOTHER_COMPONENT = `(?!<(?:met|wc)\\s+(?!(?:${INLINE_COMPONENT_NAMES.join("|")})(?:\\s|>)))`;
const CAPTION_GUARD = `${NOT_ANOTHER_COMPONENT}(?!\\n[ \\t]*\\n)`;
const FIGURE_CAPTION_BODY = new RegExp(
  `(?:${CAPTION_GUARD}[\\s\\S])*?</met>`,
  "y",
);
// Inside a component: empty, or holding some text - a whitespace-only body
// would take the enclosing component's own `</met>` (figurecaption.php).
const NESTED_FIGURE_CAPTION_BODY = new RegExp(
  `(?:(?:${CAPTION_GUARD}\\s)*?${CAPTION_GUARD}(?!</met>)\\S(?:${CAPTION_GUARD}[\\s\\S])*?)?</met>`,
  "y",
);
function matchFigureCaption(
  src: string,
  tag: Tag,
  nested: boolean,
): number | null {
  if (tag.name !== "figure") return null;
  const pattern = nested ? NESTED_FIGURE_CAPTION_BODY : FIGURE_CAPTION_BODY;
  pattern.lastIndex = tag.end;
  const m = pattern.exec(src);
  return m ? tag.end + m[0].length : null;
}

// --- inline subset ---------------------------------------------------------

const FORMAT_MARKERS: { format: InlineFormat; open: string; close: string }[] =
  [
    { format: "strong", open: "**", close: "**" },
    { format: "emphasis", open: "//", close: "//" },
    { format: "underline", open: "__", close: "__" },
    { format: "monospace", open: "''", close: "''" },
    { format: "subscript", open: "<sub>", close: "</sub>" },
    { format: "superscript", open: "<sup>", close: "</sup>" },
    { format: "deleted", open: "<del>", close: "</del>" },
  ];

const SCHEMES = rules.schemes.join("|");
const EXTERNAL_LINK = new RegExp(
  `^\\[\\[\\s*((?:${SCHEMES}):\\/\\/[^|\\]]*?)\\s*(?:\\|([^\\]]*))?\\]\\]$`,
  "i",
);
// DokuWiki's externallink pattern: letters, digits and its "gunk" and
// punctuation characters, without trailing punctuation.
const BARE_LINK = new RegExp(
  `^(?:${SCHEMES}):\\/\\/[\\w/#~:.?+=&%@!\\-\\[\\]]+?(?=[.:?\\-;,]*(?:[^\\w/#~:.?+=&%@!\\-\\[\\]]|$))`,
  "iu",
);
const BARE_URL = new RegExp(`^(?:(?:${SCHEMES}):\\/\\/|www?\\.|ftp?\\.)`, "i");
const SMILEY_PATTERN = new RegExp(
  `^(?:${rules.smileys
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|")})(?=\\W|$)`,
);

/** Protected / unsupported spans: [opener regex at position, closer]. */
const OPAQUE_SPANS: { open: RegExp; close: string; reason: string }[] = [
  { open: /^\{\{/, close: "}}", reason: "media embed ({{...}})" },
  { open: /^\(\(/, close: "))", reason: "footnote ((...))" },
  { open: /^%%/, close: "%%", reason: "unformatted text (%%...%%)" },
  { open: /^<nowiki>/, close: "</nowiki>", reason: "<nowiki> block" },
  { open: /^<code[\s>]/, close: "</code>", reason: "<code> block" },
  { open: /^<file[\s>]/, close: "</file>", reason: "<file> block" },
  { open: /^<html>/i, close: "</html>", reason: "embedded HTML" },
  { open: /^<php>/i, close: "</php>", reason: "embedded PHP" },
];

const PLACEHOLDER_BASE = 0xe000;

type InlineParse =
  | { ok: true; inlines: Inline[] }
  | { ok: false; reason: string };

/**
 * Parses a run of inline source (text with `+i` placeholders standing
 * in for already-parsed inline met nodes) into Inline[]. Returns
 * `ok: false` whenever the run uses syntax this port does not reproduce
 * with certainty - the caller then keeps the original text as raw.
 */
function parseInlineRun(
  input: string,
  nodes: DocNode[],
  options: { allowFormatting: boolean },
): InlineParse {
  type Frame = { format: InlineFormat; close: string; children: Inline[] };
  const root: Inline[] = [];
  const stack: Frame[] = [];
  let buffer = "";
  const current = () => stack.at(-1)?.children ?? root;
  const flush = () => {
    if (buffer) current().push({ type: "text", text: buffer });
    buffer = "";
  };
  const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);

  let i = 0;
  while (i < input.length) {
    const rest = input.slice(i);
    const ch = input[i] as string;
    const code = ch.charCodeAt(0);

    if (code >= PLACEHOLDER_BASE && code < PLACEHOLDER_BASE + nodes.length) {
      flush();
      const n = nodes[code - PLACEHOLDER_BASE] as DocNode;
      current().push({ type: "component", node: n });
      i++;
      continue;
    }

    const prevIsWord = i > 0 && /\w/.test(input[i - 1] as string);
    const prevIsNonWord = i === 0 || /\W/.test(input[i - 1] as string);

    // Linebreak: `\\` + space/tab, or `\\` at end of line.
    if (rest.startsWith("\\\\") && /^\\\\(?:[ \t]|\n|$)/.test(rest)) {
      flush();
      current().push({ type: "linebreak" });
      i += /^\\\\[ \t]/.test(rest) ? 3 : 2;
      continue;
    }
    if (rest.startsWith("\\\\") && /^\\\\\w/.test(rest)) {
      return { ok: false, reason: "Windows share link (\\\\server\\...)" };
    }

    if (rest.startsWith("[[")) {
      const end = rest.indexOf("]]");
      if (end === -1) return { ok: false, reason: "unclosed [[ link" };
      const linkText = rest.slice(0, end + 2);
      const m = linkText.match(EXTERNAL_LINK);
      if (!m || linkText.includes("{{")) {
        return {
          ok: false,
          reason: "internal, interwiki or image link ([[...]])",
        };
      }
      flush();
      const href = m[1] as string;
      const label = m[2]?.trim();
      current().push(
        label !== undefined && label !== ""
          ? { type: "link", href, label }
          : { type: "link", href },
      );
      i += end + 2;
      continue;
    }

    for (const span of OPAQUE_SPANS) {
      if (span.open.test(rest)) {
        return { ok: false, reason: span.reason };
      }
    }

    const bare = prevIsWord ? null : BARE_LINK.exec(rest);
    if (bare) {
      // DokuWiki links a bare address itself (externallink mode), leaving
      // trailing punctuation as text.
      flush();
      current().push({ type: "link", href: bare[0], bare: true });
      i += bare[0].length;
      continue;
    }
    if (!prevIsWord && BARE_URL.test(rest)) {
      return {
        ok: false,
        reason: "bare URL - write external links as [[https://...|label]]",
      };
    }
    if (prevIsNonWord && SMILEY_PATTERN.test(rest)) {
      return { ok: false, reason: "DokuWiki smiley / FIXME marker" };
    }
    if (/^<[\w.%+-]+@[\w.-]+>/.test(rest)) {
      return { ok: false, reason: "e-mail link (<user@host>)" };
    }

    const marker = FORMAT_MARKERS.find(
      (f) => rest.startsWith(f.open) || rest.startsWith(f.close),
    );
    if (marker) {
      const top = stack.at(-1);
      const isOpenFormat = stack.some((f) => f.format === marker.format);
      if (top?.format === marker.format && rest.startsWith(marker.close)) {
        if (isSpace(input[i - 1])) {
          return {
            ok: false,
            reason: `"${marker.close}" closing after whitespace`,
          };
        }
        flush();
        stack.pop();
        current().push({
          type: "format",
          format: top.format,
          children: top.children,
        });
        i += marker.close.length;
        continue;
      }
      if (isOpenFormat) {
        return {
          ok: false,
          reason: `overlapping "${marker.open}" formatting`,
        };
      }
      if (rest.startsWith(marker.open)) {
        const next = input[i + marker.open.length];
        const opener = marker.open;
        const nextOk =
          !isSpace(next) &&
          // `**`/`//`/`__`/`''` must not be followed by their own char.
          !(opener.length === 2 && next === opener[0]);
        if (nextOk && options.allowFormatting) {
          flush();
          stack.push({
            format: marker.format,
            close: marker.close,
            children: [],
          });
          i += opener.length;
          continue;
        }
        if (nextOk) {
          return { ok: false, reason: "formatting inside this context" };
        }
        // Not a valid opener in either DokuWiki release: only safe as
        // literal text when it also cannot be read as an opener by the
        // older lexer (which only looks ahead for a later marker).
        if (input.indexOf(marker.close, i + opener.length) !== -1) {
          return {
            ok: false,
            reason: `ambiguous "${opener}" (DokuWiki releases disagree)`,
          };
        }
        buffer += opener;
        i += opener.length;
        continue;
      }
      // A closing-only marker (`</sub>` ...) with nothing open.
      return { ok: false, reason: `unmatched "${marker.close}"` };
    }

    buffer += ch;
    i++;
  }
  flush();
  if (stack.length > 0) {
    return {
      ok: false,
      reason: `unclosed "${(stack.at(-1) as Frame).close}" formatting`,
    };
  }
  return { ok: true, inlines: root };
}

// --- flow (block) parsing --------------------------------------------------

type ParagraphAcc = {
  start: number;
  end: number;
  text: string;
  nodes: DocNode[];
};

const HEADING = /^[ \t]*(={2,})([^\n]+?)(={2,})[ \t]*$/;
const LIST_LINE = /^( {2,}|\t+)([-*])(.*)$/;
const TABLE_LINE = /^[\^|]/;
const PREFORMATTED = /^( {2,}|\t)/;
const QUOTE_LINE = /^>/;
const HR_LINE = /^[ \t]*-{4,}[ \t]*$/;

class Parser {
  diagnostics: Diagnostic[] = [];
  constructor(
    /** Source with DokuWiki's own leading/trailing `\n` padding. */
    readonly src: string,
  ) {}

  /** Original-source offset (the padding newline shifts everything by one). */
  orig(offset: number): number {
    return Math.max(0, offset - 1);
  }

  warn(
    message: string,
    start: number,
    end: number,
    severity: DiagnosticSeverity = "warning",
  ) {
    this.diagnostics.push({
      severity,
      message,
      start: this.orig(start),
      end: this.orig(end),
    });
  }

  lineEnd(pos: number): number {
    const nl = this.src.indexOf("\n", pos);
    return nl === -1 ? this.src.length : nl;
  }

  raw(start: number, end: number, reason: string): RawSegment {
    return { type: "raw", text: this.src.slice(start, end), reason };
  }

  /**
   * Parses flow content (a page, or a `flow` component body) from `pos`.
   * With `closing`, stops at (and consumes) the first `</met>` that no
   * nested construct claims - the flow mode's exit pattern.
   */
  parseFlow(pos: number, closing: boolean): { blocks: Block[]; end: number } {
    const { src } = this;
    const blocks: Block[] = [];
    let para: ParagraphAcc | null = null;

    const flush = () => {
      if (!para) return;
      const p = para;
      para = null;
      if (p.text.trim() === "" && p.nodes.length === 0) return;
      const parsed = parseInlineRun(p.text.replace(/^\n+|\n+$/g, ""), p.nodes, {
        allowFormatting: true,
      });
      if (parsed.ok) {
        blocks.push({
          type: "paragraph",
          inlines: trimInlines(parsed.inlines),
        });
      } else {
        const raw = this.raw(p.start, p.end, parsed.reason);
        raw.text = raw.text.replace(/^\n+|\n+$/g, "");
        blocks.push(raw);
        this.warn(
          `Kept as DokuWiki-only text: ${parsed.reason}. It is preserved exactly, but the browser preview cannot reproduce its HTML.`,
          p.start,
          p.end,
          "info",
        );
      }
    };
    const paraAppend = (start: number, end: number, text: string) => {
      if (!para) para = { start, end, text: "", nodes: [] };
      para.text += text;
      para.end = end;
    };

    while (pos < src.length) {
      const atLineStart = pos === 0 || src[pos - 1] === "\n";
      if (atLineStart) {
        const lineEnd = this.lineEnd(pos);
        const line = src.slice(pos, lineEnd);
        const lineHasNewlineAfter = lineEnd < src.length;
        if (
          closing &&
          line.trimStart().startsWith(CLOSE) &&
          line.slice(0, line.indexOf(CLOSE)).trim() === ""
        ) {
          // fall through to the inline scanner, which handles `</met>`.
        } else if (/^[ \t]*$/.test(line)) {
          flush();
          pos = lineEnd + 1;
          continue;
        } else if (
          HEADING.test(line) &&
          lineHasNewlineAfter &&
          !line.includes(CLOSE)
        ) {
          flush();
          const m = line.match(HEADING) as RegExpMatchArray;
          const title = line
            .trim()
            .replace(/^=+|=+$/g, "")
            .trim();
          const level = Math.max(1, 7 - (m[1] as string).length);
          if (level > 5 || title === "" || /<(?:met|wc)\s/.test(line)) {
            blocks.push(this.raw(pos, lineEnd, "heading form"));
          } else {
            blocks.push({
              type: "heading",
              level: level as 1 | 2 | 3 | 4 | 5,
              text: title,
            });
          }
          pos = lineEnd + 1;
          continue;
        } else if (LIST_LINE.test(line)) {
          flush();
          pos = this.parseList(pos, blocks);
          continue;
        } else if (TABLE_LINE.test(line)) {
          flush();
          pos = this.parseWikiTable(pos, blocks);
          continue;
        } else if (
          PREFORMATTED.test(line) ||
          QUOTE_LINE.test(line) ||
          HR_LINE.test(line)
        ) {
          flush();
          let end = lineEnd;
          const kind = HR_LINE.test(line)
            ? "horizontal rule"
            : QUOTE_LINE.test(line)
              ? "quote block (> ...)"
              : "preformatted block (indented text)";
          // Consume consecutive lines of the same kind.
          while (end < src.length) {
            const nextEnd = this.lineEnd(end + 1);
            const next = src.slice(end + 1, nextEnd);
            const same = kind.startsWith("pre")
              ? PREFORMATTED.test(next) && !LIST_LINE.test(next)
              : kind.startsWith("quote")
                ? QUOTE_LINE.test(next)
                : false;
            if (!same) break;
            end = nextEnd;
          }
          blocks.push(this.raw(pos, end, kind));
          this.warn(`Kept as DokuWiki-only text: ${kind}.`, pos, end, "info");
          pos = end + 1;
          continue;
        }
      }

      // Scan the rest of this line (tags may span lines) for events.
      const lineEnd = this.lineEnd(pos);
      let i = pos;
      let handled = false;
      while (i < lineEnd || (i === lineEnd && i < src.length)) {
        if (i === lineEnd) {
          // End of line inside a paragraph.
          paraAppend(pos, i + 1, `${src.slice(pos, i)}\n`);
          pos = i + 1;
          handled = true;
          break;
        }
        const rest = src.slice(i, i + 12);
        if (closing && src.startsWith(CLOSE, i)) {
          if (i > pos) paraAppend(pos, i, src.slice(pos, i));
          flush();
          return { blocks, end: i + CLOSE.length };
        }
        // Opaque spans swallow met tags (DokuWiki protected modes / links).
        const opaque = this.opaqueSpanEnd(i);
        if (opaque !== null) {
          i = opaque;
          continue;
        }
        if (rest.startsWith("<met") || rest.startsWith("<wc")) {
          const tag = matchTag(src, i);
          if (tag) {
            const parsedNode = this.parseComponentAt(tag, "flow", closing);
            if (parsedNode) {
              if (i > pos) paraAppend(pos, i, src.slice(pos, i));
              const { node, end, inline } = parsedNode;
              if (inline) {
                if (!para) para = { start: i, end, text: "", nodes: [] };
                const acc = para as ParagraphAcc;
                acc.text += String.fromCharCode(
                  PLACEHOLDER_BASE + acc.nodes.length,
                );
                acc.nodes.push(node);
                acc.end = end;
              } else {
                flush();
                blocks.push({ type: "component", node });
              }
              pos = end;
              i = end;
              handled = true;
              break;
            }
          }
          if (/^<(?:met|wc)\s/.test(rest)) {
            const nameMatch = src.slice(i).match(/^<(?:met|wc)\s+([^\s>]*)/);
            this.warn(
              componentInfo(nameMatch?.[1] ?? "")
                ? `This <met ${nameMatch?.[1]}> tag is not recognized here, so DokuWiki shows it as literal text.`
                : `Unknown component "${nameMatch?.[1] ?? ""}" - DokuWiki shows unrecognized tags as literal text.`,
              i,
              i + (nameMatch?.[0].length ?? 4),
              "error",
            );
          }
        }
        i++;
      }
      if (!handled) {
        if (i > pos) paraAppend(pos, i, src.slice(pos, i));
        pos = i;
        if (pos >= src.length) break;
      }
    }
    flush();
    if (closing) {
      throw new ParseError(
        "Missing closing </met> - every container, flow and cell component needs one.",
        src.length - 1,
        src.length,
      );
    }
    return { blocks, end: pos };
  }

  /** End offset of a protected/opaque span starting at `i`, if any. */
  opaqueSpanEnd(i: number): number | null {
    const rest = this.src.slice(i, i + 12);
    if (rest.startsWith("[[")) {
      const end = this.src.indexOf("]]", i + 2);
      return end === -1 ? null : end + 2;
    }
    for (const span of OPAQUE_SPANS) {
      if (span.open.test(rest)) {
        const end = this.src.indexOf(span.close, i + 2);
        return end === -1 ? this.src.length : end + span.close.length;
      }
    }
    return null;
  }

  parseList(pos: number, blocks: Block[]): number {
    const { src } = this;
    const start = pos;
    type Entry = {
      level: number;
      ordered: boolean;
      text: string;
      lineStart: number;
      lineEnd: number;
    };
    const entries: Entry[] = [];
    while (pos < src.length) {
      const lineEnd = this.lineEnd(pos);
      const line = src.slice(pos, lineEnd);
      const m = line.match(LIST_LINE);
      if (!m) break;
      const indent = (m[1] as string).replaceAll("\t", "  ");
      entries.push({
        level: Math.floor(indent.length / 2),
        ordered: m[2] === "-",
        text: m[3] as string,
        lineStart: pos,
        lineEnd,
      });
      pos = lineEnd + 1;
    }
    const end = (entries.at(-1) as Entry).lineEnd;
    const unsupported = (reason: string) => {
      blocks.push(this.raw(start, end, reason));
      this.warn(`Kept as DokuWiki-only text: ${reason}.`, start, end, "info");
      return end + 1;
    };
    // Supported: first item at level 1, each step deeper by exactly one,
    // one list type per nested level, inline-only item content. A type
    // change at the top level starts a new list (DokuWiki closes the
    // `<ul>` and opens an `<ol>`).
    if ((entries[0] as Entry).level !== 1)
      return unsupported("list indentation");
    const lists: DocList[] = [];
    let root: DocList = { ordered: (entries[0] as Entry).ordered, items: [] };
    lists.push(root);
    const path: DocList[] = [root];
    for (const entry of entries) {
      if (entry.level > path.length + 1)
        return unsupported("list indentation jump");
      if (
        /<(?:met|wc)\s+(?!(?:math|cite|xref)[\s>])/.test(entry.text) ||
        entry.text.includes(CLOSE)
      ) {
        return unsupported("block component inside a list item");
      }
      while (path.length > entry.level) path.pop();
      if (entry.level === 1 && root.ordered !== entry.ordered) {
        root = { ordered: entry.ordered, items: [] };
        lists.push(root);
        path.length = 0;
        path.push(root);
      }
      if (path.length < entry.level) {
        const parentList = path.at(-1) as DocList;
        const parentItem = parentList.items.at(-1);
        if (!parentItem || parentItem.children)
          return unsupported("list indentation");
        parentItem.children = { ordered: entry.ordered, items: [] };
        path.push(parentItem.children);
      }
      const list = path.at(-1) as DocList;
      if (list.ordered !== entry.ordered)
        return unsupported("mixed list types in a nested list");
      const inline = this.parseInlineSource(
        entry.lineStart + (entry.lineEnd - entry.lineStart - entry.text.length),
        entry.lineEnd,
      );
      if (!inline.ok) return unsupported(inline.reason);
      list.items.push({
        inlines: trimInlines(inline.inlines),
      } satisfies ListItem);
    }
    for (const list of lists) blocks.push({ type: "list", list });
    return end + 1;
  }

  parseWikiTable(pos: number, blocks: Block[]): number {
    const { src } = this;
    const start = pos;
    const rows: WikiTableRow[] = [];
    let end = pos;
    let failure: string | null = null;
    while (pos < src.length) {
      const lineEnd = this.lineEnd(pos);
      const line = src.slice(pos, lineEnd);
      if (!TABLE_LINE.test(line)) break;
      end = lineEnd;
      if (!failure) {
        const row = this.parseTableRow(pos, lineEnd);
        if (typeof row === "string") failure = row;
        else rows.push(row);
      }
      pos = lineEnd + 1;
    }
    if (failure) {
      blocks.push(this.raw(start, end, failure));
      this.warn(`Kept as DokuWiki-only text: ${failure}.`, start, end, "info");
    } else {
      blocks.push({ type: "wikiTable", rows });
    }
    return end + 1;
  }

  parseTableRow(lineStart: number, lineEnd: number): WikiTableRow | string {
    const { src } = this;
    const cells: WikiTableCell[] = [];
    let i = lineStart;
    let header = src[i] === "^";
    i++;
    let cellStart = i;
    let lastDelimiter: "^" | "|" = header ? "^" : "|";
    while (i <= lineEnd) {
      if (i < lineEnd) {
        const opaque = this.opaqueSpanEnd(i);
        if (opaque !== null) {
          if (opaque > lineEnd) return "multi-line construct inside a table";
          i = opaque;
          continue;
        }
        if (src.startsWith("<met", i) || src.startsWith("<wc", i)) {
          const tag = matchTag(src, i);
          if (tag && tag.end <= lineEnd) {
            i = tag.end;
            continue;
          }
        }
      }
      const ch = src[i];
      if (i === lineEnd || ch === "^" || ch === "|") {
        if (i === lineEnd) {
          if (src.slice(cellStart, lineEnd).trim() !== "") {
            return "table row without a closing | or ^";
          }
          break;
        }
        const content = src.slice(cellStart, i);
        const cell = this.parseTableCell(content, cellStart, header);
        if (typeof cell === "string") return cell;
        cells.push(cell);
        header = ch === "^";
        lastDelimiter = ch === "^" ? "^" : "|";
        i++;
        cellStart = i;
        continue;
      }
      i++;
    }
    return { cells, end: lastDelimiter };
  }

  parseTableCell(
    content: string,
    offset: number,
    header: boolean,
  ): WikiTableCell | string {
    if (content === "") {
      return {
        header,
        inlines: [],
        padLeft: 0,
        padRight: 0,
        colspanContinuation: true,
      };
    }
    if (/^[\t ]*:::[\t ]*$/.test(content)) {
      return {
        header,
        inlines: [],
        padLeft: 0,
        padRight: 0,
        rowspanContinuation: true,
      };
    }
    if (content.includes("\t")) return "tab-aligned table cell";
    const padLeft = (content.match(/^ */) as RegExpMatchArray)[0].length;
    const padRight =
      content.trim() === ""
        ? 0
        : (content.match(/ *$/) as RegExpMatchArray)[0].length;
    const inner = this.parseInlineSource(
      offset + padLeft,
      offset + content.length - padRight,
    );
    if (!inner.ok) return inner.reason;
    for (const n of inner.inlines) {
      if (
        n.type === "component" &&
        syntaxModeOf(componentInfo(n.node.name) as ComponentInfo) !== "inline"
      ) {
        return "block component inside a table cell";
      }
    }
    return { header, inlines: inner.inlines, padLeft, padRight };
  }

  /**
   * Inline-parses `src[start, end)`, resolving inline met tags. A block
   * leaf tag (`<met figure>`) is not inline content: a composed table cell
   * (syntax/cell.php) only enters the inline mode, so DokuWiki prints the
   * tag as literal text there (`leaf: "text"`); in list items and legacy
   * table cells DokuWiki renders a block figure that breaks the
   * surrounding markup, which this port reports as unsupported. Both are
   * pinned by the leaf-in-* docs fixtures.
   */
  parseInlineSource(
    start: number,
    end: number,
    leaf: "text" | "unsupported" = "unsupported",
  ): InlineParse {
    const { src } = this;
    let text = "";
    const nodes: DocNode[] = [];
    let i = start;
    while (i < end) {
      if (src.startsWith("<met", i) || src.startsWith("<wc", i)) {
        const tag = matchTag(src, i);
        if (tag && tag.end <= end) {
          const mode = modeForTag(src, tag);
          if (mode === "inline") {
            text += String.fromCharCode(PLACEHOLDER_BASE + nodes.length);
            nodes.push(this.leafNode(tag));
            i = tag.end;
            continue;
          }
          if (mode !== "leaf" || leaf === "unsupported") {
            return { ok: false, reason: "block component in inline content" };
          }
          // Literal text: fall through and copy the tag character by character.
        }
      }
      text += src[i];
      i++;
    }
    return parseInlineRun(text, nodes, { allowFormatting: true });
  }

  leafNode(tag: Tag): DocNode {
    const n: DocNode = {
      type: "node",
      name: tag.name,
      attrs: parseAttrs(tag.attrsRaw),
    };
    if (tag.prefix === "wc") n.prefix = "wc";
    return n;
  }

  /**
   * Parses the component whose open tag is `tag`, as recognized in the
   * given context. Returns null when DokuWiki would not match this tag in
   * this context at all (it then stays literal text).
   */
  parseComponentAt(
    tag: Tag,
    context: "flow" | "container" | "cell",
    nested = true,
  ): { node: DocNode; end: number; inline: boolean } | null {
    const { src } = this;
    const info = componentInfo(tag.name);
    if (!info) return null;
    let mode = modeForTag(src, tag);
    if (!mode) return null;

    // Figure's body-caption form has priority (sort 157 < 158), in flow and
    // in a container that allows figures (nestableModesFor()).
    if (context !== "cell" && tag.name === "figure") {
      const captionEnd = matchFigureCaption(src, tag, nested);
      if (captionEnd !== null) {
        const body = src.slice(tag.end, captionEnd - CLOSE.length);
        const n = this.leafNode(tag);
        n.body = { type: "caption", text: body.trim() };
        return { node: n, end: captionEnd, inline: false };
      }
    }

    if (context === "container" && !CONTAINER_NESTABLE_MODES.has(mode))
      return null;
    if (context === "cell" && mode !== "inline") return null;

    switch (mode) {
      case "leaf":
      case "inline":
        return {
          node: this.leafNode(tag),
          end: tag.end,
          inline: mode === "inline",
        };
      case "rich": {
        const close = src.indexOf(CLOSE, tag.end);
        if (close === -1) return null;
        const n = this.leafNode(tag);
        n.body = { type: "rich", text: src.slice(tag.end, close).trim() };
        return { node: n, end: close + CLOSE.length, inline: false };
      }
      case "container": {
        const { children, end } = this.parseContainerBody(tag.end, tag);
        const n = this.leafNode(tag);
        n.body = { type: "components", children };
        return { node: n, end, inline: false };
      }
      case "flow": {
        const { blocks, end } = this.parseFlow(tag.end, true);
        const n = this.leafNode(tag);
        n.body = { type: "flow", blocks };
        return { node: n, end, inline: false };
      }
      case "cell": {
        const close = this.findCellClose(tag.end);
        const n = this.leafNode(tag);
        const inline = this.parseInlineSource(tag.end, close, "text");
        let body: DocBody;
        if (inline.ok) {
          body = { type: "phrasing", inlines: trimInlines(inline.inlines) };
        } else {
          const raw = this.raw(tag.end, close, inline.reason);
          raw.text = raw.text.trim();
          body = { type: "phrasing", inlines: [raw] };
          this.warn(
            `Kept as DokuWiki-only text: ${inline.reason}.`,
            tag.end,
            close,
            "info",
          );
        }
        n.body = body;
        void mode;
        return { node: n, end: close + CLOSE.length, inline: false };
      }
    }
    mode = null;
    return null;
  }

  /** The `</met>` that closes a cell: the first one not inside an inline construct. */
  findCellClose(pos: number): number {
    const { src } = this;
    let i = pos;
    while (i < src.length) {
      if (src.startsWith(CLOSE, i)) return i;
      const opaque = this.opaqueSpanEnd(i);
      if (opaque !== null) {
        i = opaque;
        continue;
      }
      i++;
    }
    throw new ParseError(
      "Missing closing </met> for a table-cell.",
      pos,
      src.length,
    );
  }

  parseContainerBody(
    pos: number,
    tag: Tag,
  ): { children: (DocNode | RawSegment)[]; end: number } {
    const { src } = this;
    const children: (DocNode | RawSegment)[] = [];
    let strayStart = pos;
    const pushStray = (end: number) => {
      const text = src.slice(strayStart, end);
      if (text.trim() !== "") {
        const raw = this.raw(
          strayStart,
          end,
          "text directly inside a container",
        );
        raw.text = text.trim();
        children.push(raw);
        // A bibliography ingests its lists (compile.ts bibliographyLists()).
        const ingested =
          tag.name === "bibliography" &&
          (parseAttrs(tag.attrsRaw).ingest ?? "auto").trim().toLowerCase() !==
            "off" &&
          text
            .split("\n")
            .every((line) => line.trim() === "" || LIST_LINE.test(line));
        if (!ingested)
          this.warn(
            `Text directly inside <met ${tag.name}> is ignored by DokuWiki - only nested components are allowed here.`,
            strayStart,
            end,
          );
      }
    };
    let i = pos;
    while (i < src.length) {
      if (src.startsWith(CLOSE, i)) {
        pushStray(i);
        return { children, end: i + CLOSE.length };
      }
      if (src.startsWith("<met", i) || src.startsWith("<wc", i)) {
        const childTag = matchTag(src, i);
        if (childTag) {
          const parsed = this.parseComponentAt(childTag, "container");
          if (parsed) {
            pushStray(i);
            children.push(parsed.node);
            i = parsed.end;
            strayStart = i;
            continue;
          }
        }
      }
      i++;
    }
    throw new ParseError(
      `Missing closing </met> for <met ${tag.name}>.`,
      tag.start,
      tag.end,
    );
  }
}

function trimInlines(inlines: Inline[]): Inline[] {
  const out = inlines.slice();
  const first = out[0];
  if (first?.type === "text") {
    const t = first.text.replace(/^\s+/, "");
    if (t === "") out.shift();
    else out[0] = { type: "text", text: t };
  }
  const last = out.at(-1);
  if (last?.type === "text") {
    const t = last.text.replace(/\s+$/, "");
    if (t === "") out.pop();
    else out[out.length - 1] = { type: "text", text: t };
  }
  return out;
}

/**
 * Parses DokuWiki source into the shared model. Never throws: structural
 * errors (an unclosed container, an empty document) are returned as
 * `ok: false` with positioned diagnostics, so callers can keep their last
 * valid state.
 */
export function parseDokuWiki(source: string): ParseResult {
  const normalized = source.replaceAll("\r\n", "\n");
  if (normalized.trim() === "") {
    return {
      ok: false,
      diagnostics: [
        {
          severity: "error",
          message: "Nothing to render yet - start typing a <met ...> tag.",
        },
      ],
    };
  }
  const parser = new Parser(`\n${normalized}\n`);
  try {
    const { blocks } = parser.parseFlow(1, false);
    const errors = parser.diagnostics.filter((d) => d.severity === "error");
    if (errors.length > 0) {
      return { ok: false, diagnostics: parser.diagnostics };
    }
    return { ok: true, doc: { blocks }, diagnostics: parser.diagnostics };
  } catch (err) {
    if (err instanceof ParseError) {
      return {
        ok: false,
        diagnostics: [
          ...parser.diagnostics,
          {
            severity: "error",
            message: err.message,
            start: parser.orig(err.start),
            end: parser.orig(err.end),
          },
        ],
      };
    }
    throw err;
  }
}
