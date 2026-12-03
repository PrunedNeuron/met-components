import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta } from "../docs/builder/stories";

const meta = {
  ...componentMeta("seo"),
  title: "Components/Layout & content/Page SEO metadata",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** SEO is intentionally invisible in the page body; this story documents its authored source and output. */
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
        <code>&lt;met seo&gt;</code> is collected during server rendering and
        emits JSON-LD plus Open Graph and Twitter metadata in the document head.
        It adds no visible page content and does not require JavaScript.
      </p>
      <pre
        style={{ overflowX: "auto", padding: "1rem", background: "#f6f8fa" }}
      >
        {`<met seo entity="ResearchProject"
  name="Research programme name"
  institution="University of Bonn"
  logo="programme-logo.png"
  social-image="social-card.jpg">`}
      </pre>
      <p style={{ marginBottom: 0 }}>
        Keep the organization logo separate from the representative and social
        preview images. Use only verified dates, identifiers and identity links.
      </p>
    </article>
  ),
};
