import {
  BookOpen,
  CalendarDays,
  ChartLine,
  CloudRain,
  Database,
  FileText,
  FlaskConical,
  Globe,
  Image,
  Info,
  Layers,
  List,
  Map as MapIcon,
  Microscope,
  Sigma,
  Users,
} from "lucide-react";
import type { TabIconName } from "./tabIconNames";

/**
 * The icons a `<met-tab icon="...">` can show before its label - a small,
 * fixed set chosen for research/project pages (named by meaning, not by
 * the drawing), so the bundle only ever carries these sixteen and the
 * contract can list them (tabIconNames.ts). lucide-react, like every other icon here
 * (shared/icons.tsx).
 */
export const TAB_ICONS: Record<TabIconName, typeof BookOpen> = {
  calendar: CalendarDays,
  chart: ChartLine,
  weather: CloudRain,
  data: Database,
  document: FileText,
  lab: FlaskConical,
  globe: Globe,
  image: Image,
  info: Info,
  layers: Layers,
  list: List,
  map: MapIcon,
  microscope: Microscope,
  math: Sigma,
  book: BookOpen,
  people: Users,
};
