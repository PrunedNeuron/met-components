export const DISPLAY_ENVIRONMENTS: readonly string[];
export type DelimiterPattern = {
  source: string;
  display: boolean;
  strip: number;
};
export const DELIMITER_PATTERNS: readonly DelimiterPattern[];
export type DelimitedMath = {
  start: number;
  end: number;
  tex: string;
  display: boolean;
};
export function findDelimitedMath(text: string): DelimitedMath[];
export function hasDelimitedMath(text: string): boolean;
