/**
 * The reasons a reference keeps its authored body instead of a generated
 * entry (decideReferenceContent() `blockers`), and the notes a generated
 * entry carries (`notes`: `residual:*`), documented once. The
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
      "Text the extractor could not place in any field, such as a note, a place after a publisher or a conference name it did not recognise. A note, not a blocker: the entry is still constructed. Only text that adds to the fields (a short note) is a residual; a restatement is `represented`, a partial one `unresolved`.",
    fix: "Nothing is lost: the text is carried into the constructed entry as written, before its links (a left-over link after them, or on the text it was on). Remove it, or move it into an attribute, if it should not be shown.",
  },
  represented: {
    label: "represented:<text>",
    trigger:
      "Text the extractor did not place in a field, but every word of which is a word, number or abbreviation of the fields the entry states: the title as first written, an abbreviated journal beside the full name given as an attribute, a volume in parentheses. A note, not a blocker.",
    fix: "Nothing to do: the entry states it once, from the fields. The note records that the text was a restatement, not lost.",
  },
  unresolved: {
    label: "unresolved:<text>",
    trigger:
      "Text no field holds that partly restates the fields and partly says something else (or is too long to be a note), so the entry could neither leave it out nor append it without misstating or repeating the reference.",
    fix: 'Supply the field it belongs to as an attribute (often `publication-title` or `container-title`), or set `content-source="enhanced"` to keep the wording with formatted fields.',
  },
  unshown: {
    label: "unshown:<field>",
    trigger:
      "The text holds a field the generated entry cannot print, such as a URL that is not safe to link. Recognised fields (PMID, ISSN, ISBN, a full date, an arXiv id or landing page beside a DOI, an issue without a volume) are printed and never block.",
    fix: "Correct the field, or keep the body as written.",
  },
  markup: {
    label: "markup:<i|b|sub|sup|code>",
    trigger:
      "Formatting in the text that the constructed entry cannot carry: it is not on text the entry shows, or it is emphasis inside text the entry already sets in that style, or it marks only some copies of text that appears more than once, so it cannot be matched to its copy. Subscripts, superscripts, code and emphasis on part of a field are carried onto the entry; emphasis over a whole field is presentation, decided by `title-style` and `container-style`.",
    fix: 'Move the formatting onto the field text, or set `content-source="manual"` to keep the body exactly.',
  },
  "link-mismatch": {
    label: "link-mismatch",
    trigger:
      "A link whose text is an address (a DOI or URL) leads somewhere else, so the entry cannot tell which one is meant.",
    fix: "Correct the link or its text.",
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
  "authors-irregular": {
    label: "authors-irregular",
    trigger:
      'The author list has a slip that was read around: missing or repeated initials ("Myagkov, P. Seifert, ..."), "and co-authors", or a group\'s name after "et al.". The names are used for citations and exports; the entry stays as written.',
    fix: "Correct the list, or set `authors`.",
  },
  "year-irregular": {
    label: "year-irregular",
    trigger:
      'The year is followed by unusual punctuation ("1992b.:", "2020, Title"). It is used for citations and exports; the entry stays as written.',
    fix: "Write `2020: Title`, or set `year`.",
  },
  "title-ambiguous": {
    label: "title-ambiguous",
    trigger: "The title cannot be told apart from what follows it.",
    fix: "Set `publication-title`.",
  },
  "address-introduced": {
    label: "address-introduced",
    trigger:
      'Words run straight into a link\'s address ("code https://...") and say what it holds, without a colon or a phrase such as "available at": what they mean for the link is not the entry\'s to guess.',
    fix: "Write `Code: https://...`, or set `related-url` and `related-role`.",
  },
  "related-conflict": {
    label: "related-conflict",
    trigger: "One related address has different labels for the same role.",
    fix: "Use one label per address and role.",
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
