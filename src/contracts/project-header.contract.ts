import type { ProjectHeaderProps } from "../components/project-header/ProjectHeader";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-project-header>` - the
 * title region of a project page: the project heading plus its
 * affiliation and people lines. A light element (no Shadow DOM, like
 * `<met-text>`/`<met-tab>`): the authored heading and links stay ordinary
 * page content for search engines, assistive technology and DokuWiki's
 * own table of contents.
 *
 * What it owns (inc/project.css): never-justified text (whatever an
 * enclosing `<met-project justify>` asks for), balanced headings plus a
 * tighter type scale in a narrow container (a phone), long names/URLs
 * that wrap instead of overflowing, and optional visual treatments
 * (`variant`, `metaStyle`, `titleSize`, `eyebrow`). With no props set its
 * rendering is the authored content unchanged - exactly what production
 * project pages (an `=====` title, a "Project by" line and a people line)
 * look like today. The title is also what the server's structured data
 * (schema.org `ResearchProject.name`) is taken from.
 */
export const projectHeaderContract =
  defineComponentContract<ProjectHeaderProps>()({
    name: "project-header",
    tag: "met-project-header",
    dokuwiki: {
      content: "flow",
      paragraph: "stack",
    },
    props: {
      variant: {
        attribute: "variant",
        kind: "enum",
        values: [
          "plain",
          "minimal",
          "accent",
          "banner",
          "card",
          "hero",
          "split",
        ],
        default: "plain",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          '`"plain"` (default) leaves the authored title and lines exactly as the site styles them. `"minimal"` - a compact title with quiet, smaller meta lines, for dense overview pages; `"accent"` - a vertical accent bar beside the title block; `"banner"` - a softly tinted band with an accent top rule; `"card"` - a bordered, gently raised surface; `"hero"` - a centered, larger title over a soft radial glow, for landing pages; `"split"` - the title on the left and the meta lines in a column on the right once the header is about 48rem wide (stacked below that). Every variant adapts to its own width (container queries), not the viewport.',
      },
      align: {
        attribute: "align",
        kind: "enum",
        values: ["start", "center"],
        default: "start",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          '`"start"` (default) aligns the title and metadata lines to the start edge; `"center"` centers them with balanced line breaks - for overview or landing pages.',
      },
      divider: {
        attribute: "divider",
        kind: "boolean",
        default: false,
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          "Draws a quiet divider line under the header, separating it from the body that follows.",
      },
      eyebrow: {
        attribute: "eyebrow",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          'A small uppercase label above the title - the programme, phase or project type (`"SPP 2115 · Phase 2"`). Rendered by the server as ordinary text, so it is visible before scripts run and readable by search engines.',
      },
      metaStyle: {
        attribute: "meta-style",
        kind: "enum",
        values: ["default", "muted", "chips"],
        default: "default",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          'How the lines after the title (institutions, people) are set. `"default"` - as authored; `"muted"` - slightly smaller, muted text with the institution in bold, so the title stands out; `"chips"` - muted lines whose links (people, institutions) become rounded chips with comfortable touch targets.',
      },
      titleSize: {
        attribute: "title-size",
        kind: "enum",
        values: ["sm", "md", "lg", "xl"],
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          'A fluid title size that scales with the header\'s own width (`clamp()` + container units) - from `"sm"` (about 1.35rem at most) to `"xl"` (about 3rem). Unset, the title keeps the site\'s own heading size, stepping down on a phone-width project.',
      },
    },
    cssProperties: [
      {
        name: "--met-project-header-accent",
        description:
          "Accent color of the eyebrow, accent bar, banner rule and chips (default: the accent color).",
      },
      {
        name: "--met-project-header-surface",
        description:
          'Background of the `"card"`, `"banner"` and `"hero"` variants (default: the elevated surface color).',
      },
      {
        name: "--met-project-header-pad",
        description:
          "Inner padding of the surface variants (fluid by default).",
      },
      {
        name: "--met-project-header-radius",
        description: "Corner radius of the surface variants.",
      },
      {
        name: "--met-project-divider-color",
        description: "Color of the `divider` line.",
      },
    ],
  });
