/** Reference metadata extraction modes, kept apart from the extractor
 * itself so reading a setting never loads the parser. */
const EXTRACT_MODES = ["off", "auto", "strict"] as const;
export type ExtractMode = (typeof EXTRACT_MODES)[number];

export const resolveExtractMode = (value: unknown): ExtractMode | undefined =>
  EXTRACT_MODES.includes(value as ExtractMode)
    ? (value as ExtractMode)
    : undefined;
