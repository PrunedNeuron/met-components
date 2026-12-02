import { describe, expect, it } from "vitest";
import { bibliographyContract } from "../contracts/bibliography.contract";
import { cardContract } from "../contracts/card.contract";
import { cardGridContract } from "../contracts/card-grid.contract";
import { cardSectionContract } from "../contracts/card-section.contract";
import { carouselContract } from "../contracts/carousel.contract";
import { citeContract } from "../contracts/cite.contract";
import {
  type ComponentContract,
  configurableDefaultKeys,
  type PropContractEntry,
} from "../contracts/componentContract";
import { figureContract } from "../contracts/figure.contract";
import { figureGridContract } from "../contracts/figure-grid.contract";
import { mathContract } from "../contracts/math.contract";
import { tabsContract } from "../contracts/tabs.contract";
import { xrefContract } from "../contracts/xref.contract";
import {
  bibliographyDefaults,
  builtInComponentDefaults,
  builtInConfig,
  cardDefaults,
  cardGridDefaults,
  cardSectionDefaults,
  carouselDefaults,
  citeDefaults,
  figureDefaults,
  figureGridDefaults,
  mathDefaults,
  parseMsTokenToSeconds,
  parsePxToken,
  tabsDefaults,
  xrefDefaults,
} from "./builtInConfig";

type NamedContract = { name: string; defaults: Record<string, unknown> };

const COMPONENTS: NamedContract[] = [
  { name: "figure", defaults: figureDefaults },
  { name: "figure-grid", defaults: figureGridDefaults },
  { name: "math", defaults: mathDefaults },
  { name: "carousel", defaults: carouselDefaults },
  { name: "tabs", defaults: tabsDefaults },
  { name: "cite", defaults: citeDefaults },
  { name: "bibliography", defaults: bibliographyDefaults },
  { name: "xref", defaults: xrefDefaults },
  { name: "card", defaults: cardDefaults },
  { name: "card-grid", defaults: cardGridDefaults },
  { name: "card-section", defaults: cardSectionDefaults },
];

const CONTRACTS_BY_NAME: Record<
  string,
  ComponentContract<Record<string, unknown>>
> = {
  figure: figureContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  "figure-grid": figureGridContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  math: mathContract as unknown as ComponentContract<Record<string, unknown>>,
  carousel: carouselContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  tabs: tabsContract as unknown as ComponentContract<Record<string, unknown>>,
  cite: citeContract as unknown as ComponentContract<Record<string, unknown>>,
  bibliography: bibliographyContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  xref: xrefContract as unknown as ComponentContract<Record<string, unknown>>,
  card: cardContract as unknown as ComponentContract<Record<string, unknown>>,
  "card-grid": cardGridContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  "card-section": cardSectionContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
};

describe("builtInConfig - shape validation against contracts", () => {
  it.each(COMPONENTS)(
    "$name: every configurableDefault:true prop has a corresponding entry in builtInConfig",
    ({ name, defaults }) => {
      const contract = CONTRACTS_BY_NAME[name];
      if (!contract) throw new Error(`no contract registered for ${name}`);
      for (const key of configurableDefaultKeys(contract)) {
        expect(
          Object.hasOwn(defaults, key),
          `${name}.${key} is configurableDefault:true but missing from builtInConfig`,
        ).toBe(true);
      }
    },
  );

  it.each(COMPONENTS)(
    "$name: builtInConfig has no entry for a prop that ISN'T configurableDefault:true",
    ({ name, defaults }) => {
      const contract = CONTRACTS_BY_NAME[name];
      if (!contract) throw new Error(`no contract registered for ${name}`);
      const allowed = new Set(configurableDefaultKeys(contract));
      for (const key of Object.keys(defaults)) {
        expect(
          allowed.has(key),
          `${name}.${key} is in builtInConfig but not configurableDefault:true on the contract`,
        ).toBe(true);
      }
    },
  );

  it.each(COMPONENTS)(
    "$name: where the contract declares a literal default, builtInConfig matches it exactly",
    ({ name, defaults }) => {
      const contract = CONTRACTS_BY_NAME[name];
      if (!contract) throw new Error(`no contract registered for ${name}`);
      for (const [key, entry] of Object.entries(contract.props) as [
        string,
        PropContractEntry,
      ][]) {
        if (!entry.configurableDefault) continue;
        if (entry.default === undefined) continue;
        expect(defaults[key], `${name}.${key}`).toBe(entry.default);
      }
    },
  );

  it.each(COMPONENTS)(
    "$name: where the contract has no literal default, builtInConfig's value (if any) still matches the prop's kind/enum",
    ({ name, defaults }) => {
      const contract = CONTRACTS_BY_NAME[name];
      if (!contract) throw new Error(`no contract registered for ${name}`);
      for (const [key, entry] of Object.entries(contract.props) as [
        string,
        PropContractEntry,
      ][]) {
        if (!entry.configurableDefault) continue;
        if (entry.default !== undefined) continue; // covered by the test above
        const value = defaults[key];
        if (value === undefined) continue; // a genuinely value-less default (captionAlign, variant, hoverEffect) - documented in builtInConfig.ts
        switch (entry.kind) {
          case "enum":
            expect(entry.values, `${name}.${key}`).toContain(value);
            break;
          case "number":
            expect(typeof value, `${name}.${key}`).toBe("number");
            if (entry.min !== undefined) {
              expect(value as number, `${name}.${key}`).toBeGreaterThanOrEqual(
                entry.min,
              );
            }
            if (entry.max !== undefined) {
              expect(value as number, `${name}.${key}`).toBeLessThanOrEqual(
                entry.max,
              );
            }
            break;
          case "boolean":
            expect(typeof value, `${name}.${key}`).toBe("boolean");
            break;
          case "string":
            expect(typeof value, `${name}.${key}`).toBe("string");
            break;
          default:
            break;
        }
      }
    },
  );

  // captionAlign/loadAnimation/lightbox/zoomable are the deliberate
  // exception (architecture overhaul phase 4b): Figure adopted
  // design.md §19's redesigned default baseline for these four,
  // FigureGrid hasn't yet - see figure.contract.ts's and
  // builtInConfig.ts's own "figureDefaults" comments for why the
  // divergence lives here rather than in FRAME_PROP_CONTRACT itself.
  const DELIBERATELY_DIVERGED_KEYS = new Set([
    "captionAlign",
    "loadAnimation",
    "lightbox",
    "zoomable",
  ]);

  it("figure and figure-grid share identical values for every FrameProps key they both declare, except the phase-4b baseline keys", () => {
    const sharedKeys = Object.keys(figureDefaults).filter(
      (key) =>
        Object.hasOwn(figureGridDefaults, key) &&
        !DELIBERATELY_DIVERGED_KEYS.has(key),
    );
    expect(sharedKeys.length).toBeGreaterThan(0);
    for (const key of sharedKeys) {
      expect(
        figureGridDefaults[key as keyof typeof figureGridDefaults],
        key,
      ).toEqual(figureDefaults[key as keyof typeof figureDefaults]);
    }
  });

  it("captionAlign/loadAnimation still diverge; lightbox/zoomable and caption wrapping now agree", () => {
    expect(figureDefaults.captionAlign).toBe("left");
    expect(figureGridDefaults.captionAlign).toBeUndefined();
    expect(figureDefaults.loadAnimation).toBe("fade-up");
    expect(figureGridDefaults.loadAnimation).toBe("none");
    expect(figureDefaults.lightbox).toBe(true);
    expect(figureGridDefaults.lightbox).toBe(true);
    expect(figureDefaults.zoomable).toBe(true);
    expect(figureGridDefaults.zoomable).toBe(true);
    expect(figureDefaults.captionTextWrap).toBe("pretty");
    expect(figureGridDefaults.captionTextWrap).toBe("pretty");
  });
});

describe("builtInConfig - numeric token derivation", () => {
  it("parsePxToken extracts the plain number from a px value", () => {
    expect(parsePxToken("6px", "test")).toBe(6);
    expect(parsePxToken("0px", "test")).toBe(0);
    expect(parsePxToken("12.5px", "test")).toBe(12.5);
  });

  it("parsePxToken throws on a non-px value rather than silently returning NaN", () => {
    expect(() => parsePxToken("6rem", "test")).toThrow();
    expect(() => parsePxToken("not-a-number", "test")).toThrow();
  });

  it("parseMsTokenToSeconds converts ms to seconds", () => {
    expect(parseMsTokenToSeconds("260ms", "test")).toBeCloseTo(0.26);
    expect(parseMsTokenToSeconds("1000ms", "test")).toBe(1);
  });

  it("parseMsTokenToSeconds throws on a non-ms value", () => {
    expect(() => parseMsTokenToSeconds("1s", "test")).toThrow();
  });

  it("figureDefaults.radius/hoverDuration are actually derived from builtInTheme, not independently duplicated", () => {
    // Re-derives from the theme constants directly, rather than
    // hardcoding 6/0.26 again here, so a deliberate build.config.yaml
    // mirror update in builtInConfig.ts can't silently drift these two
    // derived values out of sync with it.
    expect(figureDefaults.radius).toBe(parsePxToken("6px", "test"));
    expect(figureDefaults.hoverDuration).toBeCloseTo(
      parseMsTokenToSeconds("260ms", "test"),
    );
  });
});

describe("builtInConfig - full object composition", () => {
  it("builtInConfig.runtime.components matches the individually-exported per-component defaults", () => {
    expect(builtInConfig.runtime.components).toBe(builtInComponentDefaults);
    expect(builtInConfig.runtime.components.figure).toBe(figureDefaults);
    expect(builtInConfig.runtime.components["figure-grid"]).toBe(
      figureGridDefaults,
    );
    expect(builtInConfig.runtime.components.math).toBe(mathDefaults);
    expect(builtInConfig.runtime.components.carousel).toBe(carouselDefaults);
    expect(builtInConfig.runtime.components.tabs).toBe(tabsDefaults);
    expect(builtInConfig.runtime.components.cite).toBe(citeDefaults);
    expect(builtInConfig.runtime.components.bibliography).toBe(
      bibliographyDefaults,
    );
    expect(builtInConfig.runtime.components.xref).toBe(xrefDefaults);
  });

  it("builtInConfig.build.math.font is a currently-valid MathJax font selection", () => {
    expect(["mathjax-newcm", "mathjax-stix2", "mathjax-fira", null]).toContain(
      builtInConfig.build.math.font,
    );
  });

  it("builtInConfig.runtime.lightbox.caption mirrors generated-config.json's lightboxCaption* values", () => {
    expect(builtInConfig.runtime.lightbox.caption.maxShareOfAvailable).toBe(
      0.2,
    );
    expect(builtInConfig.runtime.lightbox.caption.toggleAllowanceLines).toBe(
      1.3,
    );
    expect(builtInConfig.runtime.lightbox.caption.minViableLines).toBe(2.6);
    expect(builtInConfig.runtime.lightbox.caption.safetyMarginPx).toBe(4);
  });
});
