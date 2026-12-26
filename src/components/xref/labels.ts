/** The short forms journals use in running text (Copernicus/AMS house
 * style): Fig./Figs., Eq./Eqs., Sect./Sects.; "Table" is not abbreviated. */
const SHORT_FORMS: ReadonlyArray<[RegExp, string]> = [
  [/^Figures\s+/, "Figs. "],
  [/^Figure\s+/, "Fig. "],
  [/^Equations\s+/, "Eqs. "],
  [/^Equation\s+/, "Eq. "],
  [/^Sections\s+/, "Sects. "],
  [/^Section\s+/, "Sect. "],
];

/** Shortens a label only when it clearly begins with one of those words -
 * anything else is returned unchanged rather than guessed at. */
export function shortenLabel(label: string): string {
  for (const [pattern, short] of SHORT_FORMS) {
    if (pattern.test(label)) return label.replace(pattern, short);
  }
  return label;
}

/** The attribute that names a component a cross-reference can point at. */
export const NAME_ATTRIBUTES: Record<string, string> = {
  "met-table": "title",
  "met-figure-grid": "title",
  "met-tab": "label",
  "met-bibliography": "label",
  "met-project-section": "heading",
  "met-project-body": "heading",
  "met-project-references": "heading",
};
