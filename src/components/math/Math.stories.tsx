import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Math stories.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met math> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("math"),
  title: "Components/Scientific/Math",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Inline: Story = exampleStory("math", "inline");
export const Display: Story = exampleStory("math", "display");
/** Invalid LaTeX degrades to readable source instead of breaking the page. */
export const InvalidTex: Story = exampleStory("math", "invalid");
export const Hydrostatic: Story = exampleStory("math", "hydrostatic");
export const Piecewise: Story = exampleStory("math", "cases");
/** Page-wide numbering: `\label` in one element, `\eqref` in another. */
export const NumberedEquations: Story = exampleStory("math", "numbered");
/** `\ce` loads the chemistry package only on a page that uses it. */
export const Chemistry: Story = exampleStory("math", "chemistry");
/** `$...$` and `$$...$$` inside component text; prices stay text. */
export const DollarDelimiters: Story = exampleStory("math", "delimiters");
/** `ams` numbering, starred forms, `numbered` overrides and row references. */
export const NumberingControl: Story = exampleStory(
  "math",
  "numbering-control",
);
/** `tag` and `align` attributes. */
export const TagAndAlign: Story = exampleStory("math", "tag-and-align");
/** gensymb, cancel, color and boldsymbol, each loaded on demand. */
export const UnitsAndSymbols: Story = exampleStory("math", "units-symbols");
/** A repeated `\label` reports `met-math-error` and still renders. */
export const DuplicateLabel: Story = exampleStory("math", "duplicate-label");
