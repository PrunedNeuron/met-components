import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useEffect } from "react";
import { tableContract } from "../../contracts/table.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement } from "../docs/RealElement";
import type { TableProps } from "./Table";
import {
  FOOTER_TABLE,
  GROUP_COLORS_TABLE,
  GROUPS_TABLE,
  LONG_LABELS_TABLE,
  P4_TABLE,
  RICH_TEXT_TABLE,
  SIMPLE_TABLE,
  SPANS_TABLE,
  STYLED_CELLS_TABLE,
  type TableSpec,
  toComposedSource,
  toRealElementSpec,
} from "./tableExamples";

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
  set("column-lines", args.columnLines);
  set("font-family", args.fontFamily);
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

/**
 * A live `<met-table>` mounted from a typed example spec, with the
 * composed `<met table-...>` source an author writes shown underneath.
 * Both come from the same spec (see `tableExamples.ts`), and the
 * native HTML mounted here is exactly what the DokuWiki plugin compiles
 * that source to (a test pins it to the plugin's own output).
 */
function ComposedExample({
  spec,
  args,
}: {
  spec: TableSpec;
  args: TableProps;
}) {
  const merged: TableSpec = {
    ...spec,
    attrs: { ...spec.attrs, ...attrsFromArgs(args) },
  };
  return (
    <div>
      <RealElement spec={toRealElementSpec(merged)} />
      <details style={{ marginTop: "1rem" }}>
        <summary style={{ cursor: "pointer", fontSize: "0.85rem" }}>
          DokuWiki source (composed syntax)
        </summary>
        <pre
          style={{
            margin: "0.5rem 0 0",
            padding: "0.75rem",
            overflowX: "auto",
            fontSize: "0.78rem",
            lineHeight: 1.5,
            background: "rgba(0,0,0,0.04)",
            borderRadius: 6,
          }}
        >
          {toComposedSource(merged)}
        </pre>
      </details>
    </div>
  );
}

const exampleStory = (spec: TableSpec): Story => ({
  render: (args) => <ComposedExample spec={spec} args={args} />,
});

/**
 * `<met-table>` has no React implementation and no Shadow DOM: the DokuWiki
 * plugin compiles the nested `<met table-head|body|foot>` > `<met
 * table-row>` > `<met table-cell>` syntax (the recommended way to author a
 * table) into native table HTML on the server, and the element enhances
 * that. Every story mounts the real registered element (`RealElement`) so
 * the actual `table.css` rules and caption/scroll behavior apply, and
 * shows the source an author writes.
 */
const meta = {
  title: "Table",
  args: {},
  argTypes: contractToArgTypes(tableContract),
  render: (args) => <ComposedExample spec={SIMPLE_TABLE} args={args} />,
} satisfies Meta<TableProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A simple two-column-style table: header row, body rows, a link and inline math. */
export const Default: Story = {};

/**
 * The P4 scientific table in composed syntax: one Scenario column, a
 * grouped `Q_peak (m³ s⁻¹)` block and a grouped relative-error (%) block
 * of six sub-columns each, LaTeX in the group header and caption, a
 * multi-line caption.
 */
export const P4ScientificTable: Story = exampleStory(P4_TABLE);

/** Quiet elevation: a rounded panel with the caption inside it and two softly tinted group headers. */
export const Modern: Story = {
  args: { variant: "modern" },
  ...exampleStory(P4_TABLE),
};

/** Journal typesetting: booktabs-like rules on open paper, serif by default, no shadow. */
export const Academic: Story = {
  args: { variant: "academic" },
  ...exampleStory(P4_TABLE),
};

/** An analytical grid: joined cell borders across both header tiers, banded group headings, a neutral first column. */
export const Matrix: Story = {
  args: { variant: "matrix" },
  ...exampleStory(P4_TABLE),
};

/** A dark ink header plane with lighter group panels; column lines between groups. */
export const Contrast: Story = {
  args: { variant: "contrast" },
  ...exampleStory(P4_TABLE),
};

const VARIANTS = ["modern", "academic", "matrix", "contrast"] as const;

/** All four variants, one below the other. */
export const AllVariants: Story = {
  render: (args) => (
    <div style={{ display: "grid", gap: "2rem" }}>
      {VARIANTS.map((variant) => (
        <RealElement
          key={variant}
          spec={toRealElementSpec({
            ...P4_TABLE,
            attrs: {
              ...P4_TABLE.attrs,
              ...attrsFromArgs(args),
              variant,
              title: `${variant}.`,
            },
          })}
        />
      ))}
    </div>
  ),
};

/**
 * The pre-redesign names still work: `grid` is `matrix`, `bands` is
 * `modern` with `striped` on (`striped="false"` turns it off). New content
 * should use the four variant names.
 */
export const LegacyVariantAliases: Story = {
  render: (args) => (
    <div style={{ display: "grid", gap: "2rem" }}>
      {(["grid", "bands"] as const).map((variant) => (
        <RealElement
          key={variant}
          spec={toRealElementSpec({
            ...SIMPLE_TABLE,
            attrs: {
              ...SIMPLE_TABLE.attrs,
              ...attrsFromArgs(args),
              variant,
              title: `variant="${variant}".`,
            },
          })}
        />
      ))}
    </div>
  ),
};

/** `column-lines` is independent of the variant: `none`, `groups` (group boundaries) or `all`. */
export const ColumnLines: Story = {
  render: (args) => (
    <div style={{ display: "grid", gap: "2rem" }}>
      {(["none", "groups", "all"] as const).map((lines) => (
        <RealElement
          key={lines}
          spec={toRealElementSpec({
            ...P4_TABLE,
            attrs: {
              ...P4_TABLE.attrs,
              ...attrsFromArgs(args),
              "column-lines": lines,
              title: `column-lines="${lines}".`,
              caption: "",
            },
          })}
        />
      ))}
    </div>
  ),
};

/** `font-family` is independent of the variant; `academic` merely defaults to serif. */
export const FontFamilies: Story = {
  render: (args) => (
    <div style={{ display: "grid", gap: "2rem" }}>
      {(["sans", "serif", "mono", "inherit"] as const).map((family) => (
        <RealElement
          key={family}
          spec={toRealElementSpec({
            ...SIMPLE_TABLE,
            attrs: {
              ...SIMPLE_TABLE.attrs,
              ...attrsFromArgs(args),
              "font-family": family,
              title: `font-family="${family}".`,
            },
          })}
        />
      ))}
    </div>
  ),
};

/** An explicit `radius="0"` is honored, whatever the variant's own default. */
export const RadiusZero: Story = {
  args: { radius: 0 },
  ...exampleStory(SIMPLE_TABLE),
};

/** Group headers of unequal widths over a rowspan label, with a footer row. */
export const AlternateGroupsAndFooter: Story = exampleStory(GROUPS_TABLE);

/** Long row labels wrap inside the label column instead of crushing it. */
export const LongRowLabels: Story = exampleStory(LONG_LABELS_TABLE);

/** Any number of groups: each group header takes its own `background` and `text-color`. */
export const ExplicitGroupColors: Story = exampleStory(GROUP_COLORS_TABLE);

/**
 * The base group surfaces are public CSS tokens, so one stylesheet rule
 * restyles every group of every table (a cell's own colour still wins).
 */
export const GroupSurfaceTokens: Story = {
  render: (args) => (
    <div
      style={
        {
          "--met-table-group-a-surface": "#e6f4ea",
          "--met-table-group-b-surface": "#fef7e0",
        } as React.CSSProperties
      }
    >
      <ComposedExample spec={P4_TABLE} args={args} />
    </div>
  ),
};

/** What a site's own dark theme supplies (Storybook defines the light tokens at the page root). */
const DARK_TOKENS = {
  "--met-color-text": "#e9eef6",
  "--met-color-text-muted": "#b0bccd",
  "--met-color-surface": "#222c38",
  "--met-color-surface-elevated": "#1b2632",
} as React.CSSProperties;

function Theme({
  theme,
  children,
}: {
  theme: "dark" | "light";
  children: ReactNode;
}) {
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute("data-theme");
    root.setAttribute("data-theme", theme);
    return () => {
      if (previous === null) root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", previous);
    };
  }, [theme]);
  return (
    <div
      style={{
        padding: "1rem",
        background: theme === "dark" ? "#111923" : "#f5f6f8",
        ...(theme === "dark" ? DARK_TOKENS : {}),
      }}
    >
      {children}
    </div>
  );
}

/**
 * Dark mode follows the system preference, and `[data-theme="dark"]` on the
 * root forces it (an explicit `[data-theme="light"]` forces light). Colours
 * come from the `--met-color-*` tokens when the site defines them (this
 * story plays a site whose dark theme does), and from built-in dark
 * fallbacks when it does not.
 */
export const DarkMode: Story = {
  render: (args) => (
    <Theme theme="dark">
      <div style={{ display: "grid", gap: "2rem" }}>
        {VARIANTS.map((variant) => (
          <RealElement
            key={variant}
            spec={toRealElementSpec({
              ...P4_TABLE,
              attrs: {
                ...P4_TABLE.attrs,
                ...attrsFromArgs(args),
                variant,
              },
            })}
          />
        ))}
      </div>
    </Theme>
  ),
};

/**
 * The table sizes itself against its own container, not the viewport: the
 * 13-column P4 table fits without a scrollbar from 620px up, and below that
 * scrolls inside itself (the page never overflows).
 */
export const ContainerWidths: Story = {
  render: (args) => (
    <div style={{ display: "grid", gap: "2rem" }}>
      {[800, 720, 620, 520, 420, 320].map((width) => (
        <div key={width}>
          <p style={{ margin: "0 0 0.5rem", fontSize: "0.8rem" }}>
            {width}px container
          </p>
          <div style={{ width, maxWidth: "100%" }}>
            <ComposedExample spec={P4_TABLE} args={args} />
          </div>
        </div>
      ))}
    </div>
  ),
};

/** Two header rows, `colspan` header groups, and a row header with `rowspan`. */
export const GroupedHeadersAndSpans: Story = exampleStory(SPANS_TABLE);

/** `align`, `valign`, `width`, `nowrap`, `background` and `text-color`, each set per cell. */
export const CellLevelStyling: Story = exampleStory(STYLED_CELLS_TABLE);

/** Formatting, links, sub/superscripts, inline LaTeX and `<met math>` in cells. */
export const RichTextAndLaTeX: Story = exampleStory(RICH_TEXT_TABLE);

/** An optional `<met table-foot>` section. */
export const WithFooter: Story = exampleStory(FOOTER_TABLE);

/** Caption above the table, centered, with striping and a row hover effect. */
export const CaptionTopStripedHover: Story = {
  args: {
    captionPosition: "top",
    captionAlign: "center",
    striped: true,
    hoverEffect: "row",
  },
  ...exampleStory(SIMPLE_TABLE),
};

/** Explicit styling props override the variant preset; `column-align` and `column-widths` set per-column defaults. */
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
  ...exampleStory(SIMPLE_TABLE),
};

export const FitWidthCentered: Story = {
  args: { width: "fit", align: "center", variant: "matrix" },
  ...exampleStory(SIMPLE_TABLE),
};

export const EntranceAnimation: Story = {
  args: { loadAnimation: "fade-up" },
  ...exampleStory(SIMPLE_TABLE),
};

/** A 360px-wide container: the table scrolls inside its shell, and the caption keeps the shell's width. */
export const NarrowScreenOverflow: Story = {
  render: (args) => (
    <div
      style={{ width: 360, border: "1px dashed #c0c4cc", padding: 0 }}
      data-testid="narrow"
    >
      <ComposedExample spec={P4_TABLE} args={args} />
    </div>
  ),
};

const LEGACY_SOURCE = `<met table title="Table 1." caption="Satellite and model products compared in this study.">
^ Product        ^ Resolution ^ Latency ^
| Sentinel-1 GRD | 10 m       | ~3 h    |
| ParFlow/CLM    | 1 km       | model   |
</met>`;

const LEGACY_HTML = `<div class="table"><table class="inline">
<tr><th>Product</th><th>Resolution</th><th>Latency</th></tr>
<tr><td>Sentinel-1 GRD</td><td>10 m</td><td>~3 h</td></tr>
<tr><td>ParFlow/CLM</td><td>1 km</td><td>model</td></tr>
</table></div>`;

/**
 * The original DokuWiki table syntax (`^` header cells, `|` data cells, `^^`
 * for `colspan`, `:::` for `rowspan`) keeps working inside `<met table>`
 * exactly as before. It cannot be combined with the composed parts in one
 * table.
 */
export const LegacyDokuWikiSyntax: Story = {
  render: (args) => (
    <div>
      <RealElement
        spec={{
          name: "table",
          attrs: {
            title: "Table 1.",
            caption: "Satellite and model products compared in this study.",
            ...attrsFromArgs(args),
          },
          html: LEGACY_HTML,
        }}
      />
      <details style={{ marginTop: "1rem" }}>
        <summary style={{ cursor: "pointer", fontSize: "0.85rem" }}>
          DokuWiki source (legacy syntax)
        </summary>
        <pre
          style={{
            margin: "0.5rem 0 0",
            padding: "0.75rem",
            fontSize: "0.78rem",
            background: "rgba(0,0,0,0.04)",
            borderRadius: 6,
          }}
        >
          {LEGACY_SOURCE}
        </pre>
      </details>
    </div>
  ),
};
