/**
 * The reasons a reference keeps its authored body instead of a generated
 * entry (decideReferenceContent() `blockers`), documented once. The
 * Storybook guide's table and the Reference lab read this list, and
 * referenceBlockers.test.ts fails if the pipeline can emit a reason that
 * is not here.
 *
 * A blocker is `family` or `family:detail` (`unshown:pmid`,
 * `residual:Berlin`); the detail names the field, span kind or text.
 */
export type BlockerDoc = {
  /** What the reader sees in diagnostics, with `<detail>` for the part after `:`. */
  label: string;
  /** What in the authored entry causes it. */
  trigger: string;
  /** How an author makes the entry generate (or why keeping it is right). */
  fix: string;
};

export const BLOCKER_DOCS: Readonly<Record<string, BlockerDoc>> = {
  residual: {
    label: "residual:<text>",
    trigger:
      "Text the extractor could not place in any field, such as a note, a second sentence or a conference name it did not recognise.",
    fix: "Keep the body (the text is shown as written, its journal and title still styled), remove the extra wording, or move it into an attribute the entry shows.",
  },
  unshown: {
    label: "unshown:<field>",
    trigger:
      "The text holds a field the generated entry does not print, such as a PMID, an ISSN, an ISBN outside a book, a full date, an arXiv id beside a DOI or an issue without a volume.",
    fix: "Keep the body, or drop the field from the text if it does not need to be shown. Attributes still feed exports and structured data.",
  },
  markup: {
    label: "markup:<i|b|sub|sup|code>",
    trigger:
      "Formatting the generated entry would not reproduce: italics or bold on part of a name, subscripts (H₂O), superscripts or code.",
    fix: "Keep the body. Italics on the whole journal (or a book's title) and a bold volume are reproduced and do not block. A body with subscripts, superscripts or code is shown exactly as authored, without in-place styling.",
  },
  missing: {
    label: "missing:<field>",
    trigger:
      "The entry type needs a field that was neither written as an attribute nor read from the text, for example a journal article without a journal. `a|b` means one of them.",
    fix: "Add the attribute (`container-title`, `year`, ...) or complete the text.",
  },
  ambiguous: {
    label: "ambiguous:<field>",
    trigger:
      "Two readings of the text compete for a field, for example where the title ends and the journal begins.",
    fix: "Set the field as an attribute; the attribute settles the question and the rest is still read from the text.",
  },
  "authors-ambiguous": {
    label: "authors-ambiguous",
    trigger: "The author list can be split into names in more than one way.",
    fix: "Set `authors` (`Surname, Initials; Surname, Initials`).",
  },
  "title-ambiguous": {
    label: "title-ambiguous",
    trigger: "The title cannot be told apart from what follows it.",
    fix: "Set `publication-title`.",
  },
  "editors-ambiguous": {
    label: "editors-ambiguous",
    trigger: "A chapter's editor list cannot be read with certainty.",
    fix: "Set `editor`.",
  },
  "year-not-found": {
    label: "year-not-found",
    trigger:
      "No publication year (or status such as `in press`) was found where the convention puts it.",
    fix: "Set `year` (or `status`).",
  },
  "tail-too-long": {
    label: "tail-too-long",
    trigger:
      "The part after the authors and year is too long to be one reference, often several references in one entry.",
    fix: "Split the entry, or keep the body.",
  },
  "too-long": {
    label: "too-long",
    trigger: "The whole body exceeds the length of any single reference.",
    fix: "Split the entry, or keep the body.",
  },
  empty: {
    label: "empty",
    trigger: "The body has no text to read.",
    fix: "Nothing to fix: with no body, the entry is written from its attributes.",
  },
  "empty-entry": {
    label: "empty-entry",
    trigger:
      "The resolved metadata would produce an empty entry, so there is nothing to show instead of the body.",
    fix: "Add attributes or a readable body.",
  },
  "not-analysed": {
    label: "not-analysed",
    trigger:
      '`content-source="auto"` with extraction off: the body was never read, so nothing can be rebuilt from it.',
    fix: 'Turn on `extract="auto"`, or use `content-source="generated"` with complete attributes.',
  },
};

/** The family a blocker belongs to (`unshown:pmid` -> `unshown`). */
export const blockerFamily = (blocker: string): string =>
  blocker.split(":", 1)[0] as string;

/** The documentation of a blocker, or undefined for an unknown code. */
export const blockerDoc = (blocker: string): BlockerDoc | undefined =>
  BLOCKER_DOCS[blockerFamily(blocker)];
