import type { PropContractEntry } from "../../../contracts/componentContract";
import type { PropInfo } from "../model/contractIndex";

/**
 * Documentation descriptors - the small, typed, docs-only layer that
 * complements the production contracts (src/contracts/) with what a
 * contract cannot know: how to group and present props in a builder,
 * realistic examples, child templates for composition editing, and the
 * parent context a structural child is shown in. Everything factual (prop
 * names, kinds, enum values, bounds, defaults, events, CSS API, content
 * models) is read from the contract, never repeated here.
 */

export type ComponentCategory = "Media" | "Layout & content" | "Scientific";

export type PropGroup =
  | "Content"
  | "Accessibility"
  | "Appearance"
  | "Layout"
  | "Behavior"
  | "Interaction"
  | "Advanced"
  | "Compatibility";

export const PROP_GROUP_ORDER: PropGroup[] = [
  "Content",
  "Layout",
  "Appearance",
  "Behavior",
  "Interaction",
  "Accessibility",
  "Advanced",
  "Compatibility",
];

/** Editor widget for one prop. `auto` derives it from the contract entry. */
export type ControlSpec =
  | { type: "auto" }
  | { type: "color" }
  | { type: "textarea"; rows?: number }
  | { type: "tokens"; options: readonly string[] }
  | { type: "json"; placeholder?: string }
  /** FigureGrid's `images` - a structured list editor. */
  | { type: "imageList" };

/** A documentation example: DokuWiki source is the authoring format (parsed into the shared model). */
export type DocExample = {
  /** Unique within its scope; the global id is `scope/id`. */
  id: string;
  title: string;
  description?: string;
  markup: string;
  /** Preview height hint (px) for tall content. */
  height?: number;
  /** Fixture expectation when the example deliberately shows DokuWiki-only content. */
  expect?: "supported" | "unsupported";
};

export type ComponentDocDescriptor = {
  /** Contract name. */
  name: string;
  /** Human title used in navigation, e.g. "Figure grid". */
  title: string;
  category: ComponentCategory;
  /** One sentence: what it is and when to use it. */
  summary: string;
  related: string[];
  /** Overrides of the inferred prop group, by camelCase prop name. */
  groups?: Record<string, PropGroup>;
  /** Overrides of the inferred control, by camelCase prop name. */
  controls?: Record<string, ControlSpec>;
  /**
   * Props deliberately without a builder control, with the reason. Every
   * contract prop must have a control or an entry here (coverage test).
   */
  limitations?: Record<string, string>;
  /** Playground presets - the first is the default state. */
  presets: DocExample[];
  /** The minimal realistic example for "Quick start". */
  quickStart: DocExample;
  /** Curated examples, referenced from the MDX page by id. */
  examples: DocExample[];
  /**
   * DokuWiki source of a new child, per child component name - what the
   * composition editor inserts for "Add slide", "Add tab", ...
   */
  childTemplates?: Record<string, (index: number) => string>;
  /**
   * For a structural child (Tab, CarouselSlide, Card, CardSection,
   * Reference, table parts): the parent it is documented inside.
   */
  contextOf?: string;
};

// --- inference from contract metadata --------------------------------------

const GROUP_RULES: [RegExp, PropGroup][] = [
  [/^(alt|decorative)$/, "Accessibility"],
  [
    /^(src|title|subtitle|caption|label|tex|text|image|images|body|lightboxCaption|actionLabel|ref|target|id|authorShort|year|yearSuffix|authors|publicationTitle|containerTitle|volume|issue|pages|doi|url|type|bibtexKey|source|credit|license)$/,
    "Content",
  ],
  [/^(href)$/, "Content"],
  [/(hover|Animation|transition|Transition)/, "Interaction"],
  [
    /^(width|maxWidth|minWidth|columns|layout|position|fit|ratio|align|orientation|wrap|padding|contentPadding|gap|columnGap|rowGap|minCardWidth|minItemWidth|targetRowHeight|imageHeight|imageRatio|imageFit|imagePosition|captionPosition|captionAlign|captionMinWidth|captionTextWrap|columnWidths|columnAlign|labelWidth|labelAlign|overflow|density|headingLevel|mediaTrack|fillWidth|justify|case)$/,
    "Layout",
  ],
  [
    /(color|Color|background|Background|border|Border|radius|Radius|shadow|Shadow|variant|Variant|style|Style|font|Font|striped|columnLines|captionDivider|captionOverlay|titleSize)/,
    "Appearance",
  ],
  [
    /^(srcset|sizes|fetchPriority|loading|imageOptimize|imageFidelity|intrinsicWidth|intrinsicHeight|modifiers|figureDefaults|cardDefaults|sortBy|sortType|history|syncUrl|scrollActive|scrollControls|bibtexKey)$/,
    "Advanced",
  ],
];

export function inferGroup(prop: string, entry: PropContractEntry): PropGroup {
  if (entry.deprecated) return "Compatibility";
  for (const [pattern, group] of GROUP_RULES) {
    if (pattern.test(prop)) return group;
  }
  return "Behavior";
}

export function inferControl(info: PropInfo): ControlSpec {
  const { entry, prop } = info;
  if (entry.kind === "string") {
    if (entry.security === "rich-text") return { type: "textarea", rows: 3 };
    if (
      /(^|[a-z])(Color|color)$|^(background|accentColor|borderColor|mediaBackground|headerBackground|textColor|mutedColor)$/.test(
        prop,
      )
    ) {
      return { type: "color" };
    }
  }
  if (entry.kind === "json") return { type: "json" };
  return { type: "auto" };
}
