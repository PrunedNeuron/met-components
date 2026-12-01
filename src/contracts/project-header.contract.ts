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
 * enclosing `<met-project justify>` asks for), balanced
 * headings plus a tighter type scale in a narrow container (a phone), and
 * long names/URLs that wrap instead of overflowing. Its desktop rendering
 * is the authored content unchanged unless `align`/`divider` is set.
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
    },
  });
