// React renderer for the shared icon registry: lucide-react components
// built from the registry's own path data with lucide-react's
// createLucideIcon, so the markup is exactly what lucide-react's prebuilt
// icons render, while React-free code (./svg.ts) draws the very same
// paths. Import React icons from here, never from lucide-react directly.
import { createLucideIcon, type LucideIcon } from "lucide-react";

export type { LucideIcon as IconComponent };

import { ICON_NODES, type IconName } from "./registry";

/** The lucide-react component for any registered icon. */
export function reactIcon(name: IconName): LucideIcon {
  // lucide-react renders each node as a React child, so each needs the
  // `key` its prebuilt icons carry (vanilla lucide's data has none). Keys
  // never reach the DOM.
  const node = ICON_NODES[name].map(
    ([tag, attributes], index) =>
      [tag, { ...attributes, key: `${tag}-${index}` }] as const,
  );
  return createLucideIcon(name, node as never);
}

export const Check = reactIcon("check");
export const ChevronDown = reactIcon("chevron-down");
export const ChevronLeft = reactIcon("chevron-left");
export const ChevronRight = reactIcon("chevron-right");
export const CloseIcon = reactIcon("x");
export const Download = reactIcon("download");
export const Mouse = reactIcon("mouse");
export const RotateCw = reactIcon("rotate-cw");
export const Search = reactIcon("search");
export const ZoomIn = reactIcon("zoom-in");
export const ZoomOut = reactIcon("zoom-out");
