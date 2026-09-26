import type { Meta, StoryObj } from "@storybook/react-vite";
import { cardGridContract } from "../../contracts/card-grid.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement, type RealElementSpec } from "../docs/RealElement";
import type { CardGridProps } from "./CardGrid";

const IMG =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27400%27 height=%27300%27%3E%3Crect width=%27400%27 height=%27300%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";

function metadataSection(label: string, html: string): RealElementSpec {
  return { name: "card-section", attrs: { variant: "metadata", label }, html };
}

const meta = {
  title: "CardGrid",
  args: { minCardWidth: 240, gap: 24 },
  argTypes: contractToArgTypes(cardGridContract),
  render: (args) => {
    const attrs: Record<string, string> = {};
    for (const [key, value] of Object.entries(args)) {
      if (value === undefined || value === "") continue;
      const kebab = key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      attrs[kebab] = String(value);
    }
    const spec: RealElementSpec = {
      name: "card-grid",
      attrs,
      children: Array.from({ length: 4 }, (_, i) => ({
        name: "card",
        attrs: { image: IMG, alt: "Sample", title: `Card ${i + 1}` },
        children: [
          metadataSection("Place", "Example location"),
          metadataSection("Time Period", "2025"),
        ],
      })),
    };
    return <RealElement spec={spec} />;
  },
} satisfies Meta<CardGridProps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ColumnsCap: Story = {
  args: { columns: 3, minCardWidth: 200 },
};

/**
 * Case study 1: External Research Stays. Proves `sort-by="start-date"`
 * consuming a generic, arbitrary `data-start-date` key - NOT a special
 * Card prop - sorts the authored-out-of-order sample data into ascending
 * chronological order, including a machine sort key
 * (`data-start-date="2019-10-01"`) coexisting with a human-facing period
 * label ("Winter Term 2019/2020") that reads nothing like it.
 *
 * The ten entries below are authored in a DELIBERATELY scrambled order
 * (not chronological, not alphabetical) so the sort itself - not
 * authoring order - is what produces the real chronological sequence:
 *
 *   1. Junghwa Lee                                    2019-06-16
 *   2. Prof. Dr. Johannes Quaas                        2019-10-01
 *   3. Audrey Teisseire                                2023-02-27
 *   4. Dr. Leonie von Terzi                            2023-06-11
 *   5. Anton Kötsche                                   2023-10-24
 *   6. Dr. Soumi Dutta (LMU)                           2023-11-13
 *   7. Dr. Soumi Dutta (DWD)                           2024-10-21
 *   8. Dr. Leonie von Terzi & Dr. Stefan Kneifel        2025-07-28
 *   9. Paul Ockenfuß                                   2025-09-21
 *  10. Dr. Martin Radenz                                2026-07-13
 *
 * `card-grid-layout.spec.ts`'s own case-study-derived tests assert this
 * exact rendered order.
 */
export const CaseStudyResearchStays: Story = {
  render: () => {
    const researchers: {
      name: string;
      affiliation: string;
      place: string;
      period: string;
      funder: string;
      startDate: string;
    }[] = [
      {
        name: "Paul Ockenfuß",
        affiliation: "Leipzig University, Germany",
        place: "University of Reading, UK",
        period: "21.09.2025 – 10.10.2025",
        funder: "SPP2115",
        startDate: "2025-09-21",
      },
      {
        name: "Dr. Martin Radenz",
        affiliation: "Leipzig University, Germany",
        place: "University of Colorado Boulder, USA",
        period: "13.07.2026 – 31.07.2026",
        funder: "DFG",
        startDate: "2026-07-13",
      },
      {
        name: "Junghwa Lee",
        affiliation: "Leipzig University, Germany",
        place: "University of Bonn, Germany",
        period: "16.06.2019 – 30.06.2019",
        funder: "DFG",
        startDate: "2019-06-16",
      },
      {
        name: "Dr. Soumi Dutta (DWD)",
        affiliation: "Leipzig University, Germany",
        place: "Deutscher Wetterdienst, Germany",
        period: "21.10.2024 – 08.11.2024",
        funder: "SPP2115",
        startDate: "2024-10-21",
      },
      {
        name: "Anton Kötsche",
        affiliation: "Leipzig University, Germany",
        place: "University of Cologne, Germany",
        period: "24.10.2023 – 10.11.2023",
        funder: "DFG",
        startDate: "2023-10-24",
      },
      {
        name: "Prof. Dr. Johannes Quaas",
        affiliation: "Leipzig University, Germany",
        place: "Kochi University of Technology, Japan",
        period: "Winter Term 2019/2020",
        funder: "SPP2115",
        startDate: "2019-10-01",
      },
      {
        name: "Dr. Leonie von Terzi & Dr. Stefan Kneifel",
        affiliation: "University of Cologne, Germany",
        place: "University of Reading, UK",
        period: "28.07.2025 – 15.08.2025",
        funder: "SPP2115",
        startDate: "2025-07-28",
      },
      {
        name: "Audrey Teisseire",
        affiliation: "Leipzig University, Germany",
        place: "University of Oklahoma, USA",
        period: "27.02.2023 – 17.03.2023",
        funder: "SPP2115",
        startDate: "2023-02-27",
      },
      {
        name: "Dr. Soumi Dutta (LMU)",
        affiliation: "Leipzig University, Germany",
        place: "Ludwig Maximilian University of Munich, Germany",
        period: "13.11.2023 – 01.12.2023",
        funder: "SPP2115",
        startDate: "2023-11-13",
      },
      {
        name: "Dr. Leonie von Terzi",
        affiliation: "University of Cologne, Germany",
        place: "Kochi University of Technology, Japan",
        period: "11.06.2023 – 23.06.2023",
        funder: "SPP2115",
        startDate: "2023-06-11",
      },
    ];

    const spec: RealElementSpec = {
      name: "card-grid",
      attrs: {
        columns: "5",
        "min-card-width": "220",
        gap: "28",
        sort: "asc",
        "sort-by": "start-date",
        "sort-type": "date",
      },
      children: researchers.map((r) => ({
        name: "card",
        attrs: {
          image: IMG,
          alt: `${r.name}'s host institution`,
          title: r.name,
          subtitle: `(${r.affiliation})`,
          variant: "flush",
          "image-fit": "fill",
          radius: "14",
          "load-animation": "fade-up",
          "hover-effect": "lift zoom",
          "data-start-date": r.startDate,
        },
        children: [
          metadataSection("Place", r.place),
          metadataSection("Time Period", r.period),
          metadataSection("Funded by", r.funder),
        ],
      })),
    };
    return <RealElement spec={spec} />;
  },
};

/**
 * Case study 2: RealPEP Projects. Proves the SAME three generic
 * components (no domain-specific card) express a materially different
 * design: inset cards, `#eeeeee` background, sorting disabled entirely
 * (authored order P1/P2/P3/P4/C1 is preserved exactly).
 *
 * Each project gets THREE separate, independently subgrid-aligned
 * `card-section`s - description, an "Core Objectives:" heading, and the
 * objectives list itself - not one section holding both the heading and
 * the list. Splitting them is what lets a project with a longer
 * description (or more objectives) grow only ITS OWN description (or
 * objectives-list) track without also pushing every other project's
 * "Core Objectives:" heading out of alignment with its row-mates', which
 * a single combined section could never achieve (subgrid aligns whole
 * sections, not their internal sub-parts).
 */
export const CaseStudyRealPEPProjects: Story = {
  render: () => {
    const projects = [
      {
        id: "P1",
        title: "Quantitative Precipitation Estimation",
        description:
          "Physics-based QPE using polarimetric radars and commercial microwave links.",
        objectives: [
          "Full exploitation of radar polarimetry",
          "Improved processing of CML data",
        ],
      },
      {
        id: "P2",
        title: "Data Fusion and Merging",
        description:
          "Merging CML and radar data into a unified precipitation product.",
        objectives: [
          "Merging CML and radar data",
          "Uncertainty quantification",
        ],
      },
      {
        id: "P3",
        title: "Hydrological Applications",
        description:
          "Applying improved precipitation products to hydrological modeling.",
        objectives: ["Flood forecasting", "Urban drainage modeling"],
      },
      {
        id: "P4",
        title: "Machine Learning Retrieval",
        description:
          "ML-based retrieval algorithms for precipitation nowcasting.",
        objectives: ["Neural network retrieval", "Nowcasting evaluation"],
      },
      {
        id: "C1",
        title: "Coordination and Outreach",
        description:
          "Cross-project coordination, data management, and public outreach.",
        objectives: ["Data management plan", "Public outreach events"],
      },
    ];

    const spec: RealElementSpec = {
      name: "card-grid",
      attrs: { "min-card-width": "300", gap: "30" },
      children: projects.map((p) => ({
        name: "card",
        attrs: {
          image: IMG,
          alt: `${p.title} illustration`,
          title: `${p.id}: ${p.title}`,
          variant: "inset",
          background: "#eeeeee",
          radius: "10",
          "image-fit": "cover",
          "load-animation": "fade-up",
          "hover-effect": "lift",
        },
        children: [
          { name: "card-section", html: `<p>${p.description}</p>` },
          {
            name: "card-section",
            html: "<p><strong>Core Objectives:</strong></p>",
          },
          {
            name: "card-section",
            html: `<ul>${p.objectives.map((o) => `<li>${o}</li>`).join("")}</ul>`,
          },
        ],
      })),
    };
    return <RealElement spec={spec} />;
  },
};
