export type OptionalPackage = {
  macros: readonly string[];
  environments?: readonly string[];
  overridesBase?: boolean;
  options?: Record<string, unknown>;
  load: () => Promise<unknown>;
};
export type OptionalPackageName =
  | "mhchem"
  | "physics"
  | "cancel"
  | "color"
  | "gensymb"
  | "boldsymbol";
export const OPTIONAL_PACKAGES: Readonly<
  Record<OptionalPackageName, OptionalPackage>
>;
export const DEFAULT_PACKAGES: Readonly<Record<OptionalPackageName, boolean>>;
export type SiteMacros = Readonly<
  Record<string, string | readonly [string, ...unknown[]]>
>;
export function withMacroDefinitions(tex: string, macros: SiteMacros): string;
export function packagesUsedBy(
  tex: string,
  enabled: Partial<Record<string, boolean>>,
  macros?: SiteMacros,
): OptionalPackageName[];
export function registerPackages(
  texJax: unknown,
  names: readonly string[],
): Promise<void>;
