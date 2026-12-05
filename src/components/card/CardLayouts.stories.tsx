import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth } from "../docs/builder/stories";
import { sample } from "../docs/sampleAssets";

/**
 * The card's orthogonal axes (appearance, density, layout, media position,
 * presets, badge) and the grid's layouts (list, editorial, max width, span),
 * plus the section's content variants. Plain custom elements rather than
 * documentation examples, so they need no DokuWiki fixture; every story is
 * also covered by tests/browser/card-*.spec.ts.
 */
const meta = {
  title: "Components/Layout & content/Card axes and layouts",
  parameters: { layout: "padded" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const radar = (i: number) => sample(`radar-${i}.svg`);

export const AppearanceAndDensity: Story = {
  render: () => (
    <met-card-grid min-card-width="200">
      <met-card
        title="Outlined, compact"
        appearance="outlined"
        density="compact"
      >
        <met-card-section>
          A border, no shadow, tighter spacing.
        </met-card-section>
      </met-card>
      <met-card
        title="Elevated, comfortable"
        appearance="elevated"
        density="comfortable"
      >
        <met-card-section>A stronger shadow, roomier spacing.</met-card-section>
      </met-card>
      <met-card
        title="Minimal, centred"
        appearance="minimal"
        text-align="center"
      >
        <met-card-section>No surface at all.</met-card-section>
      </met-card>
    </met-card-grid>
  ),
};

export const MediaPositions: Story = {
  render: () => (
    <met-card-grid layout="list">
      <met-card
        image={radar(1)}
        alt="Radar image"
        title="Beside the text"
        subtitle="layout=horizontal"
        layout="horizontal"
        media-width="35%"
      >
        <met-card-section>
          The image sits at the start; the text fills the rest.
        </met-card-section>
      </met-card>
      <met-card
        image={radar(2)}
        alt="Radar image"
        title="Adapts to its width"
        subtitle="layout=auto, media-position=end"
        layout="auto"
        media-position="end"
      >
        <met-card-section>
          Stacks when narrow, sits beside the text when the card is wide.
        </met-card-section>
      </met-card>
      <met-card
        image={radar(3)}
        alt="Radar image"
        title="Behind the text"
        subtitle="media-position=overlay"
        media-position="overlay"
      >
        <met-card-section>
          The image fills the card under a scrim.
        </met-card-section>
      </met-card>
      <met-card
        image={radar(4)}
        alt="Radar image"
        title="Below the text"
        subtitle="media-position=bottom"
        media-position="bottom"
      >
        <met-card-section>The image comes last.</met-card-section>
      </met-card>
    </met-card-grid>
  ),
};

export const MediaPositionsNarrow: Story = {
  ...MediaPositions,
  decorators: [atWidth(390)],
};

export const Presets: Story = {
  render: () => (
    <met-card-grid min-card-width="220">
      <met-card
        preset="project"
        title="Project"
        subtitle="elevated, whole card is the link"
        href="https://example.org/project"
        badge="Active"
      >
        <met-card-section>Click anywhere on the card.</met-card-section>
      </met-card>
      <met-card preset="stat" title="Stat" subtitle="centred, outlined">
        <met-card-section variant="stats">
          <ul>
            <li>
              <strong>42</strong> papers
            </li>
            <li>
              <strong>7</strong> grants
            </li>
          </ul>
        </met-card-section>
      </met-card>
      <met-card
        preset="profile"
        image={radar(5)}
        alt="Portrait"
        title="Profile"
        subtitle="round portrait"
      >
        <met-card-section>Centred, outlined.</met-card-section>
      </met-card>
      <met-card
        preset="publication"
        title="Publication"
        subtitle="compact, outlined"
      >
        <met-card-section variant="metadata" label="Year">
          2024
        </met-card-section>
      </met-card>
    </met-card-grid>
  ),
};

export const EditorialGrid: Story = {
  render: () => (
    <met-card-grid layout="editorial" min-card-width="200">
      <met-card title="Featured" appearance="elevated">
        <met-card-section>
          The first card is wider on a wide grid.
        </met-card-section>
      </met-card>
      <met-card title="Second">
        <met-card-section>Normal width.</met-card-section>
      </met-card>
      <met-card title="Third">
        <met-card-section>Normal width.</met-card-section>
      </met-card>
      <met-card title="Fourth" span={2}>
        <met-card-section>An explicit span of two.</met-card-section>
      </met-card>
    </met-card-grid>
  ),
};

export const EditorialGridNarrow: Story = {
  ...EditorialGrid,
  decorators: [atWidth(390)],
};

export const ContentVariants: Story = {
  render: () => (
    <met-card-grid>
      <met-card title="Section content variants">
        <met-card-section variant="tags">
          <ul>
            <li>radar</li>
            <li>polarimetry</li>
            <li>clouds</li>
          </ul>
        </met-card-section>
        <met-card-section variant="stats">
          <ul>
            <li>
              <strong>42</strong> papers
            </li>
            <li>
              <strong>7</strong> grants
            </li>
          </ul>
        </met-card-section>
        <met-card-section variant="quote">
          <p>Measurements first, models second.</p>
        </met-card-section>
        <met-card-section variant="actions">
          <a href="https://example.org/data">Data</a>
          <a href="https://example.org/paper">Paper</a>
        </met-card-section>
      </met-card>
    </met-card-grid>
  ),
};
