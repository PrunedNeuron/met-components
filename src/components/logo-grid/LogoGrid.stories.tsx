import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

const meta = {
  ...componentMeta("logo-grid"),
  title: "Components/Layout & content/Logo grid",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const PartnerLogos: Story = exampleStory("logo-grid", "partners");
export const FiveColumnGroup: Story = exampleStory("logo-grid", "five-columns");
export const Mobile393: Story = exampleStory("logo-grid", "partners", {
  name: "Partner logos at 393px",
  decorators: [atWidth(393)],
});
