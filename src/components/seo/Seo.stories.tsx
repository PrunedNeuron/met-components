import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta } from "../docs/builder/stories";
import { descriptor } from "../docs/descriptors";

const meta = {
  ...componentMeta("seo"),
  title: "Components/Layout & content/Page SEO metadata",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The start page's JSON-LD for the "Research programme" preset - the shape
 * the plugin writes into `<head>` (action.php injectStructuredData()). Every
 * other page carries the same WebSite node, whose `publisher` references
 * the organization by `@id`.
 */
const SAMPLE_GRAPH = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": "https://example.org/start",
  url: "https://example.org/start",
  isPartOf: {
    "@type": "WebSite",
    "@id": "https://example.org/#website",
    name: "PROM",
    url: "https://example.org/",
    alternateName: "Polarimetric Radar Observations meet Atmospheric Modelling",
    inLanguage: "en",
    publisher: {
      "@type": "ResearchProject",
      "@id": "https://example.org/#organization",
    },
  },
  inLanguage: "en",
  name: "Polarimetric Radar Observations meet Atmospheric Modelling",
  mainEntity: {
    "@type": "ResearchProject",
    "@id": "https://example.org/#organization",
    name: "Polarimetric Radar Observations meet Atmospheric Modelling",
    url: "https://example.org/start",
    mainEntityOfPage: {
      "@id": "https://example.org/start",
    },
    alternateName: ["PROM", "SPP 2115"],
    member: [
      {
        "@type": "OrganizationRole",
        roleName: "Host institution",
        member: {
          "@type": "Organization",
          name: "University of Bonn",
        },
      },
    ],
    identifier: "SPP 2115",
    funder: {
      "@type": "Organization",
      name: "Deutsche Forschungsgemeinschaft (DFG)",
    },
    keywords: "radar polarimetry, clouds, precipitation",
    logo: "https://example.org/_media/add/dfg_priority_2115_prom.jpeg",
  },
  about: {
    "@id": "https://example.org/#organization",
  },
};

const PRE = {
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
  padding: "1rem",
  background: "#f6f8fa",
} as const;

/** `<met seo>` renders nothing in the page body; this documents its source and head output. */
export const ResearchProgramme: Story = {
  render: () => (
    <article
      style={{
        maxWidth: "48rem",
        padding: "1.5rem",
        border: "1px solid #dfe3e7",
        borderRadius: "0.75rem",
      }}
    >
      <h2 style={{ marginTop: 0 }}>Metadata only</h2>
      <p>
        <code>&lt;met seo&gt;</code> is read during server rendering. It adds
        JSON-LD plus Open Graph and Twitter tags to the document head, no page
        content and no JavaScript. On the start page it also names the site and
        its publisher for every other page.
      </p>
      <h3>Source</h3>
      <pre style={PRE}>{descriptor("seo").presets[0]?.markup}</pre>
      <h3>JSON-LD in the start page's head</h3>
      <pre style={PRE}>{JSON.stringify(SAMPLE_GRAPH, null, 2)}</pre>
      <p style={{ marginBottom: 0 }}>
        Keep the logo separate from the representative and social preview
        images, and use only verified dates, identifiers and identity links.
      </p>
    </article>
  ),
};
