import type { ProjectBodyProps } from "../components/project-body/ProjectBody";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-project-body>` - the
 * main prose region of a project page. Admits any DokuWiki markup and any
 * met-component (paragraphs, lists, headings, figures, tables, math), and
 * makes that content behave well at every screen size: the same smart,
 * responsive justification policy as `<met-text justify>` (prose only,
 * falling back to start alignment in a narrow column), plus optional
 * hyphenation and a comfortable reading measure.
 *
 * A light element (no Shadow DOM) - its rules live in inc/text.css (the
 * shared justification policy) and inc/project.css, and work before
 * JavaScript runs.
 */
export const projectBodyContract = defineComponentContract<ProjectBodyProps>()({
  name: "project-body",
  tag: "met-project-body",
  dokuwiki: {
    content: "flow",
    paragraph: "stack",
  },
  props: {
    justify: {
      attribute: "justify",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Justifies and hyphenates the running prose, the way a journal is typeset - hyphenation keeps justified lines evenly spaced instead of stretching them around long words. Lists, headings, tables, figures and bibliographies stay start-aligned (see `justifyScope`), and the text falls back to (hyphenated) start alignment in a very narrow column (see `justifyMin`). An authored `hyphens` overrides the hyphenation.",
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
        "Sets `hyphens` on the body's text. `auto` hyphenates long words using the page language - a good companion to `justify` in medium-width columns.",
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
  },
});
