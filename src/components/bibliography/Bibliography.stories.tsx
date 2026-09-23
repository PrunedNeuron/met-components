import type { Meta, StoryObj } from "@storybook/react-vite";
import { bibliographyContract } from "../../contracts/bibliography.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement, type RealElementSpec } from "../docs/RealElement";
import { Bibliography, type BibliographyProps } from "./Bibliography";

const reference: RealElementSpec = {
  name: "reference",
  attrs: {
    id: "ref-kotsche-2026",
    "author-short": "Kötsche et al.",
    year: "2026",
    authors: "Kötsche, A.; Maahn, M.; Ettrichrätz, V.; Kalesse-Los, H.",
    title:
      "Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations",
    "container-title": "Atmospheric Chemistry and Physics",
    volume: "26",
    issue: "4",
    pages: "3277–3297",
    doi: "10.5194/acp-26-3277-2026",
  },
  html: "<p>Kötsche, A., M. Maahn, V. Ettrichrätz, and H. Kalesse-Los, 2026: Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations, <em>Atmospheric Chemistry and Physics</em>, 26(4), 3277–3297.</p>",
};

function bibliographySpec(args: BibliographyProps): RealElementSpec {
  return {
    name: "bibliography",
    attrs: {
      id: args.id ?? "refs-2026",
      ...(args.label ? { label: args.label } : {}),
      ...(args.variant ? { variant: args.variant } : {}),
      ...(args.numbered === undefined
        ? {}
        : { numbered: String(args.numbered) }),
      ...(args.actions ? { actions: args.actions } : {}),
      ...(args.backlinks === undefined
        ? {}
        : { backlinks: String(args.backlinks) }),
      ...(args.density ? { density: args.density } : {}),
    },
    children: [reference],
  };
}

const meta = {
  title: "Bibliography",
  component: Bibliography,
  parameters: { layout: "fullscreen", backgrounds: { default: "surface" } },
  args: {
    id: "refs-2026",
    label: "References",
    variant: "plain",
    numbered: true,
    actions: "auto",
    backlinks: true,
    density: "compact",
  },
  argTypes: contractToArgTypes(bibliographyContract),
  render: (args: BibliographyProps) => (
    <main
      style={{
        boxSizing: "border-box",
        width: "min(900px, calc(100% - 32px))",
        margin: "24px auto",
        padding: "28px clamp(18px, 4vw, 44px)",
        background: "#e6e6e7",
        color: "#242428",
        font: "16px/1.68 Arial, sans-serif",
      }}
    >
      <h2 style={{ marginTop: 0 }}>Influence of orographic turbulence</h2>
      <p>
        Addressing this research gap forms the second study during CORSIPP,
        published in ACP{" "}
        <RealElement
          spec={{
            name: "cite",
            attrs: {
              ref: "ref-kotsche-2026",
              mode: "parenthetical",
              text: "(Kötsche et al., 2026)",
            },
          }}
        />
        . The same layer is shown in{" "}
        <RealElement
          spec={{
            name: "xref",
            attrs: { target: "fig-2026-turbulence", text: "Fig. 2" },
          }}
        />
        .
      </p>
      <RealElement
        spec={{
          name: "figure",
          attrs: {
            id: "fig-2026-turbulence",
            src: "/images/split-luminance.png",
            width: "720",
            title: "Figure 2",
            caption:
              "Conceptual diagram of suspected dominant microphysical processes inside the turbulent layer.",
          },
        }}
      />
      <RealElement spec={bibliographySpec(args)} />
    </main>
  ),
} satisfies Meta<typeof Bibliography>;

export default meta;
type Story = StoryObj<typeof meta>;
export const CorsippDokuwikiContext: Story = {
  name: "CORSIPP / current DokuWiki context",
};
export const SoftComfortable: Story = {
  args: { variant: "soft", density: "comfortable" },
};
