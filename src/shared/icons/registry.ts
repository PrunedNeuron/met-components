// The one icon registry, framework-free: icon *data* (lucide's IconNode
// arrays from the vanilla `lucide` package - plain arrays, no React, fully
// tree-shakable), keyed by a stable project name. Two thin renderers sit
// on top of it:
//   - ./svg.ts   createIcon(name) -> SVGSVGElement, for React-free
//                custom elements (met-slider, met-table, ...)
//   - ./react.ts the same icons as lucide-react components, for the React
//                components (identical markup to lucide-react's own icons)
// Adding an icon here makes it available to both, from the same path data.
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChartLine,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Database,
  Download,
  FileText,
  FlaskConical,
  Globe,
  type IconNode,
  Image,
  Info,
  Layers,
  List,
  Map as MapIcon,
  Microscope,
  Mouse,
  Pause,
  Play,
  RotateCw,
  Search,
  Sigma,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide";

export type { IconNode };

/** Every icon the project draws, by its lucide name (kebab-case). */
export const ICON_NODES = {
  "arrow-left": ArrowLeft,
  "arrow-right": ArrowRight,
  "book-open": BookOpen,
  "calendar-days": CalendarDays,
  "chart-line": ChartLine,
  check: Check,
  "chevron-down": ChevronDown,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  "cloud-rain": CloudRain,
  database: Database,
  download: Download,
  "file-text": FileText,
  "flask-conical": FlaskConical,
  globe: Globe,
  image: Image,
  info: Info,
  layers: Layers,
  list: List,
  map: MapIcon,
  microscope: Microscope,
  mouse: Mouse,
  pause: Pause,
  play: Play,
  "rotate-cw": RotateCw,
  search: Search,
  sigma: Sigma,
  users: Users,
  x: X,
  "zoom-in": ZoomIn,
  "zoom-out": ZoomOut,
} as const satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICON_NODES;
