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
    "publication-title":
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
      ...(args.headingLevel ? { "heading-level": args.headingLevel } : {}),
      ...(args.previews === undefined
        ? {}
        : { previews: String(args.previews) }),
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
    headingLevel: "2",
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
export const PreviewsDisabled: Story = {
  name: 'previews="false"',
  args: { previews: false },
};

const legacyReferences: RealElementSpec[] = [
  {
    name: "reference",
    attrs: {
      id: "battaglia-2022",
      "author-short": "Battaglia et al.",
      year: "2022",
      authors:
        "Battaglia, A.; Martire, P.; Caubet, E.; Phalippou, L.; Stesina, F.; Kollias, P.; Illingworth, A.",
      "publication-title":
        "End to end simulator for the WIVERN W-band Doppler conically scanning spaceborne radar",
      "container-title": "Atmospheric Measurement Techniques",
      pages: "1–31",
    },
    html: "Battaglia, A., P. Martire, E. Caubet, L. Phalippou, F. Stesina, P. Kollias, and A. Illingworth, 2022: End to end simulator for the WIVERN W-band Doppler conically scanning spaceborne radar, <em>Atmospheric Measurement Techniques</em>, 2021, 1&ndash;31.",
  },
  {
    name: "reference",
    attrs: {
      id: "illingworth-2018",
      "author-short": "Illingworth et al.",
      year: "2018",
      authors:
        "Illingworth, A. J.; Battaglia, A.; Bradford, J.; Forsythe, M.; Joe, P.; Kollias, P.; Lean, K.; Lori, M.; Mahfouf, J.-F.; Melo, S.",
      "publication-title":
        "WIVERN: A new satellite concept to provide global in-cloud winds, precipitation, and cloud properties",
      "container-title": "Bulletin of the American Meteorological Society",
      volume: "99",
      issue: "8",
      pages: "1669–1687",
    },
    html: "Illingworth, A. J., A. Battaglia, J. Bradford, M. Forsythe, P. Joe, P. Kollias, K. Lean, M. Lori, J.-F. Mahfouf, and S. Melo, 2018: WIVERN: A new satellite concept to provide global in-cloud winds, precipitation, and cloud properties, <em>Bulletin of the American Meteorological Society</em>, 99(8), 1669&ndash;1687.",
  },
  {
    name: "reference",
    attrs: {
      id: "kotsche-2026",
      "author-short": "Kötsche et al.",
      year: "2026",
      authors: "Kötsche, A.; Maahn, M.; Ettrichrätz, V.; Kalesse-Los, H.",
      "publication-title":
        "Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations",
      "container-title": "Atmospheric Chemistry and Physics",
      volume: "26",
      issue: "4",
      pages: "3277–3297",
      doi: "10.5194/acp-26-3277-2026",
    },
    html: 'Kötsche, A., M. Maahn, V. Ettrichrätz, and H. Kalesse-Los, 2026: Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations, <em>Atmospheric Chemistry and Physics</em>, 26(4), 3277&ndash;3297, <a href="https://doi.org/10.5194/acp-26-3277-2026">https://doi.org/10.5194/acp-26-3277-2026</a>.',
  },
  {
    name: "reference",
    attrs: {
      id: "vogl-2024",
      "author-short": "Vogl et al.",
      year: "2024",
      authors:
        "Vogl, T.; Radenz, M.; Ramelli, F.; Gierens, R.; Kalesse-Los, H.",
      "publication-title":
        "PEAKO and peakTree: Tools for peak-finding and interpretation of cloud radar Doppler spectra - capabilities and limitations",
      "container-title": "Atmospheric Measurement Techniques",
      volume: "17",
      issue: "22",
      pages: "6547–6568",
      doi: "10.5194/amt-17-6547-2024",
    },
    html: 'Vogl, T., M. Radenz, F. Ramelli, R. Gierens, and H. Kalesse-Los, 2024: PEAKO and peakTree: Tools for interpreting peaks in cloud radar Doppler spectra &ndash; capabilities and limitations, <em>Atmospheric Measurement Techniques</em>, 17(22), 6547&ndash;6568, <a href="https://doi.org/10.5194/amt-17-6547-2024">https://doi.org/10.5194/amt-17-6547-2024</a>.',
  },
];

export const LegacyDokuwiki: Story = {
  name: "Legacy DokuWiki",
  args: { variant: "legacy", numbered: false, actions: "none" },
  render: () => (
    <main
      style={{
        boxSizing: "border-box",
        width: "min(760px, calc(100% - 32px))",
        margin: "24px auto",
        padding: "24px 28px",
        background: "#eeeeef",
        color: "#242428",
        // A tighter, more typical DokuWiki-template line-height than a
        // generic 1.6 - the component itself adds zero spacing beyond
        // this (verified: 0px gap between consecutive legacy references),
        // so this wrapper's own line-height is what determines how tight
        // the demo actually looks, matching the real site more closely.
        font: '14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
      }}
    >
      {/* The real CORSIPP page provides its own DokuWiki heading directly
          above the component ("=== References ===") - the surrounding
          page, not the component, renders it here too (h2, since this
          story has no other page-level headings above it to nest under).
          heading-level="none" below means the component itself renders no
          second, duplicate heading; label still names the section
          accessibly. */}
      <h2 style={{ margin: "0 0 0.5em", fontWeight: 700 }}>References</h2>
      <RealElement
        spec={{
          name: "bibliography",
          attrs: {
            id: "refs-2026",
            label: "References",
            "heading-level": "none",
            variant: "legacy",
          },
          children: legacyReferences,
        }}
      />
    </main>
  ),
};
