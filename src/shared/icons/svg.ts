// Framework-free renderer for the shared icon registry: builds the same
// <svg> lucide draws (24x24 viewBox, 2px round-capped outline in
// currentColor), with no React. Decorative by default (aria-hidden,
// focusable=false); the control that holds it carries the accessible name.
import { ICON_NODES, type IconName } from "./registry";

const SVG_NS = "http://www.w3.org/2000/svg";

const DEFAULT_ATTRIBUTES: Readonly<Record<string, string>> = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true",
  focusable: "false",
};

/**
 * A new `<svg>` element for `name`. `attributes` are added to (or override)
 * the defaults - e.g. `{ class: "met-icon", width: "16", height: "16" }`.
 */
export function createIcon(
  name: IconName,
  attributes: Readonly<Record<string, string>> = {},
): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  for (const [key, value] of Object.entries({
    ...DEFAULT_ATTRIBUTES,
    ...attributes,
  })) {
    svg.setAttribute(key, value);
  }
  for (const [tag, childAttributes] of ICON_NODES[name]) {
    const child = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(childAttributes)) {
      if (value !== undefined) child.setAttribute(key, String(value));
    }
    svg.append(child);
  }
  return svg;
}
