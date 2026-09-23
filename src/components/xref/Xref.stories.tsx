import type { Meta, StoryObj } from "@storybook/react-vite";
import { xrefContract } from "../../contracts/xref.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement } from "../docs/RealElement";
import { Xref, type XrefProps } from "./Xref";

const meta = {
  title: "Xref",
  component: Xref,
  args: {
    target: "fig-2026-turbulence",
    text: "Fig. 2",
    preview: true,
    smooth: true,
    highlight: true,
  },
  argTypes: contractToArgTypes(xrefContract),
  render: (args: XrefProps) => (
    <div style={{ maxWidth: 760, lineHeight: 1.7 }}>
      <p>
        The turbulent layer enhances aggregation and riming (see{" "}
        <RealElement
          spec={{
            name: "xref",
            attrs: {
              target: args.target,
              ...(args.text ? { text: args.text } : {}),
              ...(args.preview === undefined
                ? {}
                : { preview: String(args.preview) }),
              ...(args.smooth === undefined
                ? {}
                : { smooth: String(args.smooth) }),
              ...(args.highlight === undefined
                ? {}
                : { highlight: String(args.highlight) }),
            },
          }}
        />
        ).
      </p>
      <RealElement
        spec={{
          name: "figure",
          attrs: {
            id: "fig-2026-turbulence",
            src: "/images/split-luminance.png",
            title: "Figure 2",
            caption:
              "Conceptual diagram of suspected dominant microphysical processes inside the turbulent layer.",
            width: "620",
          },
        }}
      />
    </div>
  ),
} satisfies Meta<typeof Xref>;

export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
