import { render } from "@testing-library/react";
import type { LucideIcon } from "lucide-react";
import * as Lucide from "lucide-react";
import { describe, expect, it } from "vitest";
import { reactIcon } from "./react";
import { ICON_NODES, type IconName } from "./registry";
import { createIcon } from "./svg";

const pascal = (name: string) =>
  name.replace(/(^|-)([a-z])/g, (_, __, c: string) => c.toUpperCase());

const names = Object.keys(ICON_NODES) as IconName[];

/** lucide-react's own prebuilt component for a registry name. */
function prebuilt(name: IconName): LucideIcon {
  const icon = (Lucide as unknown as Record<string, LucideIcon | undefined>)[
    pascal(name)
  ];
  if (!icon) throw new Error(`lucide-react has no ${pascal(name)}`);
  return icon;
}

describe("shared icon registry", () => {
  // Identical markup, except lucide-react's deprecated alias class names
  // (e.g. "lucide-line-chart" beside "lucide-chart-line"), which nothing
  // styles.
  const withoutAliasClasses = (html: string) =>
    html.replace(/class="(lucide lucide-[a-z0-9-]+)[^"]*"/, 'class="$1"');

  it.each(names)(
    "%s renders exactly what lucide-react's own icon renders",
    (name) => {
      const Original = prebuilt(name);
      const Registry = reactIcon(name);
      const ours = render(<Registry />).container.innerHTML;
      const theirs = render(<Original />).container.innerHTML;
      expect(ours).toBe(withoutAliasClasses(theirs));
    },
  );

  it.each(names)("%s draws the same shapes without React", (name) => {
    const Original = prebuilt(name);
    const reactSvg = render(<Original />).container.querySelector("svg");
    const svg = createIcon(name);
    expect(svg.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    for (const attr of [
      "viewBox",
      "fill",
      "stroke",
      "stroke-width",
      "stroke-linecap",
      "stroke-linejoin",
    ]) {
      expect(svg.getAttribute(attr)).toBe(reactSvg?.getAttribute(attr));
    }
    expect(svg.innerHTML).toBe(reactSvg?.innerHTML);
  });

  it("lets callers add or override attributes", () => {
    const svg = createIcon("check", { class: "met-icon", "stroke-width": "3" });
    expect(svg.getAttribute("class")).toBe("met-icon");
    expect(svg.getAttribute("stroke-width")).toBe("3");
  });
});
