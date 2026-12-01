import type { ProjectReferencesProps } from "../components/project-references/ProjectReferences";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-project-references>` -
 * the reference list of a project page. It wraps EITHER an ordinary
 * DokuWiki bullet list of references OR a `<met-bibliography>` of
 * `<met-reference>` entries, and styles both identically, so a page can
 * migrate from the plain list to the scholarly bibliography later with no
 * visual change.
 *
 * How the "identical" part works: this is a light element, and almost
 * everything it sets (font-size, line-height, text-align, overflow-wrap,
 * hyphens) is an INHERITED CSS property - inheritance crosses into
 * `<met-bibliography>`'s/`<met-reference>`'s shadow roots exactly as it
 * reaches a plain `<ul>`. The plain list's own indent and bullet are set
 * to match `<met-bibliography variant="legacy">`'s (inc/project.css).
 *
 * Never justified (even inside `<met-project justify>`), and long DOIs and
 * URLs always wrap instead of overflowing a phone screen.
 */
export const projectReferencesContract =
  defineComponentContract<ProjectReferencesProps>()({
    name: "project-references",
    tag: "met-project-references",
    dokuwiki: {
      content: "flow",
      paragraph: "stack",
    },
    props: {
      size: {
        attribute: "size",
        kind: "enum",
        values: ["sm", "md"],
        default: "sm",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          '`"sm"` (default) sets references a little smaller than the body text (0.92em), the usual convention for a reference list; `"md"` keeps the body text size.',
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
    },
  });
