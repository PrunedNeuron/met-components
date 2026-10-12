/**
 * The documentation layer's one structured representation of DokuWiki
 * content that uses met-components - the single state every builder,
 * example, story and serializer in this Storybook works from.
 *
 * ```
 * DocDocument ──printDokuWiki──▶ DokuWiki source
 *      ▲                              │
 *      └──────────parseDokuWiki◀──────┘
 * DocDocument ──compile──▶ HNode[] ──▶ printHtml / printJsx / mountHNodes
 * ```
 *
 * Design rules:
 *
 * - Attribute values are kept exactly as DokuWiki receives them: a raw
 *   string per attribute, keyed by its kebab-case HTML attribute name, in
 *   authored order. That is what the PHP renderer itself works from
 *   (`parseAttrs()` in `inc/component.php`), so nothing is lost converting
 *   to and from typed control values - an omitted attribute is an absent
 *   key, an explicit `false` is the string `"false"`, an attribute the
 *   contract doesn't know is still kept (and reported), never dropped.
 * - Bodies are typed by the component contract's DokuWiki content model
 *   (leaf / components / rich / flow / phrasing), so nesting is genuinely
 *   recursive - a tab panel can hold a figure grid of figures, a card grid
 *   cards of sections.
 * - Ordinary DokuWiki text inside flow/phrasing content is parsed only for
 *   an explicit, fixture-verified subset (paragraphs, headings, lists,
 *   legacy tables, basic inline formatting, external links). Anything
 *   else is kept verbatim as a `RawSegment` - printed back unchanged, but
 *   reported as unsupported by the browser-side compiler instead of being
 *   approximated.
 */

/** Verbatim DokuWiki text the browser layer keeps but does not interpret. */
export type RawSegment = {
  type: "raw";
  /** Exact original source text - printed back byte for byte. */
  text: string;
  /** Why this text could not be modelled (shown to the reader). */
  reason: string;
};

export type InlineFormat =
  | "strong"
  | "emphasis"
  | "underline"
  | "monospace"
  | "subscript"
  | "superscript"
  | "deleted";

export type Inline =
  | { type: "text"; text: string }
  | { type: "format"; format: InlineFormat; children: Inline[] }
  | { type: "linebreak" }
  /**
   * `[[https://...|label]]` / `[[https://...]]` - external links only. The
   * label is plain text: DokuWiki matches the whole link as one token, so
   * formatting inside a label is never parsed.
   */
  | { type: "link"; href: string; label?: string }
  /** An inline (`leaf`/`normal`) met-component: math, cite, xref. */
  | { type: "component"; node: DocNode }
  | RawSegment;

export type ListItem = {
  /** Inline content of the item's own line. */
  inlines: Inline[];
  /** Nested list directly under this item, if any. */
  children?: DocList;
};

export type DocList = { ordered: boolean; items: ListItem[] };

/** Legacy DokuWiki table cell (`^ header ^`, `| data |`). */
export type WikiTableCell = {
  header: boolean;
  /** Raw cell text including its alignment padding (DokuWiki derives `align` from it). */
  inlines: Inline[];
  /** Leading/trailing spaces as authored - DokuWiki's alignment signal. */
  padLeft: number;
  padRight: number;
  /** `:::` - continues the cell above (rowspan). */
  rowspanContinuation?: boolean;
  /** Empty cell merged into the previous one (colspan). */
  colspanContinuation?: boolean;
};

export type WikiTableRow = {
  cells: WikiTableCell[];
  /** The delimiter that ends the row - DokuWiki counts it when detecting header rows. */
  end: "^" | "|";
};

export type Block =
  | { type: "paragraph"; inlines: Inline[] }
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5; text: string }
  | { type: "list"; list: DocList }
  | { type: "wikiTable"; rows: WikiTableRow[] }
  | { type: "component"; node: DocNode }
  | RawSegment;

/** Body of a `components` container - nested met-components only. */
export type ComponentsBody = {
  type: "components";
  children: (DocNode | RawSegment)[];
};

export type DocBody =
  | ComponentsBody
  /** `rich` content model - the body text becomes the `caption` attribute. */
  | { type: "rich"; text: string }
  /** Figure's `<met figure ...>BODY</met>` caption form (`figurecaption.php`). */
  | { type: "caption"; text: string }
  | { type: "flow"; blocks: Block[] }
  | { type: "phrasing"; inlines: Inline[] };

export type DocNode = {
  type: "node";
  /** Contract name, e.g. `"figure-grid"` - never the `met-` tag. */
  name: string;
  /** Authoring prefix - `wc` is the permanent legacy alias of `met`. */
  prefix?: "met" | "wc";
  /** kebab-case attribute name → raw value (bare attribute → `"true"`). */
  attrs: Record<string, string>;
  /** Absent for a self-closing leaf tag. */
  body?: DocBody;
};

/** A whole snippet of wiki page content - the builder's root. */
export type DocDocument = { blocks: Block[] };

export function node(
  name: string,
  attrs: Record<string, string> = {},
  body?: DocBody,
): DocNode {
  return body
    ? { type: "node", name, attrs: { ...attrs }, body }
    : { type: "node", name, attrs: { ...attrs } };
}

export function componentsBody(children: DocNode[]): ComponentsBody {
  return { type: "components", children };
}

export function text(value: string): Inline {
  return { type: "text", text: value };
}

export function paragraph(...inlines: Inline[]): Block {
  return { type: "paragraph", inlines };
}

export function documentOf(...items: (DocNode | Block)[]): DocDocument {
  return {
    blocks: items.map((item) =>
      item.type === "node" ? { type: "component", node: item } : item,
    ),
  };
}

/** Structural deep clone - every model value is plain JSON data. */
export function cloneDoc<T>(value: T): T {
  return structuredClone(value);
}

/** Every DocNode in a document, depth-first, in source order. */
export function* walkNodes(
  doc: DocDocument | DocNode,
): Generator<DocNode, void, undefined> {
  if ("blocks" in doc) {
    yield* walkBlocks(doc.blocks);
    return;
  }
  yield doc;
  const body = doc.body;
  if (!body) return;
  if (body.type === "components") {
    for (const child of body.children) {
      if (child.type === "node") yield* walkNodes(child);
    }
  } else if (body.type === "flow") {
    yield* walkBlocks(body.blocks);
  } else if (body.type === "phrasing") {
    yield* walkInlines(body.inlines);
  }
}

function* walkBlocks(blocks: Block[]): Generator<DocNode, void, undefined> {
  for (const block of blocks) {
    if (block.type === "component") yield* walkNodes(block.node);
    else if (block.type === "paragraph") yield* walkInlines(block.inlines);
    else if (block.type === "list") yield* walkList(block.list);
    else if (block.type === "wikiTable") {
      for (const row of block.rows) {
        for (const cell of row.cells) yield* walkInlines(cell.inlines);
      }
    }
  }
}

function* walkList(list: DocList): Generator<DocNode, void, undefined> {
  for (const item of list.items) {
    yield* walkInlines(item.inlines);
    if (item.children) yield* walkList(item.children);
  }
}

function* walkInlines(inlines: Inline[]): Generator<DocNode, void, undefined> {
  for (const inline of inlines) {
    if (inline.type === "component") yield* walkNodes(inline.node);
    else if (inline.type === "format") yield* walkInlines(inline.children);
  }
}

/** Every raw (unmodelled) segment anywhere in a document or node. */
export function collectRaw(doc: DocDocument | DocNode): RawSegment[] {
  const out: RawSegment[] = [];
  const visitInlines = (inlines: Inline[]) => {
    for (const inline of inlines) {
      if (inline.type === "raw") out.push(inline);
      else if (inline.type === "format") visitInlines(inline.children);
      else if (inline.type === "component") visitNode(inline.node);
    }
  };
  const visitList = (list: DocList) => {
    for (const item of list.items) {
      visitInlines(item.inlines);
      if (item.children) visitList(item.children);
    }
  };
  const visitBlocks = (blocks: Block[]) => {
    for (const block of blocks) {
      if (block.type === "raw") out.push(block);
      else if (block.type === "paragraph") visitInlines(block.inlines);
      else if (block.type === "list") visitList(block.list);
      else if (block.type === "component") visitNode(block.node);
      else if (block.type === "wikiTable") {
        for (const row of block.rows)
          for (const cell of row.cells) visitInlines(cell.inlines);
      }
    }
  };
  const visitNode = (n: DocNode) => {
    const body = n.body;
    if (!body) return;
    if (body.type === "components") {
      for (const child of body.children) {
        if (child.type === "raw") out.push(child);
        else visitNode(child);
      }
    } else if (body.type === "flow") visitBlocks(body.blocks);
    else if (body.type === "phrasing") visitInlines(body.inlines);
  };
  if ("blocks" in doc) visitBlocks(doc.blocks);
  else visitNode(doc);
  return out;
}
