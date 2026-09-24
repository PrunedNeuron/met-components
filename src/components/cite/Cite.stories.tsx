import type { Meta, StoryObj } from "@storybook/react-vite";
import { citeContract } from "../../contracts/cite.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement } from "../docs/RealElement";
import { Cite, type CiteProps } from "./Cite";

const meta = {
  title: "Cite",
  component: Cite,
  args: {
    ref: "ref-kotsche-2026",
    mode: "parenthetical",
    preview: true,
    smooth: true,
    highlight: true,
  },
  argTypes: contractToArgTypes(citeContract),
  render: (args: CiteProps) => (
    <p style={{ maxWidth: 720, lineHeight: 1.7 }}>
      Addressing this research gap forms the second study during CORSIPP,
      published in ACP{" "}
      <RealElement
        spec={{
          name: "cite",
          attrs: Object.fromEntries(
            Object.entries({
              ref: args.ref,
              mode: args.mode,
              text: args.text,
              preview:
                args.preview === undefined ? undefined : String(args.preview),
              smooth:
                args.smooth === undefined ? undefined : String(args.smooth),
              highlight:
                args.highlight === undefined
                  ? undefined
                  : String(args.highlight),
            }).filter(
              (entry): entry is [string, string] => entry[1] !== undefined,
            ),
          ),
        }}
      />
      .
      <RealElement
        spec={{
          name: "reference",
          attrs: {
            id: "ref-kotsche-2026",
            "author-short": "Kötsche et al.",
            year: "2026",
            authors: "Kötsche, A.; Maahn, M.; Ettrichrätz, V.; Kalesse-Los, H.",
            "publication-title":
              "Snow microphysical processes in orographic turbulence",
            "container-title": "Atmospheric Chemistry and Physics",
            volume: "26",
            issue: "4",
            pages: "3277–3297",
            doi: "10.5194/acp-26-3277-2026",
          },
          html: "Kötsche, A., M. Maahn, V. Ettrichrätz, and H. Kalesse-Los, 2026: Snow microphysical processes in orographic turbulence.",
        }}
      />
    </p>
  ),
} satisfies Meta<typeof Cite>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Narrative: Story = { args: { mode: "narrative" } };
export const TextOverride: Story = {
  args: { text: "Kötsche et al. (2026)" },
};
export const PreviewOpen: Story = {
  name: "Preview open (keyboard focus)",
  play: async ({ canvasElement }) => {
    await customElements.whenDefined("met-cite");
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    canvasElement
      .querySelector("met-cite")
      ?.shadowRoot?.querySelector<HTMLElement>("a")
      ?.focus();
  },
};
