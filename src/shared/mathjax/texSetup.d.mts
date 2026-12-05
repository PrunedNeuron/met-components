export const TEX_PACKAGES: readonly string[];
export type Numbering = "none" | "ams" | "all";
export const UNDEFINED_ATTRIBUTE: string;
export const NUMBERING_TAGS: Readonly<Record<Numbering, string>>;
export function equationId(label: string): string;
export function texOptions(config?: {
  macros?: Record<string, string | [string, number]>;
  numbering?: Numbering;
}): {
  packages: string[];
  macros: Record<string, string | [string, number]>;
  maxMacros: number;
  tags: string;
  ignoreDuplicateLabels: boolean;
};
export function usesNumbering(
  tex: string,
  display: boolean,
  numbering: Numbering,
): boolean;
export const MATHML_ELEMENTS: readonly string[];
export const MATHML_ATTRIBUTES: readonly string[];
export const MATHML_VALUE: RegExp;
export function sanitizeMathml(mathml: string): string | null;
