import type { CiteProps } from "../components/cite/Cite";
import { defineComponentContract } from "./componentContract";

export const citeContract = defineComponentContract<CiteProps>()({
  name: "cite",
  tag: "met-cite",
  dokuwiki: { content: "leaf", paragraph: "normal" },
  props: {
    ref: {
      attribute: "ref",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Id of the target `<met reference>` - or several, separated by spaces or commas (`ref=\"grabowski-2014 grabowski-2015 grabowski-morrison-2016\"`), which renders one citation with every item linked to its own entry: (Grabowski, 2014, 2015; Grabowski and Morrison, 2016). On a DokuWiki page an id used in several tabs means the entry in the citation's own tab, and an entry without an id is found by its first author's surname and year (`koetsche-2025` or `kotsche-2025` for Kötsche; `saadi-2023b` for a lettered year), first in the bibliography that follows in the same tab, then on the page. If two works match, add the second author: `grabowski-morrison-2016`.",
    },
    mode: {
      attribute: "mode",
      kind: "enum",
      values: ["parenthetical", "narrative", "bare", "author", "year"],
      default: "parenthetical",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Generated citation grammar: `parenthetical` (Frech et al., 2017); `narrative` Frech et al. (2017); `bare` Frech et al., 2017 (inside your own parentheses); `author` Frech et al.; `year` (2017), when the sentence already names the author. With a numeric bibliography (`citation-style="numeric"`) the item is its number: [1], or "Frech et al. [1]" when narrative.',
    },
    scope: {
      attribute: "scope",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Id of the `<met bibliography>` whose citation style governs this citation. Without it, the bibliography of the first cited reference governs (as before). Numbers are only shown for references of the governing bibliography; a reference from another bibliography is cited author-year, so a number can never point into the wrong list.",
    },
    prenote: {
      attribute: "prenote",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Text before the cited items, inside the brackets - biblatex's pre-note: `prenote=\"see\"` gives (see Frech et al., 2017). (Not `prefix`: that name is taken by the DOM's read-only `Element.prefix` and by RDFa.)",
    },
    postnote: {
      attribute: "postnote",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'A locator or note after the cited items, inside the brackets - biblatex\'s post-note: `postnote="p. 12"` gives (Frech et al., 2017, p. 12). Joined with a comma unless it starts with punctuation itself.',
    },
    collapse: {
      attribute: "collapse",
      kind: "enum",
      values: ["auto", "none"],
      default: "auto",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "For several references: `auto` (default) groups the years of one author - (Grabowski, 2014, 2015) - and compresses number runs - [1\u20133, 5] - as journals do; `none` lists every item in full, in the authored order.",
    },
    text: {
      attribute: "text",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Exact visible citation label and robust pre-upgrade fallback.",
    },
    preview: {
      attribute: "preview",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description: "Enables the bibliographic hover and focus preview.",
    },
    smooth: {
      attribute: "smooth",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Smoothly scrolls to the target unless reduced motion is requested.",
    },
    highlight: {
      attribute: "highlight",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description: "Briefly highlights the revealed bibliography target.",
    },
  },
  cssParts: [
    { name: "link", description: "The real fragment citation link." },
    {
      name: "preview",
      description: "The read-only contextual preview surface.",
    },
  ],
  cssProperties: [
    {
      name: "--met-scholar-accent",
      description: "Citation accent and focus color.",
      default: "var(--met-color-accent)",
    },
    {
      name: "--met-scholar-preview-width",
      description: "Maximum preview width.",
      default: "420px",
    },
    {
      name: "--met-scholar-surface",
      description: "Opaque theme-derived preview surface.",
      default: "var(--met-color-surface-elevated)",
    },
    {
      name: "--met-scholar-border",
      description: "Divider under a figure preview's image.",
    },
    {
      name: "--met-scholar-muted",
      description: "Secondary preview metadata color.",
      default: "var(--met-color-text-muted)",
    },
    {
      name: "--met-scholar-preview-radius",
      description: "Preview corner radius.",
      default: "var(--met-radius-lg)",
    },
    {
      name: "--met-scholar-preview-shadow",
      description: "Compact preview elevation.",
    },
    {
      name: "--met-scholar-preview-enter-duration",
      description: "Open transition duration.",
      default: "160ms",
    },
    {
      name: "--met-scholar-preview-exit-duration",
      description:
        "Close transition duration, after the interaction grace period.",
      default: "135ms",
    },
  ],
});
