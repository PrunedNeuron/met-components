import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

const meta = {
  ...componentMeta("hero"),
  title: "Components/Layout & content/Homepage hero",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Centered: Story = exampleStory("hero", "centered");
export const WideIntro: Story = exampleStory("hero", "wide-intro");
export const Mobile393: Story = exampleStory("hero", "centered", {
  name: "Centered at 393px",
  decorators: [atWidth(393)],
});
