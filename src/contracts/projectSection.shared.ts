import type {
  ProjectSectionKind,
  ProjectSectionProps,
} from "../components/project-section/ProjectSection";
import {
  type ComponentContract,
  defineComponentContract,
} from "./componentContract";
import { sectionFrameProps } from "./layout.shared";
import { schemaProps } from "./structuredData.shared";

/**
 * One prop table shared by `<met-project-section>` and its two presets,
 * `<met-project-body>` (`kind="prose"`) and `<met-project-references>`
 * (`kind="references"`). The presets stay their own manifest entries -
 * DokuWiki's `<met project-body>` syntax resolves components by name - but
 * they are the same element with a different `kind` default, so a page can
 * use any of the three tags interchangeably.
 */
export function defineProjectSectionContract<Name extends string>(options: {
  name: Name;
  defaultKind: ProjectSectionKind;
}): ComponentContract<ProjectSectionProps> {
  const { name, defaultKind } = options;
  return defineComponentContract<ProjectSectionProps>()({
    name,
    tag: `met-${name}`,
    dokuwiki: { content: "flow", paragraph: "stack" },
    props: {
      ...schemaProps("the section's heading, as a named part of the page"),
      kind: {
        attribute: "kind",
        kind: "enum",
        values: [
          "prose",
          "references",
          "summary",
          "notes",
          "aside",
          "appendix",
        ],
        default: defaultKind,
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          'What the section holds. `"prose"` - running text, figures and math (the main body); `"references"` - a reference list or `<met-bibliography>`, set slightly smaller, never justified, long DOIs/URLs wrap, and exposed as a `doc-bibliography` landmark; `"summary"` - a highlighted key-findings block on a tinted card; `"notes"` - smaller, muted supplementary notes; `"aside"` - a side remark with an accent rule; `"appendix"` - supplementary material, smaller and separated by a rule.',
      },
      heading: {
        attribute: "heading",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          "Optional visible heading, rendered on the server as a real `<h3>` (see `headingLevel`) with its own anchor id and table-of-contents entry, and used as the section landmark's accessible name. Leave it out when the content already starts with its own heading.",
      },
      headingLevel: {
        attribute: "heading-level",
        kind: "enum",
        values: ["2", "3", "4", "5", "6"],
        default: "3",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Level of the `heading` element - pick the one that keeps the page outline in order (a project title is usually `<h2>`, so sections are `3`, or `4` inside a tab).",
      },
      label: {
        attribute: "label",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          "Accessible name when there is no visible `heading` - turns the section into a named landmark that screen-reader users can jump to.",
      },
      justify: {
        attribute: "justify",
        kind: "boolean",
        default: false,
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          'Justifies and hyphenates the running prose, the way a journal is typeset - hyphenation keeps justified lines evenly spaced instead of stretching them around long words. Lists, headings, tables, figures and bibliographies stay start-aligned (see `justifyScope`), and the text falls back to (hyphenated) start alignment in a very narrow column (see `justifyMin`). An authored `hyphens` overrides the hyphenation. Never applies to `kind="references"`.',
      },
      justifyScope: {
        attribute: "justify-scope",
        kind: "enum",
        values: ["prose", "all"],
        default: "prose",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          'With `justify`: `"prose"` (default) justifies running text only; `"all"` lets everything inside inherit the justification.',
      },
      justifyMin: {
        attribute: "justify-min",
        kind: "enum",
        values: ["none", "sm", "md", "lg"],
        default: "sm",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          'With `justify`: the narrowest column that stays justified (`"sm"` 18rem - the default, `"md"` 24rem, `"lg"` 32rem; `"none"` = always). Narrower columns fall back to start alignment (still hyphenated).',
      },
      hyphens: {
        attribute: "hyphens",
        kind: "enum",
        values: ["auto", "manual", "none"],
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          "Sets `hyphens` on the section's text. `auto` hyphenates long words using the page language - a good companion to `justify` in medium-width columns.",
      },
      measure: {
        attribute: "measure",
        kind: "enum",
        values: ["none", "reading"],
        default: "none",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          '`"none"` (default) lets the text use the full width it is given; `"reading"` caps prose at a comfortable reading measure (about 72 characters) and centers it, while figures, tables and other wide content still use the full width.',
      },
      size: {
        attribute: "size",
        kind: "enum",
        values: ["sm", "md"],
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          'Text size. Unset, it follows `kind`: references and notes are `"sm"` (0.92em, the usual convention for a reference list), everything else `"md"` (the body size).',
      },
      density: {
        attribute: "density",
        kind: "enum",
        values: ["compact", "comfortable"],
        default: "compact",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          '`"compact"` (default) - the site\'s own list spacing (its `--list-item-gap` token, else 0.3em); `"comfortable"` - more room between entries (0.75em), easier to scan on a phone.',
      },
      numbered: {
        attribute: "numbered",
        kind: "boolean",
        default: false,
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          "Numbers the entries of a plain bulleted reference list (`[1]`, `[2]`, ...) instead of bullets, with hanging numbers. A `<met-bibliography>` numbers itself through its own `variant`.",
      },
      surface: {
        attribute: "surface",
        kind: "enum",
        values: ["none", "subtle", "card", "rule"],
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          'Visual surface. Unset, it follows `kind` (`"summary"` gets a card, `"aside"` an accent rule, `"appendix"` a top rule, the rest none). `"subtle"` - a faint tinted panel; `"card"` - a bordered, rounded panel; `"rule"` - a single divider line above.',
      },
      ...sectionFrameProps({}),
      spacing: {
        attribute: "spacing",
        kind: "enum",
        values: ["none", "sm", "md", "lg"],
        default: "md",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          'Vertical space before and after the section (`"md"` 1.5em by default). Collapses to nothing at the very start or end of its container.',
      },
      collapsible: {
        attribute: "collapsible",
        kind: "boolean",
        default: false,
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          "Adds a disclosure button to the `heading` so readers can collapse the section - useful for long reference lists and appendices on a phone. The content stays in the page (crawlers, find-in-page and printing all still see it): a find-in-page match or a link into it opens the section. Needs a `heading`; without one it is ignored.",
      },
      anchor: {
        attribute: "anchor",
        kind: "boolean",
        default: false,
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          "Shows a small `#` link beside the `heading` on hover or keyboard focus - a permalink readers can copy to share this section. Needs a `heading`; without one it is ignored.",
      },
      open: {
        attribute: "open",
        kind: "boolean",
        default: true,
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          'With `collapsible`: whether the section starts expanded (the default). `open="false"` starts it collapsed.',
      },
    },
    cssProperties: [
      {
        name: "--met-project-section-gap",
        description:
          "Vertical space before and after the section - overrides `spacing`.",
      },
      {
        name: "--met-project-section-surface",
        description:
          'Background of the `"subtle"`/`"card"` surfaces (default: the site\'s subtle surface color).',
      },
      {
        name: "--met-project-section-accent",
        description:
          'Accent rule color of `kind="aside"` (default: the accent color).',
      },
      {
        name: "--met-project-body-measure",
        description:
          'Reading measure for `measure="reading"` (default `72ch`).',
      },
      {
        name: "--met-project-references-indent",
        description:
          "Hanging indent of a plain reference list (default: the bibliography's legacy indent).",
      },
      {
        name: "--met-project-references-gap",
        description: "Space between reference entries (overrides `density`).",
      },
      {
        name: "--met-project-references-leading",
        description: "Line height of reference entries.",
      },
    ],
  }) as ComponentContract<ProjectSectionProps>;
}
