import type { Meta, StoryObj } from "@storybook/react-vite";
import { tableContract } from "../../contracts/table.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement, type RealElementSpec } from "../docs/RealElement";
import type { TableProps } from "./Table";

const LETTERS = ["a", "b", "c", "d", "e", "f"] as const;

const P4_ROWS: [string, string[], string[]][] = [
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

/**
 * The P4 scientific table, as the markup DokuWiki's native table syntax
 * compiles to (`^ ... ^^^^^^` for `colspan`, `:::` for `rowspan`): one
 * Scenario column, two column groups of six sub-columns (a-f) each. The
 * group headers carry KaTeX/MathJax math.
 */
const P4_TABLE_HTML = `<div class="table"><table class="inline">
<thead>
<tr>
<th class="col0" rowspan="2" scope="col">Scenario</th>
<th class="col1" colspan="6" scope="colgroup">$Q_\\mathrm{peak}$ (m³ s⁻¹)</th>
<th class="col7" colspan="6" scope="colgroup">Relative error (%)</th>
</tr>
<tr>${[...LETTERS, ...LETTERS].map((l) => `<th scope="col">${l}</th>`).join("")}</tr>
</thead>
<tbody>
${P4_ROWS.map(
  ([name, q, err]) =>
    `<tr><th scope="row">${name}</th>${[...q, ...err]
      .map((v) => `<td>${v}</td>`)
      .join("")}</tr>`,
).join("\n")}
</tbody>
</table></div>`;

const P4_CAPTION =
  "Peak discharge $Q_\\mathrm{peak}$ and its relative error for the six evaluated events (a–f).<br>Relative error is $|Q_\\mathrm{sim}-Q_\\mathrm{obs}|/Q_\\mathrm{obs}\\times 100$, where the observed peak comes from the gauge record.<br>DA: data assimilation; OL: open loop.";

const P4_ATTRS: Record<string, string> = {
  title: "Table 1.",
  caption: P4_CAPTION,
  "column-align":
    "left right right right right right right right right right right right right",
};

const SIMPLE_TABLE_HTML = `<div class="table"><table class="inline">
<tr><th>Product</th><th>Resolution</th><th>Latency</th></tr>
<tr><td>Sentinel-1 GRD</td><td>10 m</td><td>~3 h</td></tr>
<tr><td><a href="https://example.org">ESA CCI</a> soil moisture</td><td>0.25°</td><td>~1 d</td></tr>
<tr><td>ParFlow/CLM</td><td>$1\\,\\mathrm{km}$</td><td><em>model</em></td></tr>
</table></div>`;

function attrsFromArgs(args: TableProps): Record<string, string> {
  const attrs: Record<string, string> = {};
  const set = (name: string, value: unknown) => {
    if (value !== undefined && value !== "") attrs[name] = String(value);
  };
  set("variant", args.variant);
  set("width", args.width);
  set("max-width", args.maxWidth);
  set("density", args.density);
  set("caption", args.caption);
  set("title", args.title);
  set("caption-position", args.captionPosition);
  set("caption-align", args.captionAlign);
  set("align", args.align);
  if (args.striped) attrs.striped = "true";
  set("border-color", args.borderColor);
  set("border-width", args.borderWidth);
  set("radius", args.radius);
  set("shadow", args.shadow);
  set("background", args.background);
  set("header-background", args.headerBackground);
  set("text-color", args.textColor);
  set("hover-effect", args.hoverEffect);
  set("load-animation", args.loadAnimation);
  set("column-widths", args.columnWidths);
  set("column-align", args.columnAlign);
  return attrs;
}

function tableSpec(
  args: TableProps,
  html: string,
  base: Record<string, string> = {},
): RealElementSpec {
  return { name: "table", attrs: { ...base, ...attrsFromArgs(args) }, html };
}

/**
 * `<met-table>` has no React implementation and no Shadow DOM: it enhances
 * the real table markup DokuWiki's table syntax produces. Every story
 * mounts the real registered element (`RealElement`) so the actual
 * `table.css` rules and caption/scroll behavior apply.
 */
const meta = {
  title: "Table",
  args: {},
  argTypes: contractToArgTypes(tableContract),
  render: (args) => (
    <RealElement
      spec={tableSpec(args, SIMPLE_TABLE_HTML, {
        title: "Table 1.",
        caption: "Satellite and model products compared in this study.",
      })}
    />
  ),
} satisfies Meta<TableProps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Grouped headers (`colspan`/`rowspan`), math in headers and caption, a multi-line caption. */
const renderP4 = (args: TableProps) => (
  <RealElement spec={tableSpec(args, P4_TABLE_HTML, P4_ATTRS)} />
);

export const P4ScientificTable: Story = { render: renderP4 };

export const Modern: Story = {
  args: { variant: "modern" },
  render: renderP4,
};
export const Academic: Story = {
  args: { variant: "academic" },
  render: renderP4,
};
export const Grid: Story = {
  args: { variant: "grid" },
  render: renderP4,
};
export const Bands: Story = {
  args: { variant: "bands" },
  render: renderP4,
};

/** All four variants side by side. */
export const AllVariants: Story = {
  render: (args) => (
    <div style={{ display: "grid", gap: "2rem" }}>
      {(["modern", "academic", "grid", "bands"] as const).map((variant) => (
        <RealElement
          key={variant}
          spec={tableSpec({ ...args, variant }, SIMPLE_TABLE_HTML, {
            title: `${variant}:`,
            caption: "Same table, different preset.",
          })}
        />
      ))}
    </div>
  ),
};

/** Caption above the table, centered, with striping and a row hover effect. */
export const CaptionTopStripedHover: Story = {
  args: {
    captionPosition: "top",
    captionAlign: "center",
    striped: true,
    hoverEffect: "row",
  },
};

/** Explicit styling props override the variant preset. */
export const ExplicitStyling: Story = {
  args: {
    variant: "academic",
    borderColor: "#2f6feb",
    borderWidth: 2,
    radius: 10,
    shadow: "medium",
    headerBackground: "#eef3fe",
    density: "comfortable",
    columnAlign: "left center right",
    columnWidths: "50% - 8rem",
  },
};

export const FitWidthCentered: Story = {
  args: { width: "fit", align: "center", variant: "grid" },
};

export const EntranceAnimation: Story = {
  args: { loadAnimation: "fade-up" },
};

/** A 360px-wide container: the frame scrolls horizontally, the caption keeps the frame's width. */
export const NarrowScreenOverflow: Story = {
  render: (args) => (
    <div
      style={{ width: 360, border: "1px dashed #c0c4cc", padding: 0 }}
      data-testid="narrow"
    >
      {renderP4(args)}
    </div>
  ),
};
