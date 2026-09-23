import type { Meta, StoryObj } from "@storybook/react-vite";
import { referenceContract } from "../../contracts/reference.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement } from "../docs/RealElement";
import { Reference, type ReferenceProps } from "./Reference";

const meta = {
  title: "Reference entry",
  component: Reference,
  args: {
    id: "ref-kotsche-2026",
    authorShort: "Kötsche et al.",
    year: "2026",
    authors: "Kötsche, A.; Maahn, M.; Ettrichrätz, V.; Kalesse-Los, H.",
    publicationTitle: "Snow microphysical processes in orographic turbulence",
    containerTitle: "Atmospheric Chemistry and Physics",
    volume: "26",
    issue: "4",
    pages: "3277–3297",
    doi: "10.5194/acp-26-3277-2026",
  },
  argTypes: contractToArgTypes(referenceContract),
  render: (args: ReferenceProps) => (
    <RealElement
      spec={{
        name: "reference",
        attrs: {
          id: args.id,
          ...(args.authorShort ? { "author-short": args.authorShort } : {}),
          ...(args.year ? { year: args.year } : {}),
          ...(args.authors ? { authors: args.authors } : {}),
          ...(args.publicationTitle
            ? { "publication-title": args.publicationTitle }
            : {}),
          ...(args.containerTitle
            ? { "container-title": args.containerTitle }
            : {}),
          ...(args.volume ? { volume: args.volume } : {}),
          ...(args.issue ? { issue: args.issue } : {}),
          ...(args.pages ? { pages: args.pages } : {}),
          ...(args.doi ? { doi: args.doi } : {}),
        },
        html: "<p>Kötsche, A., M. Maahn, V. Ettrichrätz, and H. Kalesse-Los, 2026: Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations, <em>Atmospheric Chemistry and Physics</em>, 26(4), 3277–3297.</p>",
      }}
    />
  ),
} satisfies Meta<typeof Reference>;

export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
