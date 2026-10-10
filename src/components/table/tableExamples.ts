/**
 * One typed description of an example table, from which the Storybook docs
 * derive BOTH the composed `<met table-...>` source shown to authors and
 * the native HTML the DokuWiki plugin compiles it to (what the real
 * `<met-table>` element is mounted with). Deriving both from one spec
 * means the displayed syntax can never drift from the rendered demo, and
 * `tableExamples.test.ts` pins the serializer to the plugin's own
 * output (the golden fixture `test-syntax.php` verifies in CI).
 *
 * Docs/test tooling only - not part of the component's runtime.
 */

export type CellSpec = {
  /** The cell body exactly as an author writes it (DokuWiki inline syntax, `$LaTeX$`, `<met math ...>`). */
  text: string;
  /**
   * The HTML DokuWiki renders for `text`, when `text` uses wiki markup
   * (links, bold, ...). Defaults to `text` HTML-escaped, which is what the
   * plugin emits for plain text and LaTeX.
   */
  html?: string;
  header?: boolean;
  scope?: "row" | "col" | "rowgroup" | "colgroup";
  rowspan?: number;
  colspan?: number;
  align?: "left" | "center" | "right";
  valign?: "top" | "middle" | "bottom";
  width?: string;
  nowrap?: boolean;
  background?: string;
  textColor?: string;
};

export type RowSpec = (CellSpec | string)[];

export type TableSpec = {
  /** Attributes of the `<met table ...>` tag. */
  attrs: Record<string, string>;
  head?: RowSpec[];
  body: RowSpec[];
  foot?: RowSpec[];
};

const asCell = (cell: CellSpec | string): CellSpec =>
  typeof cell === "string" ? { text: cell } : cell;

/** PHP `htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE)`. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/** The authored attributes of one cell, in the order both serializers use. */
function cellAttrs(cell: CellSpec): [string, string | true][] {
  const attrs: [string, string | true][] = [];
  if (cell.header) attrs.push(["header", true]);
  if (cell.scope) attrs.push(["scope", cell.scope]);
  if (cell.rowspan) attrs.push(["rowspan", String(cell.rowspan)]);
  if (cell.colspan) attrs.push(["colspan", String(cell.colspan)]);
  if (cell.align) attrs.push(["align", cell.align]);
  if (cell.valign) attrs.push(["valign", cell.valign]);
  if (cell.width) attrs.push(["width", cell.width]);
  if (cell.nowrap) attrs.push(["nowrap", true]);
  if (cell.background) attrs.push(["background", cell.background]);
  if (cell.textColor) attrs.push(["text-color", cell.textColor]);
  return attrs;
}

const attrSource = (attrs: [string, string | true][]): string =>
  attrs.map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${v}"`)).join("");

const SECTIONS = [
  ["head", "table-head", "thead"],
  ["body", "table-body", "tbody"],
  ["foot", "table-foot", "tfoot"],
] as const;

/** The composed `<met table ...>` source an author writes. */
export function toComposedSource(spec: TableSpec): string {
  const lines: string[] = [];
  const tableAttrs = Object.entries(spec.attrs);
  lines.push(
    tableAttrs.length === 0
      ? "<met table>"
      : `<met table\n${tableAttrs.map(([k, v]) => `    ${k}="${v}"`).join("\n")}>`,
  );
  for (const [key, tag] of SECTIONS) {
    const rows = spec[key];
    if (!rows?.length) continue;
    lines.push("", `    <met ${tag}>`);
    for (const row of rows) {
      lines.push("        <met table-row>");
      for (const raw of row) {
        const cell = asCell(raw);
        lines.push(
          `            <met table-cell${attrSource(cellAttrs(cell))}>${cell.text}</met>`,
        );
      }
      lines.push("        </met>");
    }
    lines.push("    </met>");
  }
  lines.push("</met>");
  return lines.join("\n");
}

function nativeCell(cell: CellSpec): string {
  const tag = cell.header ? "th" : "td";
  let attrs = "";
  if (cell.header && cell.scope) attrs += ` scope="${cell.scope}"`;
  if (cell.rowspan && cell.rowspan > 1) attrs += ` rowspan="${cell.rowspan}"`;
  if (cell.colspan && cell.colspan > 1) attrs += ` colspan="${cell.colspan}"`;
  if (cell.align) attrs += ` class="${cell.align}align"`;
  const style: string[] = [];
  if (cell.valign) style.push(`vertical-align:${cell.valign}`);
  if (cell.width) {
    style.push(
      `width:${/^\d+(\.\d+)?$/.test(cell.width) ? `${cell.width}px` : cell.width}`,
    );
  }
  if (cell.nowrap) style.push("white-space:nowrap");
  if (cell.background) style.push(`background-color:${cell.background}`);
  if (cell.textColor) style.push(`color:${cell.textColor}`);
  if (style.length) attrs += ` style="${escapeHtml(style.join(";"))}"`;
  return `<${tag}${attrs}>${cell.html ?? escapeHtml(cell.text)}</${tag}>`;
}

/**
 * The native HTML the DokuWiki plugin compiles the composed source to:
 * a `<met-table>` host around `div.table > table.inline`, with real
 * `thead`/`tbody`/`tfoot`/`tr`/`th`/`td`.
 */
export function toNativeHtml(spec: TableSpec): string {
  const attrs = Object.entries(spec.attrs)
    .map(([k, v]) => ` ${k}="${escapeHtml(v)}"`)
    .join("");
  let html = `<met-table${attrs}><div class="table"><table class="inline">`;
  for (const [key, , element] of SECTIONS) {
    const rows = spec[key];
    if (!rows?.length) continue;
    html += `<${element}>`;
    for (const row of rows) {
      html += `<tr>${row.map((cell) => nativeCell(asCell(cell))).join("")}</tr>`;
    }
    html += `</${element}>`;
  }
  return `${html}</table></div></met-table>`;
}

/** Splits `<met-table ...>` host attributes and inner markup, for mounting via RealElement. */
export function toRealElementSpec(spec: TableSpec): {
  name: "table";
  attrs: Record<string, string>;
  html: string;
} {
  const html = toNativeHtml(spec);
  const inner = html.slice(
    html.indexOf(">") + 1,
    html.lastIndexOf("</met-table>"),
  );
  return { name: "table", attrs: spec.attrs, html: inner };
}

// ---------------------------------------------------------------------------
// Examples
// ---------------------------------------------------------------------------

const LETTERS = ["(a)", "(b)", "(c)", "(d)", "(e)", "(f)"];

const header = (text: string, extra: Partial<CellSpec> = {}): CellSpec => ({
  text,
  header: true,
  ...extra,
});

const P4_DATA: [string, string[], string[]][] = [
  [
    "Sentinel-1 DA",
    ["969", "122", "425", "125", "420", "300"],
    ["3.1", "39", "29", "8.3", "30", "43"],
  ],
  [
    "ESA CCI DA",
    ["1015", "142", "460", "130", "450", "320"],
    ["1.5", "29", "23", "4.1", "25", "39"],
  ],
  [
    "ParFlow/CLM-OL",
    ["949", "77", "392", "76", "380", "225"],
    ["5.1", "61", "34", "36", "36", "51"],
  ],
];

export const P4_CAPTION =
  "Peak discharge $Q_\\mathrm{peak}$ and its relative error for the six evaluated events (a)–(f).<br>Relative error is $|Q_\\mathrm{sim}-Q_\\mathrm{obs}|/Q_\\mathrm{obs}\\times 100$, where the observed peak comes from the gauge record.<br>DA: data assimilation; OL: open loop.";

/**
 * The P4 scientific table: one Scenario column, a grouped
 * `Q_peak (m³ s⁻¹)` block of six columns (a)-(f) and a grouped relative
 * error (%) block of six columns, three scenarios.
 * `test-syntax.php` renders the same composed source through the real
 * DokuWiki parser and `tableExamples.test.ts` requires this module's
 * output to equal that golden fixture byte for byte.
 */
export const P4_TABLE: TableSpec = {
  attrs: {
    title: "Table 1.",
    caption: P4_CAPTION,
    "column-align":
      "left right right right right right right right right right right right right",
  },
  head: [
    [
      header("Scenario", { scope: "col", rowspan: 2 }),
      header("$Q_{\\mathrm{peak}}\\;(\\mathrm{m}^{3}\\,\\mathrm{s}^{-1})$", {
        scope: "colgroup",
        colspan: 6,
      }),
      header("Relative error (%)", { scope: "colgroup", colspan: 6 }),
    ],
    [...LETTERS, ...LETTERS].map((l) => header(l, { scope: "col" })),
  ],
  body: P4_DATA.map(([scenario, q, err]) => [
    header(scenario, { scope: "row" }),
    ...[...q, ...err],
  ]),
};

export const SIMPLE_TABLE: TableSpec = {
  attrs: {
    title: "Table 1.",
    caption: "Satellite and model products compared in this study.",
  },
  head: [
    [
      header("Product", { scope: "col" }),
      header("Resolution", { scope: "col" }),
      header("Latency", { scope: "col" }),
    ],
  ],
  body: [
    ["Sentinel-1 GRD", "10 m", "~3 h"],
    [
      {
        text: "[[https://example.org|ESA CCI]] soil moisture",
        html: '<a href="https://example.org" class="urlextern" title="https://example.org" rel="ugc nofollow">ESA CCI</a> soil moisture',
      },
      "0.25°",
      "~1 d",
    ],
    ["ParFlow/CLM", "$1\\,\\mathrm{km}$", "model"],
  ],
};

export const STYLED_CELLS_TABLE: TableSpec = {
  attrs: {
    title: "Table 3.",
    caption:
      "Cell-level alignment, width, wrapping and colours, each set per cell.",
  },
  head: [
    [
      header("Station", { scope: "col", width: "9rem" }),
      header("Status", { scope: "col", align: "center" }),
      header("Note", { scope: "col", align: "right" }),
    ],
  ],
  body: [
    [
      header("Leipzig", { scope: "row" }),
      {
        text: "ok",
        align: "center",
        background: "#e6f4ea",
        textColor: "#137333",
      },
      { text: "reference site", align: "right", nowrap: true },
    ],
    [
      header("Hannover", { scope: "row" }),
      {
        text: "gap",
        align: "center",
        background: "#fce8e6",
        textColor: "#c5221f",
      },
      { text: "sensor offline since March", align: "right", valign: "top" },
    ],
  ],
};

export const SPANS_TABLE: TableSpec = {
  attrs: {
    title: "Table 2.",
    caption: "Header groups with colspan, and a row header spanning two rows.",
  },
  head: [
    [
      header("Region", { scope: "col", rowspan: 2 }),
      header("Precipitation", { scope: "colgroup", colspan: 2 }),
      header("Temperature", { scope: "colgroup", colspan: 2 }),
    ],
    [
      header("mean", { scope: "col" }),
      header("max", { scope: "col" }),
      header("mean", { scope: "col" }),
      header("max", { scope: "col" }),
    ],
  ],
  body: [
    [
      header("North", { scope: "rowgroup", rowspan: 2 }),
      "812",
      "1210",
      "8.1",
      "31",
    ],
    ["798", "1175", "8.4", "33"],
    [header("South", { scope: "row" }), "640", "980", "10.2", "36"],
  ],
};

export const RICH_TEXT_TABLE: TableSpec = {
  attrs: { caption: "Formatting, links, sub/superscripts and LaTeX in cells." },
  head: [
    [header("Quantity", { scope: "col" }), header("Value", { scope: "col" })],
  ],
  body: [
    [
      {
        text: "**Peak** discharge //(Q)//",
        html: "<strong>Peak</strong> discharge <em>(Q)</em>",
      },
      "$Q_{\\mathrm{peak}} = 969\\,\\mathrm{m}^{3}\\,\\mathrm{s}^{-1}$",
    ],
    [
      {
        text: "CO<sub>2</sub> and m<sup>2</sup>",
        html: "CO<sub>2</sub> and m<sup>2</sup>",
      },
      {
        text: '[[https://example.org|source]] and <met math tex="x^2">',
        html: '<a href="https://example.org" class="urlextern" title="https://example.org" rel="ugc nofollow">source</a> and <met-math tex="x^2"></met-math>',
      },
    ],
  ],
};

export const FOOTER_TABLE: TableSpec = {
  attrs: { caption: "A table with a footer row." },
  head: [
    [
      header("Event", { scope: "col" }),
      header("Volume (Mm³)", { scope: "col" }),
    ],
  ],
  body: [
    ["a", "1.2"],
    ["b", "0.8"],
  ],
  foot: [[header("Total", { scope: "row" }), "2.0"]],
};

/**
 * Three column groups of different widths (2, 3 and 2 columns) over a
 * rowspan label, with a footer: nothing in the stylesheet assumes P4's two
 * equal groups of six.
 */
export const GROUPS_TABLE: TableSpec = {
  attrs: {
    title: "Table 4.",
    caption: "Column groups of different widths, with a footer row.",
  },
  head: [
    [
      header("Site", { scope: "col", rowspan: 2 }),
      header("Soil", { scope: "colgroup", colspan: 2 }),
      header("Climate", { scope: "colgroup", colspan: 3 }),
      header("Land use", { scope: "colgroup", colspan: 2 }),
    ],
    ["sand", "clay", "temp.", "rain", "wind", "forest", "crop"].map((l) =>
      header(l, { scope: "col" }),
    ),
  ],
  body: [
    [
      header("Eifel", { scope: "row" }),
      "38",
      "22",
      "8.1",
      "812",
      "4.2",
      "44",
      "12",
    ],
    [
      header("Harz", { scope: "row" }),
      "41",
      "19",
      "6.9",
      "1034",
      "5.0",
      "61",
      "4",
    ],
  ],
  foot: [
    [
      header("Mean", { scope: "row" }),
      "40",
      "21",
      "7.5",
      "923",
      "4.6",
      "53",
      "8",
    ],
  ],
};

/** Row labels long enough to need wrapping: the label column grows and wraps, it is never crushed. */
export const LONG_LABELS_TABLE: TableSpec = {
  attrs: {
    title: "Table 5.",
    caption: "Long row labels wrap inside the label column.",
  },
  head: [
    [
      header("Product", { scope: "col" }),
      header("Peak", { scope: "col" }),
      header("Error (%)", { scope: "col" }),
    ],
  ],
  body: [
    [
      header("Sentinel-1 data assimilation (radar soil moisture)", {
        scope: "row",
      }),
      "969",
      "3.1",
    ],
    [
      header("ESA Climate Change Initiative assimilation", { scope: "row" }),
      "1015",
      "1.5",
    ],
    [
      header("ParFlow Community Land Model, open-loop simulation", {
        scope: "row",
      }),
      "949",
      "5.1",
    ],
  ],
};

/**
 * Any number of column groups can be coloured: each group header is a cell
 * and takes its own `background` and `text-color`, which win over the
 * variant's two base group surfaces.
 */
export const GROUP_COLORS_TABLE: TableSpec = {
  attrs: {
    title: "Table 6.",
    caption: "Four column groups, each with its own explicit colours.",
  },
  head: [
    [
      header("Scenario", { scope: "col", rowspan: 2 }),
      header("Spring", {
        scope: "colgroup",
        colspan: 2,
        background: "#e6f4ea",
        textColor: "#137333",
      }),
      header("Summer", {
        scope: "colgroup",
        colspan: 2,
        background: "#fef7e0",
        textColor: "#b06000",
      }),
      header("Autumn", {
        scope: "colgroup",
        colspan: 2,
        background: "#fce8e6",
        textColor: "#c5221f",
      }),
      header("Winter", {
        scope: "colgroup",
        colspan: 2,
        background: "#e8f0fe",
        textColor: "#1a56c7",
      }),
    ],
    ["Q", "err", "Q", "err", "Q", "err", "Q", "err"].map((l) =>
      header(l, { scope: "col" }),
    ),
  ],
  body: [
    [
      header("A", { scope: "row" }),
      "12",
      "3.1",
      "9",
      "2.0",
      "14",
      "4.4",
      "20",
      "1.2",
    ],
    [
      header("B", { scope: "row" }),
      "15",
      "2.8",
      "11",
      "1.7",
      "13",
      "3.9",
      "24",
      "1.0",
    ],
  ],
};
