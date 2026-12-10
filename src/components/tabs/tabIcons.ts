import { type IconComponent, reactIcon } from "../../shared/icons/react";
import type { IconName } from "../../shared/icons/registry";
import type { TabIconName } from "./tabIconNames";

/**
 * The icons a `<met-tab icon="...">` can show before its label - a small,
 * fixed set chosen for research/project pages (named by meaning, not by
 * the drawing), so the bundle only ever carries these sixteen and the
 * contract can list them (tabIconNames.ts). Drawn from the shared icon
 * registry (shared/icons/registry.ts) like every other icon.
 */
const TAB_ICON_NAMES: Record<TabIconName, IconName> = {
  calendar: "calendar-days",
  chart: "chart-line",
  weather: "cloud-rain",
  data: "database",
  document: "file-text",
  lab: "flask-conical",
  globe: "globe",
  image: "image",
  info: "info",
  layers: "layers",
  list: "list",
  map: "map",
  microscope: "microscope",
  math: "sigma",
  book: "book-open",
  people: "users",
};

export const TAB_ICONS = Object.fromEntries(
  Object.entries(TAB_ICON_NAMES).map(([tab, icon]) => [tab, reactIcon(icon)]),
) as Record<TabIconName, IconComponent>;
