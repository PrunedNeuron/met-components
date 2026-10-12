/**
 * Prints the shared docs model back to canonical DokuWiki source - the
 * "DokuWiki" tab of every builder and example, and the inverse of
 * parse.ts (`parse(print(doc))` reproduces `doc`; see the round-trip
 * tests).
 *
 * Canonical layout (exact text is NOT preserved - source-edit mode shows
 * the reader's own text verbatim until a control is changed):
 * - a tag with one or two attributes stays on one line; more attributes
 *   go one per line, indented;
 * - container children are indented two spaces per nesting level;
 * - flow content is written at column 0 (indentation is significant in
 *   DokuWiki: two leading spaces would turn a paragraph into a
 *   preformatted block), separated by blank lines;
 * - raw segments are emitted byte for byte.
 */

import { formatWikiAttr } from "./attrs";
import { componentInfo, syntaxModeOf } from "./contractIndex";
import type {
  Block,
  DocDocument,
  DocList,
  DocNode,
  Inline,
  WikiTableRow,
} from "./docNode";

export type PrintIssue = { message: string };

const FORMAT_DELIMS: Record<string, [string, string]> = {
  strong: ["**", "**"],
  emphasis: ["//", "//"],
  underline: ["__", "__"],
  monospace: ["''", "''"],
  subscript: ["<sub>", "</sub>"],
  superscript: ["<sup>", "</sup>"],
  deleted: ["<del>", "</del>"],
};

class Printer {
  issues: PrintIssue[] = [];

  openTag(node: DocNode, indent: string): string {
    const prefix = node.prefix ?? "met";
    const parts = Object.entries(node.attrs).map(([name, value]) => {
      const info = componentInfo(node.name);
      const kind = info?.byAttribute.get(name)?.entry.kind;
      if (kind === "boolean" && value === "true") return name;
      const { text, problem } = formatWikiAttr(name, value);
      if (problem) this.issues.push({ message: problem.message });
      return text;
    });
    if (parts.length === 0) return `<${prefix} ${node.name}>`;
    const oneLine = `<${prefix} ${node.name} ${parts.join(" ")}>`;
    const multiLineValue = parts.some((p) => p.includes("\n"));
    // Short tags stay on one line; longer ones get one attribute per line.
    if (indent.length + oneLine.length <= 90 && !multiLineValue) {
      return oneLine;
    }
    return `<${prefix} ${node.name}\n${parts.map((p) => `${indent}    ${p}`).join("\n")}>`;
  }

  /** A node, with `indent` used for container-child indentation. */
  node(node: DocNode, indent: string): string {
    const open = this.openTag(node, indent);
    const body = node.body;
    if (!body) return open;
    switch (body.type) {
      case "caption":
        return `${open}${body.text}</met>`;
      case "rich": {
        const text = body.text;
        if (text === "") return `${open}</met>`;
        if (!text.includes("\n") && text.length <= 60)
          return `${open}${text}</met>`;
        // Only the first line is indented - the body text itself is kept
        // exactly (rich.php trims just its outer whitespace).
        return `${open}\n${indent}  ${text}\n${indent}</met>`;
      }
      case "phrasing": {
        const text = this.inlines(body.inlines);
        return `${open}${text}</met>`;
      }
      case "components": {
        if (body.children.length === 0) return `${open}\n${indent}</met>`;
        const inner = body.children
          .map((child) =>
            child.type === "raw"
              ? `${indent}  ${child.text}`
              : `${indent}  ${this.node(child, `${indent}  `)}`,
          )
          .join("\n");
        return `${open}\n${inner}\n${indent}</met>`;
      }
      case "flow": {
        const inner = this.blocks(body.blocks);
        if (inner === "") return `${open}\n${indent}</met>`;
        // A body-less figure right before `</met>` would be read by
        // syntax/figurecaption.php as `<met figure ...>BODY</met>`, claiming
        // this container's own close - a blank line is the one thing that
        // pattern never crosses.
        const gap = endsWithBareFigure(body.blocks) ? "\n\n" : "\n";
        return `${open}\n${inner}${gap}${indent}</met>`;
      }
    }
  }

  blocks(blocks: Block[]): string {
    // Blocks are always separated by a blank line: it ends a paragraph, and
    // it is the one separator syntax/figurecaption.php's body pattern can
    // never cross (so a body-less figure never claims a later `</met>`).
    return blocks.map((block) => this.block(block)).join("\n\n");
  }

  block(block: Block): string {
    switch (block.type) {
      case "raw":
        return block.text;
      case "paragraph":
        return this.inlines(block.inlines);
      case "heading": {
        const marks = "=".repeat(7 - block.level);
        return `${marks} ${block.text} ${marks}`;
      }
      case "list":
        return this.list(block.list, 1);
      case "wikiTable":
        return block.rows.map((row) => this.tableRow(row)).join("\n");
      case "component":
        return this.node(block.node, "");
    }
  }

  list(list: DocList, level: number): string {
    const lines: string[] = [];
    const marker = list.ordered ? "-" : "*";
    for (const item of list.items) {
      lines.push(
        `${"  ".repeat(level)}${marker} ${this.inlines(item.inlines)}`,
      );
      if (item.children) lines.push(this.list(item.children, level + 1));
    }
    return lines.join("\n");
  }

  tableRow(row: WikiTableRow): string {
    let out = "";
    for (const cell of row.cells) {
      out += cell.header ? "^" : "|";
      if (cell.colspanContinuation) continue;
      if (cell.rowspanContinuation) {
        out += " ::: ";
        continue;
      }
      out +=
        " ".repeat(cell.padLeft) +
        this.inlines(cell.inlines) +
        " ".repeat(cell.padRight);
    }
    return `${out}${row.end}`;
  }

  inlines(inlines: Inline[]): string {
    return inlines.map((inline) => this.inline(inline)).join("");
  }

  inline(inline: Inline): string {
    switch (inline.type) {
      case "text":
        return inline.text;
      case "raw":
        return inline.text;
      case "linebreak":
        return "\\\\ ";
      case "format": {
        const [open, close] = FORMAT_DELIMS[inline.format] as [string, string];
        return `${open}${this.inlines(inline.children)}${close}`;
      }
      case "link":
        return inline.label !== undefined
          ? `[[${inline.href}|${inline.label}]]`
          : `[[${inline.href}]]`;
      case "component":
        return this.node(inline.node, "");
    }
  }
}

function endsWithBareFigure(blocks: Block[]): boolean {
  const last = blocks.at(-1);
  return (
    last?.type === "component" &&
    last.node.name === "figure" &&
    last.node.body === undefined
  );
}

export type PrintResult = { code: string; issues: PrintIssue[] };

export function printDokuWiki(doc: DocDocument | DocNode): PrintResult {
  const printer = new Printer();
  const code =
    "blocks" in doc ? printer.blocks(doc.blocks) : printer.node(doc, "");
  return { code, issues: printer.issues };
}

/** Whether a node is written as an inline (phrasing) component. */
export function isInlineComponent(name: string): boolean {
  const info = componentInfo(name);
  return info !== undefined && syntaxModeOf(info) === "inline";
}
