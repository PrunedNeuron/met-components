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
 * Data is transcribed verbatim from the real page this replaces
 * (spp2115's "External Research Stays") - names, affiliations, places,
 * periods, funder, and target URLs all match the source exactly,
 * including that BOTH "Dr. Soumi Dutta" entries share the identical name
 * and affiliation ("University of Cologne") in the source itself - only
 * their own Place/Time-Period distinguish them, never a name suffix.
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
 *   6. Dr. Soumi Dutta (LMU stay)                      2023-11-13
 *   7. Dr. Soumi Dutta (DWD stay)                      2024-10-21
 *   8. Dr. Leonie von Terzi & Dr. Stefan Kneifel        2025-07-28
 *   9. Paul Ockenfuß                                   2025-09-21
 *  10. Dr. Martin Radenz                                2026-07-13
 *
 * `card-grid-layout.spec.ts`'s own case-study-derived tests assert this
 * exact rendered order.
 */
export const CaseStudyResearchStays: Story = {
  parameters: { a11y: { test: "error" } },
  render: () => {
    const researchers: {
      name: string;
      affiliation: string;
      place: string;
      period: string;
      funder: string;
      startDate: string;
      href: string;
    }[] = [
      {
        name: "Paul Ockenfuß",
        affiliation: "Ludwig-Maximilians-University of Munich (LMU)",
        place: "University of Helsinki, Finland",
        period: "21.09.2025 – 19.10.2025",
        funder: "PROM Network Funds",
        startDate: "2025-09-21",
        href: "https://www2.meteo.uni-bonn.de/spp2115/doku.php?id=excursions:university_of_helsinki_research_stay",
      },
      {
        name: "Dr. Martin Radenz",
        affiliation: "Leibniz Institute for Tropospheric Research (TROPOS)",
        place: "Ludwig-Maximilians-University of Munich (LMU), Germany",
        period: "13.07.2026 – 24.07.2026",
        funder: "PROM Network Funds",
        startDate: "2026-07-13",
        href: "https://www2.meteo.uni-bonn.de/spp2115/doku.php?id=excursions:lmu_martin_radenz",
      },
      {
        name: "Junghwa Lee",
        affiliation: "Leibniz Institute for Tropospheric Research (TROPOS)",
        place: "Kochi University of Technology, Japan",
        period: "16.06.2019 – 28.06.2019",
        funder: "PROM Network Funds",
        startDate: "2019-06-16",
        href: "https://www2.meteo.uni-bonn.de/spp2115/doku.php?id=excursions:kochi_university_research_stay",
      },
      {
        name: "Dr. Soumi Dutta",
        affiliation: "University of Cologne",
        place: "Deutscher Wetterdienst (DWD), Offenbach, Germany",
        period: "21.10.2024 – 25.10.2024",
        funder: "PROM Network Funds",
        startDate: "2024-10-21",
        href: "https://www2.meteo.uni-bonn.de/spp2115/doku.php?id=excursions:dwd_soumi_dutta",
      },
      {
        name: "Anton Kötsche",
        affiliation: "University of Leipzig",
        place: "University of Oklahoma, USA",
        period: "24.10.2023 – 08.11.2023",
        funder: "PROM Network Funds",
        startDate: "2023-10-24",
        href: "https://www2.meteo.uni-bonn.de/spp2115/doku.php?id=excursions:oklahoma_university_research_stay",
      },
      {
        name: "Prof. Dr. Johannes Quaas",
        affiliation: "University of Leipzig",
        place: "NASA Goddard Institute for Space Studies, New York, USA",
        period: "Winter Term 2019/2020",
        funder: "PROM Network Funds",
        startDate: "2019-10-01",
        href: "https://www2.meteo.uni-bonn.de/spp2115/doku.php?id=excursions:nasa_giss_research_stay",
      },
      {
        name: "Dr. Leonie von Terzi & Dr. Stefan Kneifel",
        affiliation: "Ludwig-Maximilians-University of Munich (LMU)",
        place: "Johannes Gutenberg University of Mainz, Germany",
        period: "28.07.2025 – 01.08.2025",
        funder: "PROM Network Funds",
        startDate: "2025-07-28",
        href: "https://www2.meteo.uni-bonn.de/spp2115/doku.php?id=excursions:mainz_vonterzi_kneifel",
      },
      {
        name: "Audrey Teisseire",
        affiliation: "Leibniz Institute for Tropospheric Research (TROPOS)",
        place: "École Polytechnique Fédérale de Lausanne (EPFL), Switzerland",
        period: "27.02.2023 – 27.03.2023",
        funder: "PROM Network Funds",
        startDate: "2023-02-27",
        href: "https://www2.meteo.uni-bonn.de/spp2115/doku.php?id=excursions:epfl_research_stay_audrey",
      },
      {
        name: "Dr. Soumi Dutta",
        affiliation: "University of Cologne",
        place: "Ludwig-Maximilians-University of Munich (LMU), Germany",
        period: "13.11.2023 – 17.11.2023",
        funder: "PROM Network Funds",
        startDate: "2023-11-13",
        href: "https://www2.meteo.uni-bonn.de/spp2115/doku.php?id=excursions:lmu_soumi_dutta",
      },
      {
        name: "Dr. Leonie von Terzi",
        affiliation: "Ludwig-Maximilians-University of Munich (LMU)",
        place: "École Polytechnique Fédérale de Lausanne (EPFL), Switzerland",
        period: "11.06.2023 – 30.06.2023",
        funder: "PROM Network Funds",
        startDate: "2023-06-11",
        href: "https://www2.meteo.uni-bonn.de/spp2115/doku.php?id=excursions:epfl_research_stay",
      },
    ];

    const spec: RealElementSpec = {
      name: "card-grid",
      attrs: {
        columns: "5",
        "min-card-width": "220",
        gap: "24",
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
          href: r.href,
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
    // 98%, not the full available width, so the grid still reads as a
    // contained page column (matching the original hand-built page)
    // rather than edge-to-edge - a Storybook-demo-only presentational
    // wrapper, not a runtime component API.
    return (
      <div style={{ width: "98%", margin: "0 auto" }}>
        <RealElement spec={spec} />
      </div>
    );
  },
};

/**
 * Case study 2: RealPEP Projects. Proves the SAME three generic
 * components (no domain-specific card) express a materially different
 * design: inset cards, `#eeeeee` background, sorting disabled entirely
 * (authored order P1/P2/P3/P4/C1 is preserved exactly).
 *
 * Data - titles, descriptions, objectives, and target URLs - is
 * transcribed verbatim from the real page this replaces (RealPEP's
 * "Projects" page): P1 Quantitative Precipitation Estimation (QPE), P2
 * Quantitative Precipitation Nowcasting (QPN), P3 Quantitative
 * Precipitation Forecasting (QPF), P4 Flash Flood Prediction (FFP), C1
 * Infrastructure.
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
  parameters: { a11y: { test: "error" } },
  render: () => {
    const projects = [
      {
        id: "P1",
        title: "Quantitative Precipitation Estimation (QPE)",
        description:
          "Physics-based QPE using polarimetric radars and commercial microwave links.",
        objectives: [
          "Full exploitation of radar polarimetry",
          "Improved processing of CML data",
          "Merging of CML and radar data and exploiting CML for constraining polarimetric QPE algorithms",
        ],
        href: "https://www2.meteo.uni-bonn.de/realpep/doku.php?id=projects:QPE",
      },
      {
        id: "P2",
        title: "Quantitative Precipitation Nowcasting (QPN)",
        description: "Object-based weather analysis and Nowcasting.",
        objectives: [
          "Extrapolate trends of the cells' velocity, shape, intensity, and size in time",
          "Exploit the information of especially polarimetry-based process descriptors on future developments",
        ],
        href: "https://www2.meteo.uni-bonn.de/realpep/doku.php?id=projects:QPN",
      },
      {
        id: "P3",
        title: "Quantitative Precipitation Forecasting (QPF)",
        description:
          "Assimilation of polarimetric information and observation-based nowcasted fields in numerical weather prediction.",
        objectives: [
          "Polarimetric moments and radar-derived mixing ratios",
          "Gridded information from 3D composite",
          "Nowcasted fields",
        ],
        href: "https://www2.meteo.uni-bonn.de/realpep/doku.php?id=projects:QPF",
      },
      {
        id: "P4",
        title: "Flash Flood Prediction (FFP)",
        description:
          "Evaluation of QPE and QPN improvements in a flash flood nowcasting framework with data assimilation.",
        objectives: [
          "Evaluate QPE/QPN/QPF data improved by P1, P2, and P3",
          "Apply a physically based hydrological model",
          "Improve real-time data assimilation of discharge and soil moisture",
        ],
        href: "https://www2.meteo.uni-bonn.de/realpep/doku.php?id=projects:Hydro",
      },
      {
        id: "C1",
        title: "Infrastructure",
        description:
          "Multi-Sensor Compositing for Hydrometeor Classification, High-Impact Weather, Nowcasting and Data Assimilation.",
        objectives: [
          "Build and maintain a data collection and exploitation platform that mirrors the current status of best practice to organize, exchange, and implement data and algorithms between projects",
          "Fundamental research in convection initiation",
        ],
        href: "https://www2.meteo.uni-bonn.de/realpep/doku.php?id=projects:Infrastructure",
      },
    ];

    const spec: RealElementSpec = {
      name: "card-grid",
      attrs: {
        "min-card-width": "300",
        gap: "30",
        // The original page's larger title scale - set once here via
        // cardDefaults rather than repeated on every card's own
        // attributes, matching the same "grid-wide default, per-card
        // explicit value only when it needs to differ" precedent this
        // grid already relies on for variant/background/etc. below.
        "card-defaults": JSON.stringify({ titleSize: "1.25rem" }),
      },
      children: projects.map((p) => ({
        name: "card",
        attrs: {
          image: IMG,
          alt: `${p.title} illustration`,
          title: `${p.id}: ${p.title}`,
          href: p.href,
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
            attrs: { variant: "emphasis" },
            html: "<p>Core Objectives:</p>",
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
