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
    return <RealElement spec={spec} style={{ display: "block" }} />;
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
        name: "Anton Kötsche",
        affiliation: "Leipzig University, Germany",
        place: "University of Cologne, Germany",
        period: "01.09.2025 – 30.09.2025",
        funder: "DFG",
        startDate: "2025-09-01",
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
        name: "Audrey Teisseire",
        affiliation: "Leipzig University, Germany",
        place: "University of Oklahoma, USA",
        period: "01.12.2025 – 20.12.2025",
        funder: "SPP2115",
        startDate: "2025-12-01",
      },
      {
        name: "Junghwa Lee",
        affiliation: "Leipzig University, Germany",
        place: "University of Bonn, Germany",
        period: "01.03.2025 – 31.03.2025",
        funder: "DFG",
        startDate: "2025-03-01",
      },
      {
        name: "Dr. Leonie von Terzi",
        affiliation: "University of Cologne, Germany",
        place: "Kochi University of Technology, Japan",
        period: "16.06.2025 – 28.06.2025",
        funder: "SPP2115",
        startDate: "2025-06-16",
      },
      {
        name: "Paul Ockenfß",
        affiliation: "Leipzig University, Germany",
        place: "University of Reading, UK",
        period: "21.09.2025 – 10.10.2025",
        funder: "SPP2115",
        startDate: "2025-09-21",
      },
      {
        name: "Dr. Leonie von Terzi & Dr. Stefan Kneifel",
        affiliation: "University of Cologne, Germany",
        place: "University of Reading, UK",
        period: "28.07.2025 – 15.08.2025",
        funder: "SPP2115",
        startDate: "2025-07-28",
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
    return <RealElement spec={spec} style={{ display: "block" }} />;
  },
};

/**
 * Case study 2: RealPEP Projects. Proves the SAME three generic
 * components (no domain-specific card) express a materially different
 * design: inset cards, `#eeeeee` background, sorting disabled entirely
 * (authored order P1/P2/P3/P4/C1 is preserved exactly).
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
            html: `<p><strong>Core Objectives:</strong></p><ul>${p.objectives
              .map((o) => `<li>${o}</li>`)
              .join("")}</ul>`,
          },
        ],
      })),
    };
    return <RealElement spec={spec} style={{ display: "block" }} />;
  },
};
