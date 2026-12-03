/**
 * The names a `<met-tab icon="...">` accepts - kept free of any icon import
 * so the contract (and everything generated from it) never pulls the
 * drawings in. tabIcons.ts maps each name to its lucide-react icon.
 */
export const TAB_ICON_NAMES = [
  "book",
  "calendar",
  "chart",
  "data",
  "document",
  "globe",
  "image",
  "info",
  "lab",
  "layers",
  "list",
  "map",
  "math",
  "microscope",
  "people",
  "weather",
] as const;

export type TabIconName = (typeof TAB_ICON_NAMES)[number];

const NAMES: ReadonlySet<string> = new Set(TAB_ICON_NAMES);

export function isTabIconName(value: string): value is TabIconName {
  return NAMES.has(value);
}
