import type { ProjectProps } from "../components/project/Project";
import { defineComponentContract } from "./componentContract";
import {
  entityMetadataProps,
  imageUrlProp,
  plainTextProp,
} from "./entityMetadata.shared";
import { CONTAINER_PADDINGS, CONTAINER_SHADOWS } from "./layout.shared";

/**
 * The canonical machine-readable contract for `<met-project>` - the
 * top-level visual/container primitive for project pages (the outer
 * article/card surface from the supplied CORSIPP scholarly prototype).
 * It wraps arbitrary DokuWiki flow content and nested met-components
 * (a project heading, metadata, `<met-tabs>`, prose, figures, citations)
 * without owning any of their own concerns - see Project.mdx for the
 * recommended page structure.
 *
 * `content: "flow"` / `paragraph: "stack"` - identical shape to
 * `tab.contract.ts`/`text.contract.ts` (see either file's own comment
 * for the full mechanism): this needs to admit genuine DokuWiki document
 * flow (a heading, metadata, a `<met-tabs>` block) freely interleaved,
 * and nest every other met-component generally, not a curated per-
 * consumer list.
 *
 * Deliberately small: this component owns only the outer surface and,
 * under `layout="article"`, the project-scoped INTEGRATION between that
 * surface and a direct `<met-tabs>` child (gutters, dividers, panel
 * padding, reading-column width - see project.css's own "layout=article"
 * section) - no title semantics, no project metadata, and no Tabs
 * behavior of its own (Tabs used anywhere else, or nested more deeply
 * inside a project, is entirely unaffected). A future
 * `<met-project-header>` is an explicitly separate, not-yet-built
 * component.
 */
/** Attributes a preset adds where the author set none (kebab-case names). */
type PresetAttributes = Readonly<Record<string, string>>;

/** A section the server writes around content the author left bare. */
type PresetSection = Readonly<{ name: string; attributes: PresetAttributes }>;

export type ProjectPreset = Readonly<{
  /** The project's own attributes. */
  attributes: PresetAttributes;
  /** Sections added automatically - see `REPORT_STRUCTURE`. */
  sections?: Readonly<Record<"body" | "references" | "byline", PresetSection>>;
  /** Attributes for components anywhere inside the project, by name. */
  defaults?: Readonly<Record<string, PresetAttributes>>;
  /** `figure-defaults` the project's own value is laid over, by prop name. */
  figures?: PresetAttributes;
}>;

/**
 * What the `report` presets add on the server, so a report page holds only
 * its text: in each tab (or in the project itself when it has no tabs) the
 * prose becomes a `project-body` and a bibliography a `project-references`,
 * and the header's lines after the title become its byline.
 */
const REPORT_STRUCTURE = {
  sections: {
    body: { name: "project-body", attributes: { justify: "true" } },
    references: { name: "project-references", attributes: {} },
    byline: { name: "project-section", attributes: { label: "Byline" } },
  },
  defaults: {
    tabs: { variant: "legacy" },
    bibliography: {
      label: "References",
      variant: "legacy",
      "heading-level": "4",
      density: "comfortable",
    },
  },
  figures: { captionAlign: "justify" },
} as const satisfies Omit<ProjectPreset, "attributes">;

const PAGE_ATTRIBUTES = {
  layout: "box",
  width: "wide",
  padding: "md",
  border: "none",
  background: "surface",
} as const;

/**
 * What each `preset` value stands for - the one definition. The manifest
 * generator copies it for the server (inc/project.php), and the docs
 * compiler and the element itself (raw-HTML authoring) read it here. Every
 * value ends up as an ordinary attribute or component in the page, which
 * stylesheets and scripts already understand.
 */
export const PROJECT_PRESETS = {
  report: { attributes: PAGE_ATTRIBUTES, ...REPORT_STRUCTURE },
  "report-plain": {
    attributes: { layout: "box", variant: "plain" },
    ...REPORT_STRUCTURE,
  },
  page: { attributes: PAGE_ATTRIBUTES },
  card: { attributes: { layout: "stack", variant: "card", padding: "md" } },
  article: { attributes: {} },
} as const satisfies Readonly<Record<string, ProjectPreset>>;

export type ProjectPresetName = keyof typeof PROJECT_PRESETS;

/** The preset an attribute names, or undefined for an unknown one. */
export function projectPreset(
  name: string | null | undefined,
): ProjectPreset | undefined {
  return name && Object.hasOwn(PROJECT_PRESETS, name)
    ? PROJECT_PRESETS[name as ProjectPresetName]
    : undefined;
}

export const projectContract = defineComponentContract<ProjectProps>()({
  name: "project",
  tag: "met-project",
  dokuwiki: {
    content: "flow",
    paragraph: "stack",
  },
  props: {
    preset: {
      attribute: "preset",
      kind: "enum",
      values: ["report", "report-plain", "page", "card", "article"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'A named starting point; any prop set explicitly still wins. `"report"` - a project report page that needs no further structure: the wide, padded box of `"page"`, and on the server the prose of each tab becomes a justified `<met project-body>`, each bibliography a `<met project-references>`, and the header lines after the title its byline, with `variant="legacy"` tabs, justified figure captions and a "References" list. A tab or header in which you write a project section yourself is left exactly as written. `"report-plain"` - the same without the card surface (`layout="box" variant="plain"`). `"page"` - `layout="box" width="wide" padding="md" border="none" background="surface"` and nothing else; `"card"` - a self-contained summary card: `layout="stack" variant="card" padding="md"`; `"article"` - the default scholarly article composition.',
    },
    figureDefaults: {
      attribute: "figure-defaults",
      kind: "json",
      configurableDefault: false,
      inheritable: false,
      security: "structured",
      description:
        'Defaults for every `<met figure>` in the project, as JSON - the same object `<met figure-grid figure-defaults>` takes: `{"captionAlign":"justify","background":"white"}`. A figure\'s own prop wins, then its grid\'s `figure-defaults`, then this. A grid\'s shared caption takes the `caption...` values too. Applied by the DokuWiki plugin; in raw HTML or React, set the props on the figures or grid.',
    },
    layout: {
      attribute: "layout",
      kind: "enum",
      values: ["article", "box", "centered", "hero", "split", "stack"],
      default: "article",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        '`"article"` (default) is the polished scholarly-project composition matching the supplied prototype: a project-scoped hero gutter around a project\'s own non-tabs content, a direct `<met-tabs>` child integrated edge-to-edge and bounded above/below by exactly one divider line each, its panels getting prototype-equivalent pane padding, and their own content centered to a 930px reading column - all driven by this component\'s own available width via a container query, not the viewport. `"box"` preserves the plain generic-card behavior (no structural gutters/tabs integration at all) for a project that\'s literally meant to be a box around arbitrary content. Three more article-style layouts keep the full tabs integration: `"centered"` centers the hero (title and metadata) with balanced line breaks - for overview or landing pages; `"hero"` sets the hero on a flat, softly accent-tinted band, with the tab strip and panels on the plain card surface below it; `"split"` moves a leading heading into a sticky title column beside the content once the project is roughly 44rem wide or more (stacking normally below that). `"stack"` is a box-style layout that spaces its children with one consistent vertical gap (`--met-project-stack-gap`) - for summary cards and simple pages. Independent of `variant` - any variant may use any layout.',
    },
    frame: {
      attribute: "frame",
      kind: "enum",
      values: ["auto", "always"],
      default: "auto",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Whether the project keeps its card frame on narrow screens. `"auto"` (default) is responsive: where there is room (viewport 48rem and wider) every layout and variant shows exactly as configured; on narrower screens the frame (surface, border, shadow, radius, padding) dissolves into the page and every layout adapts to one reading composition - the title and metadata in the page column, a tab strip that runs to the screen edges, and panels with the full column width. `"always"` keeps the configured frame at every width.',
    },
    variant: {
      attribute: "variant",
      kind: "enum",
      values: [
        "card",
        "plain",
        "outlined",
        "elevated",
        "tinted",
        "accent",
        "glass",
      ],
      default: "card",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        '`"card"` (default) is the polished CORSIPP-prototype surface (elevated background, quiet border, soft shadow, 16px radius, clipped overflow). `"plain"` disables that card appearance (transparent background, no border, no shadow, no radius requirement, visible overflow) while keeping the same semantic container/width behavior. Modern alternatives: `"outlined"` - a crisp, shadowless card with a stronger border; `"elevated"` - a borderless, floating card with a deeper shadow; `"tinted"` - a soft accent-tinted surface with a quiet border and no shadow; `"accent"` - the default card with a 4px accent bar along its top edge (`--met-project-accent-bar` sets its color); `"glass"` - a translucent, frosted card (`backdrop-filter`) for pages with a background image or gradient, degrading to a plain light card where unsupported. Individual appearance props (`background`/`shadow`/`border`/`radius`/`overflow`) still override whichever this resolves to.',
    },
    width: {
      attribute: "width",
      kind: "enum",
      values: ["reading", "default", "wide", "full"],
      default: "default",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Named project-container width preset - `reading` (930px), `default` (1240px, the prototype width), `wide` (1440px), or `full` (no finite max-width). These are container widths, not prose line lengths; see `maxWidth` for an exact pixel override.",
    },
    maxWidth: {
      attribute: "max-width",
      kind: "string",
      // Was `kind: "number"` - typed JSX callers passing a number keep
      // compiling.
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template literal TYPE, emitted as declaration text.
      jsxType: "number | `${number}` | string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Exact `max-width`, overriding whatever the `width` preset resolves to. A bare number is pixels (`max-width="1360"`, as before); a CSS length keeps its unit - `"80%"` (of the surrounding content area), `"60rem"`, `"90vw"`, `"70cqi"`, ... - and `min()`/`max()`/`clamp()`/`calc()` expressions are accepted too (`"min(100%, 72rem)"`). The card still never grows wider than its container. Zero, negative, or unparseable values are ignored (the `width` preset applies instead). The `maxWidth` property returns a number for a unitless value and the string otherwise.',
    },
    background: {
      attribute: "background",
      kind: "enum",
      values: ["elevated", "surface", "transparent", "accent-soft"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Background surface token - `elevated` (`--met-color-surface-elevated`, the prototype default under `variant="card"`), `surface` (`--met-color-surface`), `transparent`, or `accent-soft` (a restrained `--met-color-accent` tint). For arbitrary/manual backgrounds, set the `--met-project-background` CSS custom property instead.',
    },
    shadow: {
      attribute: "shadow",
      kind: "enum",
      values: CONTAINER_SHADOWS,
      aliases: { soft: "subtle" },
      default: "subtle",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Box-shadow elevation preset. `subtle` (default) closely matches the prototype's own `0 10px 28px rgba(16, 24, 40, 0.06)`; `medium`/`strong` increase elevation progressively.",
    },
    border: {
      attribute: "border",
      kind: "enum",
      values: ["none", "subtle", "strong"],
      default: "subtle",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Outer border preset. `subtle` (default) is a quiet, theme-derived 1px neutral border.",
    },
    radius: {
      attribute: "radius",
      kind: "enum",
      values: ["none", "sm", "md", "lg", "xl"],
      default: "xl",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Corner radius preset. `xl` (default, 16px) matches the prototype; `sm`/`md`/`lg` map to the shared `--met-radius-*` design tokens.",
    },
    overflow: {
      attribute: "overflow",
      kind: "enum",
      values: ["clip", "visible"],
      default: "clip",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "`clip` (default) lets nested full-width sections (a tab strip, a hero) respect this container's own rounded corners. `visible` exists for unusual compositions.",
    },
    padding: {
      attribute: "padding",
      kind: "enum",
      values: CONTAINER_PADDINGS,
      default: "none",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Optional inner padding convenience for simple card pages. `none` (default) - a structured project page (hero, tabs) should normally leave this at `none` so its own sections own their spacing edge-to-edge.",
    },
    justify: {
      attribute: "justify",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Justifies and hyphenates the project's running prose in one place, with no `<met text justify>` wrappers needed. Uses the same smart policy as `<met text justify>`: only paragraphs are justified (see `justifyScope`), the text falls back to start alignment in a narrow column (see `justifyMin`), and `<met project-header>`/`<met project-references>` are never justified.",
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
        'With `justify`: `"prose"` (default) justifies running text only - lists, headings, tables, figures and bibliographies stay start-aligned; `"all"` lets everything inherit the justification.',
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
        'With `justify`: the narrowest column that stays justified (`"sm"` 18rem - the default, `"md"` 24rem, `"lg"` 32rem; `"none"` = always). Narrower columns, such as a 320px phone, fall back to start alignment (still hyphenated).',
    },
    ...entityMetadataProps,
    name: {
      attribute: "name",
      ...plainTextProp(
        'The project\'s name for search engines (schema.org `ResearchProject.name`). Defaults to the title of its `<met-project-header>`, then the page title - set it only when those are long or differ from the name people search for (`"HydroColumn"`).',
      ),
    },
    institution: {
      attribute: "institution",
      ...plainTextProp(
        'The institution carrying out the project (`"Deutscher Wetterdienst (DWD)"`), for structured data (a `member` organization). Defaults to the first **bold** text in the `<met-project-header>` meta lines ("Project by \\\\ **DWD**"). Not displayed.',
      ),
    },
    image: {
      attribute: "image",
      ...imageUrlProp(
        "Representative project image; falls back to the page's first recorded image. For backwards compatibility it also supplies `logo` when no explicit `logo` is given. Prefer `logo` for an organization logo and `social-image` for a dedicated share card. Not displayed.",
      ),
    },
    structuredData: {
      attribute: "structured-data",
      kind: "boolean",
      default: true,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Describes the project to search engines in the page's JSON-LD, rendered on the server: a schema.org `ResearchProject` (name, description, members with their roles from the header's people links, funder, programme, dates) as the page's main entity, plus a breadcrumb trail and each tab as a named, deep-linkable part of the page. `structured-data=\"false\"` leaves the project out.",
    },
  },
  cssProperties: [
    {
      name: "--met-project-max-width",
      description:
        "Exact `max-width` override - takes precedence over both the `maxWidth` prop and the `width` preset.",
    },
    {
      name: "--met-project-accent-bar",
      description:
        'The top accent bar color in `variant="accent"` (default: the accent color).',
      default: "var(--met-color-accent)",
    },
    {
      name: "--met-project-hero-bg",
      description:
        'The hero band background in `layout="hero"` - any CSS background value (default: a flat 6% accent tint of the card surface).',
      default:
        "color-mix(in srgb, var(--met-color-accent) 6%, var(--met-color-surface-elevated))",
    },
    {
      name: "--met-project-split-aside",
      description:
        'The title column width in `layout="split"` (a grid track size).',
      default: "minmax(12rem, 1fr)",
    },
    {
      name: "--met-project-split-sticky-top",
      description:
        'How far below the viewport top the title column pins in `layout="split"` - set it to a fixed site header\'s height.',
      default: "0px",
    },
    {
      name: "--met-project-stack-gap",
      description:
        'The vertical gap between children in `layout="stack"` - fluid with the project\'s own width.',
      default: "clamp(12px, 2.5cqi, 24px)",
    },
    {
      name: "--met-project-background",
      description:
        "Exact `background` override - takes precedence over the `background` prop/`variant` default.",
    },
    {
      name: "--met-project-border",
      description: "Exact `border` shorthand override.",
    },
    {
      name: "--met-project-radius",
      description: "Exact `border-radius` override.",
    },
    {
      name: "--met-project-shadow",
      description: "Exact `box-shadow` override.",
    },
    {
      name: "--met-project-padding",
      description: "Exact `padding` override.",
    },
    {
      name: "--met-project-article-inline",
      description:
        'layout="article" only: the hero (title/metadata) inline gutter - a single fluid clamp() driven by this element\'s own container-query width, from 18px at narrow widths up to 56px on a wide desktop card.',
      default: "clamp(18px, 4.6cqi, 56px)",
    },
    {
      name: "--met-project-tabs-inline",
      description:
        'layout="article" only: the tab strip\'s own dedicated NAVIGATION gutter (applied via `::part(tablist)`) - deliberately smaller than the hero gutter above, since the prototype insets the tab labels less than the title/metadata area. Fluid from 8px at narrow widths up to 26px on a wide desktop card.',
      default: "clamp(8px, 2.2cqi, 26px)",
    },
    {
      name: "--met-project-article-pane-inline",
      description:
        'layout="article" only: the tab panel\'s own inline (left/right) padding - a single continuous `cqi`-fluid clamp() from 18px at a narrow container width up to 54px on a wide desktop card, no discrete breakpoint.',
      default: "clamp(18px, 5cqi, 54px)",
    },
    {
      name: "--met-project-article-pane-top",
      description:
        'layout="article" only: the tab panel\'s own block-start (top) padding - continuous and independent of `--met-project-article-pane-inline`, from 24px at a narrow container width up to the same 54px ceiling.',
      default: "clamp(24px, 5cqi + 5px, 54px)",
    },
    {
      name: "--met-project-article-pane-bottom",
      description:
        'layout="article" only: the tab panel\'s own block-end (bottom) padding - continuous and independent of the other two pane properties, from 36px at a narrow container width up to the same 54px ceiling.',
      default: "clamp(36px, 5cqi + 17px, 54px)",
    },
    {
      name: "--met-project-reading-width",
      description:
        "layout=\"article\" only: the centered reading-column max-inline-size applied to each direct child of a project tab panel - `rem`-based (58.125rem = 930px at the default 16px root font size, exactly matching this component's previous flat desktop measure) so it scales with the reader's own root font-size/browser zoom instead of staying pinned to a flat px value, and never forced wider than the panel's own available space.",
      default: "min(100%, 58.125rem)",
    },
    {
      name: "--met-project-dokuwiki-gutter",
      description:
        "layout=\"article\" only, and only when `<met-project>` is nested inside a real DokuWiki page's own `.page`/`#dokuwiki__content` wrapper (never in a plain embedding): OPT-IN, defaulting to 0px (a genuine no-op - the card keeps its ordinary `margin-inline: auto` / `width: 100%` behavior until you set this). Set it to your own deployment's REAL, measured total inline gutter already imposed by the surrounding page template/grid chrome, and this component cancels exactly that via a negative `margin-inline` breakout, so the card can use nearly the full DokuWiki content column instead of being squeezed twice. This is deliberately NOT pre-filled with a guessed value for any specific template - an earlier version of this property shipped a nonzero default reverse-engineered from a reported regression figure without confirming it against the real deployment's own CSS, and that guess made a real page visibly worse (broken centering, not just an imperfect width). Measure your own template's real ancestor padding and set this once, e.g. `met-project { --met-project-dokuwiki-gutter: 46px; }`.",
      default: "0px",
    },
    {
      name: "--met-project-dokuwiki-outer-gutter",
      description:
        'layout="article" only, same `.page`/`#dokuwiki__content` scope as `--met-project-dokuwiki-gutter`: the small, deliberate outer margin left BETWEEN the viewport edge and the card after that breakout - a fluid clamp(), not a flat device constant.',
      default: "clamp(8px, 2.5vw, 16px)",
    },
  ],
});
