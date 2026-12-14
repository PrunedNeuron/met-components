import type { BibliographyProps } from "../components/bibliography/Bibliography";
import { defineComponentContract } from "./componentContract";
import { schemaProps } from "./structuredData.shared";

export const bibliographyContract =
  defineComponentContract<BibliographyProps>()({
    name: "bibliography",
    tag: "met-bibliography",
    dokuwiki: {
      content: "components",
      paragraph: "block",
      allowedChildren: ["reference"],
    },
    props: {
      ...schemaProps("the bibliography, as a collection of its references"),
      id: {
        attribute: "id",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description: "Stable native HTML id for the bibliography section.",
      },
      label: {
        attribute: "label",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          'The bibliography\'s accessible name, and its visible heading when `heading-level` is set ("References" by default; no heading is shown unless `heading-level` is set). Optional: without it the accessible name is taken from the page heading directly above the bibliography (e.g. `== References ==`), or is "References".',
      },
      variant: {
        attribute: "variant",
        kind: "enum",
        values: ["plain", "soft", "legacy", "cards"],
        default: "plain",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "`plain` - a minimal list: hairline rules between entries, quiet numbers in a narrow gutter, quiet text actions; `soft` - the same inside one subtle panel (hairline border, faint surface); `legacy` - looks exactly like an ordinary DokuWiki bullet list on the same site (its bullets, indent, gap and line height; no actions by default); `cards` - each entry on its own flat card with a hairline border that lifts softly on hover.",
      },
      citationStyle: {
        attribute: "citation-style",
        kind: "enum",
        values: ["author-year", "numeric", "superscript"],
        default: "author-year",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "How citations of these references read, as in CSL. `author-year` (default) - (Frech et al., 2017); `numeric` - [1], with ranges compressed ([1\u20133, 5]) and entries marked [1]; `superscript` - superscript numbers. Every `<met cite>` of these references follows it.",
      },
      contentSource: {
        attribute: "content-source",
        kind: "enum",
        values: ["auto", "manual", "generated", "enhanced"],
        default: "generated",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          'Which rendering of an authored reference is shown. `generated` (default): a formatted entry built from the resolved fields when the authored text was read and can be rebuilt faithfully (or, with extraction off, when the explicit attributes complete the entry type); text that only restates a field (matched to that field, never by shared words) is stated once, and a short note no field holds is kept as written. Text it cannot place, a variant of a field, or a missing or ambiguous field keeps the authored text, shown `enhanced`: nothing the author wrote is dropped. `auto`: the same as `generated` (kept for compatibility). `enhanced`: always the authored wording, order and markup, with recognised fields formatted (the journal in `container-style`, a bare `doi:` linked). `manual`: the authored text exactly as written. Metadata is read from the text in every case (unless `extract="off"`), for citations, previews and exports. With no body, every source shows the metadata entry.',
      },
      authorStyle: {
        attribute: "author-style",
        kind: "enum",
        values: ["meteo", "surname-first", "initials-first", "full-name"],
        default: "meteo",
        configurableDefault: true,
        contextDependent: true,
        inheritable: false,
        security: "none",
        description:
          "Default author order for metadata-generated entries. `meteo` inverts only the first author; child references may override it.",
      },
      authorConjunction: {
        attribute: "author-conjunction",
        kind: "enum",
        values: ["and", "ampersand", "none"],
        default: "and",
        configurableDefault: true,
        contextDependent: true,
        inheritable: false,
        security: "none",
        description:
          "The word before the last author of metadata-generated entries: `and` (default) - `Seifert, A., F. Jakub, and S. Kneifel, 2026`; `ampersand` - `&`; `none` - a plain comma list. Each reference may override it.",
      },
      marker: {
        attribute: "marker",
        kind: "enum",
        values: [
          "auto",
          "none",
          "disc",
          "circle",
          "square",
          "dash",
          "number",
          "bracket",
        ],
        default: "auto",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          'The marker beside each entry. `auto` (default) follows the variant and citation style: bullets for `legacy`, quiet numbers for `plain`/`soft`/`cards` (none with `numbered="false"`), [1] for `citation-style="numeric"`. `number` - 1, 2, 3; `bracket` - [1], [2]; `disc`/`circle`/`square`/`dash` - bullets.',
      },
      numbered: {
        attribute: "numbered",
        kind: "boolean",
        default: true,
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          'Shows quiet ordinal numbers beside entries when `marker="auto"` (plain, soft and cards). `numbered="false"` is the same as `marker="none"` there; `legacy` keeps its bullets either way - use `marker` to change those.',
      },
      actions: {
        attribute: "actions",
        kind: "enum",
        values: ["auto", "always", "none"],
        default: "auto",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "The DOI, copy-DOI, copy-BibTeX and citation-backlink actions under each entry. `auto` (default) - shown, except for the list-like `legacy` variant; `always` - shown for every variant; `none` - never.",
      },
      backlinks: {
        attribute: "backlinks",
        kind: "boolean",
        default: true,
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Shows citation counts linking back to the first citation.",
      },
      density: {
        attribute: "density",
        kind: "enum",
        values: ["compact", "comfortable"],
        // No literal default: it depends on the variant (see description).
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          'Coarse spacing preset for the entries. When unset, `variant="legacy"` is `comfortable` and every other variant `compact`; a site default or an explicit value applies to every variant. `gap` and `padding` set exact values and win over it.',
      },
      size: {
        attribute: "size",
        kind: "string",
        presets: ["auto", "xs", "sm", "md", "lg"],
        // biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template literal TYPE, emitted as declaration text.
        jsxType: '"auto" | "xs" | "sm" | "md" | "lg" | `${number}` | string',
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          'Reference text size. `auto` (default) - a step smaller than the body text (0.92em), the usual convention for a reference list; inside `<met project-references>` (which already sets that size) it keeps the wrapper\'s size. Presets `xs` (0.8em), `sm` (0.92em), `md` (body size), `lg` (1.08em); or an exact value - a bare number is a multiple of the body size (`"0.9"`), or a CSS size (`"13px"`, `"0.85rem"`, `"90%"`).',
      },
      leading: {
        attribute: "leading",
        kind: "string",
        presets: ["tight", "normal", "relaxed"],
        // biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template literal TYPE, emitted as declaration text.
        jsxType: '"tight" | "normal" | "relaxed" | `${number}` | string',
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          'Line height of the entries. Presets `tight` (1.4), `normal` (1.55), `relaxed` (1.7); or an exact unitless ratio (`"1.45"`) or length (`"1.3em"`). Default: 1.55, except `legacy`, which uses the site\'s list line height (its `--list-line-height` token) or else the page\'s own, like an ordinary list.',
      },
      gap: {
        attribute: "gap",
        kind: "string",
        presets: ["none", "xs", "sm", "md", "lg", "xl"],
        jsxType:
          // biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template literal TYPE, emitted as declaration text.
          '"none" | "xs" | "sm" | "md" | "lg" | "xl" | `${number}` | string',
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          'Space between consecutive entries. Presets `none`, `xs` (0.25em), `sm` (0.5em), `md` (0.75em), `lg` (1em), `xl` (1.5em); or an exact value - a bare number is pixels (`"6"`), or any CSS length (`"0.4em"`, `"1lh"`, `"clamp(4px, 1cqi, 12px)"`). Default: set by the variant and `density`; `legacy` uses the site\'s own list gap (its `--list-item-gap` token) so it matches an ordinary list.',
      },
      padding: {
        attribute: "padding",
        kind: "string",
        presets: ["none", "xs", "sm", "md", "lg"],
        // biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template literal TYPE, emitted as declaration text.
        jsxType: '"none" | "xs" | "sm" | "md" | "lg" | `${number}` | string',
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          "Inner padding of each entry (around its text and actions). Presets `none`, `xs` (0.25em), `sm` (0.5em), `md` (0.9em), `lg` (1.25em); or an exact value as for `gap`. Default: set by the variant and `density` (none for `legacy`).",
      },
      inset: {
        attribute: "inset",
        kind: "string",
        presets: ["none", "sm", "md", "lg"],
        // biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template literal TYPE, emitted as declaration text.
        jsxType: '"none" | "sm" | "md" | "lg" | `${number}` | string',
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          "Padding of the bibliography section itself - mostly useful with the tinted `soft` variant. Presets `none`, `sm` (0.5em), `md` (0.75em), `lg` (1.25em); or an exact value as for `gap`.",
      },
      indent: {
        attribute: "indent",
        kind: "string",
        presets: ["auto", "none", "sm", "md", "lg"],
        // biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template literal TYPE, emitted as declaration text.
        jsxType: '"auto" | "none" | "sm" | "md" | "lg" | `${number}` | string',
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          "Indent of the list. For `legacy` it is the marker indent (default 40px, the same as an ordinary DokuWiki list; inside `<met project-references>` it matches the wrapper's list indent). Presets `none`, `sm` (1em), `md` (1.5em), `lg` (2.5em); or an exact value as for `gap`.",
      },
      radius: {
        attribute: "radius",
        kind: "string",
        presets: ["auto", "none", "sm", "md", "lg", "xl"],
        jsxType:
          // biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template literal TYPE, emitted as declaration text.
          '"auto" | "none" | "sm" | "md" | "lg" | "xl" | `${number}` | string',
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          'Corner radius of the `soft` panel and of each card in `cards`. `auto` (default) - the site\'s own `--radius-lg` token where the site defines one, else 12px. Presets `none`, `sm`, `md`, `lg`, `xl` follow the site\'s `--radius-*` scale the same way (`xl` falls back to 16px); or an exact value (`"6"` is pixels, `"0.5rem"`, ...). Site-wide, set `--met-bibliography-radius` in CSS instead.',
      },
      dividers: {
        attribute: "dividers",
        kind: "enum",
        values: ["auto", "none", "solid", "dashed"],
        default: "auto",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Rules between entries. `auto` (default) - thin solid rules for `plain` and `soft`, none for the other variants.",
      },
      columns: {
        attribute: "columns",
        kind: "enum",
        values: ["1", "2"],
        default: "1",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          '`"2"` sets a long list in two columns (read down, then across) wherever the bibliography is wider than about 48rem; narrower containers and phones always get one column.',
      },
      headingLevel: {
        attribute: "heading-level",
        kind: "enum",
        values: ["none", "2", "3", "4", "5", "6"],
        default: "none",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Renders label as a visible heading at this level, or not at all (the default) when the surrounding page already provides its own heading.",
      },
      containerStyle: {
        attribute: "container-style",
        kind: "enum",
        values: ["italic", "plain", "bold"],
        default: "italic",
        configurableDefault: true,
        contextDependent: true,
        inheritable: false,
        security: "none",
        description:
          "Emphasis of the journal/container name in generated entries: `italic` (default, the department's convention), `plain` or `bold`. A reference's own `container-style` wins.",
      },
      titleStyle: {
        attribute: "title-style",
        kind: "enum",
        values: ["plain", "italic", "quoted"],
        default: "plain",
        configurableDefault: true,
        contextDependent: true,
        inheritable: false,
        security: "none",
        description:
          "Emphasis of the title in generated entries: `plain` (default), `italic` or `quoted` (“Title”). A reference's own `title-style` wins.",
      },
      doiStyle: {
        attribute: "doi-style",
        kind: "enum",
        values: ["url", "doi", "label", "identifier", "link", "none"],
        default: "url",
        configurableDefault: true,
        contextDependent: true,
        inheritable: false,
        security: "none",
        description:
          "How a DOI is written in generated entries: `url` (default) writes https://doi.org/10.x/y, the form Crossref and DataCite recommend and AMS, Copernicus and APA print; `doi` writes doi:10.x/y; `label` writes DOI: 10.x/y; `identifier` writes 10.x/y; `link` writes just the word DOI; `none` leaves it out. Every form links to https://doi.org. A reference's own `doi-style` wins.",
      },
      profile: {
        attribute: "profile",
        kind: "enum",
        values: ["meteo", "surname-ampersand", "apa", "compact"],
        default: "meteo",
        configurableDefault: true,
        contextDependent: true,
        inheritable: false,
        security: "none",
        description:
          "A named bundle of the formatting settings: `meteo` (the built-in style), `surname-ampersand` (surname-first authors joined with &; `apa` is accepted as a former name and sets only these author-list conventions, not full APA style) or `compact` (DOIs as a short link). A setting given on the list wins over its profile; the list's profile wins over the site's settings. A reference's own settings and profile win over the list's.",
      },
      linkTarget: {
        attribute: "link-target",
        kind: "enum",
        values: ["new-tab", "same-tab"],
        default: "new-tab",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Where the links the bibliography renders open (generated and enhanced entries, the DOI action): `new-tab` (default) or `same-tab`. Links written in a manual body are left as authored. A reference's own `link-target` wins.",
      },
      extract: {
        attribute: "extract",
        kind: "enum",
        values: ["off", "auto", "strict"],
        default: "auto",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Reads metadata (authors, year, title, journal, volume, issue, pages, DOI, URL) from each reference's authored text, for citations, previews, actions, exports and structured data. `off`: attributes only. `auto` (default): confident fields fill gaps the attributes leave - explicit attributes always win - and an entry that can be rebuilt without loss is shown formatted (journal in italics, every presentation setting applied). `strict`: the same, and conflicts, ambiguities and unreadable text are reported as diagnostics. A reference's own `extract` wins; the site default is configurable.",
      },
      typeHint: {
        attribute: "type-hint",
        kind: "enum",
        values: [
          "article",
          "inproceedings",
          "incollection",
          "book",
          "techreport",
          "phdthesis",
          "thesis",
          "dataset",
          "software",
          "preprint",
          "misc",
        ],
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          "What kind of works the list holds (`inproceedings` for a list of conference contributions, `phdthesis` for theses, `dataset` for datasets). Used only when an entry's own text gives no evidence of its type - evidence and an explicit `type` always win - so it never relabels an entry. Changing it re-reads every entry. A reference's own `type-hint` wins.",
      },
      ingest: {
        attribute: "ingest",
        kind: "enum",
        values: ["auto", "off"],
        default: "auto",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          'DokuWiki lists written directly inside the bibliography. `auto` (default): each top-level item of a `  * ` or `  - ` list becomes a reference, read and rendered exactly like a `<met reference>` with that text as its body, with a stable anchor derived from its text. Items holding a nested list or a component are kept as authored, in a list of their own. To cite an entry, write it as `<met reference id="...">`. `off`: the list is kept as authored.',
      },
      listKind: {
        attribute: "kind",
        kind: "enum",
        values: ["auto", "cited", "archive"],
        default: "auto",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          "What the list is, for search engines' structured data: `cited` - works the page cites (each a schema.org `citation` of the page); `archive` - a list of publications the page presents without citing them (a `Collection` only). `auto` (default): `cited` when a `<met cite>` on the page points into the list, else `archive`.",
      },
      exports: {
        attribute: "exports",
        kind: "string",
        default: "bibtex",
        configurableDefault: true,
        inheritable: false,
        security: "plain-text",
        description:
          "Record formats each entry's actions offer to copy, space-separated: `bibtex` (default), `ris`, `csl` (CSL-JSON), or `none`.",
      },
      previews: {
        attribute: "previews",
        kind: "boolean",
        default: true,
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Enables the read-only scholarly hover/focus preview popover for every met-cite/met-xref in this bibliography's own content scope (ordinary body text and Figure body captions alike). Click navigation, smooth scrolling, and target highlighting are unaffected either way.",
      },
    },
    slots: [
      {
        name: "",
        description:
          "Direct met-reference children; their authored flow content remains authoritative.",
      },
    ],
    cssParts: [
      {
        name: "heading",
        description: "The optional visible bibliography heading.",
      },
      {
        name: "list",
        description: "The semantic bibliography entry container.",
      },
      {
        name: "section",
        description: "The bibliography section (carries `inset`).",
      },
    ],
    cssProperties: [
      {
        name: "--met-bibliography-border",
        description: "Thin row-separator color.",
      },
      {
        name: "--met-bibliography-muted",
        description: "Secondary bibliography text color.",
        default: "var(--met-color-text-muted)",
      },
      {
        name: "--met-bibliography-soft",
        description: "Subtle background used by the soft variant.",
      },
      {
        name: "--met-bibliography-gap",
        description: "Space between entries (the `gap` prop sets it).",
      },
      {
        name: "--met-bibliography-padding",
        description:
          "Inner padding of each entry (the `padding` prop sets it).",
      },
      {
        name: "--met-bibliography-inset",
        description: "Padding of the section (the `inset` prop sets it).",
      },
      {
        name: "--met-bibliography-indent",
        description:
          "List indent of the legacy variant (the `indent` prop sets it).",
      },
      {
        name: "--met-bibliography-size",
        description: "Entry font size (the `size` prop sets it).",
      },
      {
        name: "--met-bibliography-leading",
        description: "Entry line height (the `leading` prop sets it).",
      },
      {
        name: "--met-bibliography-radius",
        description:
          "Corner radius of the soft panel and of cards (the `radius` prop sets it).",
        default: "var(--radius-lg, var(--met-radius-lg))",
      },
      {
        name: "--met-bibliography-marker-color",
        description: "Marker (bullet / number) color.",
      },
    ],
  });
