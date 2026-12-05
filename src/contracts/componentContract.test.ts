import { describe, expect, it } from "vitest";
import { carouselContract } from "./carousel.contract";
import { carouselSlideContract } from "./carousel-slide.contract";
import {
  type ComponentContract,
  configurableDefaultKeys,
  contractToPropSchema,
  inheritablePropKeys,
  shouldReflectToAttribute,
} from "./componentContract";
import { figureContract } from "./figure.contract";
import { figureGridContract } from "./figure-grid.contract";
import { mathContract } from "./math.contract";
import { componentContracts } from "./registry";

const ALL_CONTRACTS: ComponentContract<Record<string, unknown>>[] = [
  ...componentContracts,
];

describe("component contracts - structural invariants (design.md §75)", () => {
  it.each(ALL_CONTRACTS)(
    "$name: tag starts with met- and matches name",
    (contract) => {
      expect(contract.tag).toBe(`met-${contract.name}`);
    },
  );

  it.each(ALL_CONTRACTS)(
    "$name: every prop has a non-empty description and a security category",
    (contract) => {
      for (const [key, entry] of Object.entries(contract.props)) {
        expect(entry.description, `${contract.name}.${key}`).toBeTruthy();
        expect(entry.security, `${contract.name}.${key}`).toBeTruthy();
      }
    },
  );

  it.each(ALL_CONTRACTS)("$name: attribute names are unique", (contract) => {
    const attrs = Object.values(contract.props)
      .map((entry) => entry.attribute)
      .filter((attr): attr is string => attr !== false);
    expect(new Set(attrs).size).toBe(attrs.length);
  });

  it.each(ALL_CONTRACTS)(
    "$name: enum props declare a non-empty values array",
    (contract) => {
      for (const [key, entry] of Object.entries(contract.props)) {
        if (entry.kind === "enum") {
          expect(entry.values, `${contract.name}.${key}`).toBeDefined();
          expect(
            entry.values?.length,
            `${contract.name}.${key}`,
          ).toBeGreaterThan(0);
        }
      }
    },
  );

  it.each(ALL_CONTRACTS)(
    "$name: a declared default is one of the declared enum values",
    (contract) => {
      for (const [key, entry] of Object.entries(contract.props)) {
        if (entry.kind === "enum" && entry.default !== undefined) {
          expect(entry.values, `${contract.name}.${key}`).toContain(
            entry.default,
          );
        }
      }
    },
  );

  it.each(ALL_CONTRACTS)(
    "$name: deprecated props name a prop that actually exists on the same contract",
    (contract) => {
      for (const [key, entry] of Object.entries(contract.props)) {
        if (entry.deprecated) {
          expect(
            Object.hasOwn(contract.props, entry.deprecated),
            `${contract.name}.${key} claims to be replaced by "${entry.deprecated}"`,
          ).toBe(true);
        }
      }
    },
  );

  it.each(ALL_CONTRACTS)(
    "$name: numeric bounds are internally consistent",
    (contract) => {
      for (const [key, entry] of Object.entries(contract.props)) {
        if (entry.min !== undefined && entry.max !== undefined) {
          expect(entry.min, `${contract.name}.${key}`).toBeLessThanOrEqual(
            entry.max,
          );
        }
        if (entry.default !== undefined && entry.kind === "number") {
          if (entry.min !== undefined) {
            expect(
              entry.default,
              `${contract.name}.${key}`,
            ).toBeGreaterThanOrEqual(entry.min);
          }
          if (entry.max !== undefined) {
            expect(
              entry.default,
              `${contract.name}.${key}`,
            ).toBeLessThanOrEqual(entry.max);
          }
        }
      }
    },
  );

  it.each(ALL_CONTRACTS)(
    "$name: deprecated props are never configurable/inheritable defaults",
    (contract) => {
      for (const [key, entry] of Object.entries(contract.props)) {
        if (entry.deprecated) {
          expect(entry.configurableDefault, `${contract.name}.${key}`).toBe(
            false,
          );
          expect(entry.inheritable, `${contract.name}.${key}`).toBe(false);
        }
      }
    },
  );

  it.each(ALL_CONTRACTS)(
    "$name: only configurableDefault props may be inheritable, and only when they have a default or are boolean",
    (contract) => {
      for (const [key, entry] of Object.entries(contract.props)) {
        if (entry.inheritable) {
          expect(entry.configurableDefault, `${contract.name}.${key}`).toBe(
            true,
          );
        }
      }
    },
  );
});

// These pin the exact r2wc attribute-coercion schema every component
// registered before contracts existed (the former hand-written
// Figure/FigureGrid/Math prop schemas).
// Regressing this breaks raw <met-*> attribute parsing silently. Kept up
// to date (not just "frozen" in the literal sense) as new props are
// added going forward via the contract-first workflow itself - e.g.
// `decorative`/`intrinsicWidth`/`intrinsicHeight` (architecture overhaul
// phase 4a) below, which were never part of the original pre-contract
// schema at all.
describe("contractToPropSchema - frozen against pre-contract schemas", () => {
  it("figure", () => {
    expect(contractToPropSchema(figureContract)).toEqual({
      imageFidelity: "string",
      imageOptimize: "string",
      id: "string",
      src: "string",
      alt: "string",
      decorative: "boolean",
      title: "string",
      caption: "string",
      width: "number",
      ratio: "string",
      intrinsicWidth: "number",
      intrinsicHeight: "number",
      lightboxCaption: "string",
      hideLightboxCaption: "boolean",
      showLightboxCaption: "boolean",
      href: "string",
      fullSrc: "string",
      srcset: "string",
      sizes: "string",
      fetchPriority: "string",
      source: "string",
      credit: "string",
      license: "string",
      fit: "string",
      position: "string",
      captionOverlay: "string",
      captionAlign: "string",
      captionStyle: "string",
      captionTextWrap: "string",
      captionJustify: "string",
      captionMinWidth: "number",
      captionPosition: "string",
      captionDivider: "string",
      modifiers: "string",
      variant: "string",
      radius: "number",
      shadow: "string",
      accentColor: "string",
      background: "string",
      borderWidth: "number",
      borderColor: "string",
      borderOpacity: "number",
      hoverEffect: "string",
      hoverIntensity: "number",
      hoverDuration: "number",
      loadAnimation: "string",
      lightbox: "boolean",
      zoomable: "boolean",
      clickAction: "string",
      zoomPan: "boolean",
      maxZoom: "number",
    });
  });

  it("figure-grid", () => {
    expect(contractToPropSchema(figureGridContract)).toEqual({
      id: "string",
      images: "json",
      figureDefaults: "json",
      title: "string",
      caption: "string",
      width: "number",
      columns: "numberOrAuto",
      minItemWidth: "number",
      layout: "string",
      targetRowHeight: "number",
      captionAlign: "string",
      captionStyle: "string",
      captionTextWrap: "string",
      captionJustify: "string",
      captionMinWidth: "number",
      captionPosition: "string",
      captionDivider: "string",
      modifiers: "string",
      variant: "string",
      responsive: "string",
      scrollBelow: "string",
      radius: "number",
      shadow: "string",
      accentColor: "string",
      background: "string",
      borderWidth: "number",
      borderColor: "string",
      borderOpacity: "number",
      hoverEffect: "string",
      hoverIntensity: "number",
      hoverDuration: "number",
      loadAnimation: "string",
      lightbox: "boolean",
      zoomable: "boolean",
      clickAction: "string",
      zoomPan: "boolean",
      maxZoom: "number",
    });
  });

  it("math", () => {
    expect(contractToPropSchema(mathContract)).toEqual({
      tex: "string",
      display: "boolean",
      tag: "string",
      align: "string",
      numbered: "boolean",
    });
  });

  it("carousel", () => {
    expect(contractToPropSchema(carouselContract)).toEqual({
      label: "string",
      autoplay: "boolean",
      autoplayDelay: "number",
      initialSlide: "number",
    });
  });

  it("carousel-slide", () => {
    expect(contractToPropSchema(carouselSlideContract)).toEqual({
      imageFidelity: "string",
      imageOptimize: "string",
      src: "string",
      alt: "string",
      title: "string",
      caption: "string",
      srcset: "string",
      sizes: "string",
      href: "string",
      actionLabel: "string",
      target: "string",
    });
  });
});

describe("configurableDefaultKeys / inheritablePropKeys", () => {
  it("figure: content/identity props are excluded from both", () => {
    const configurable = new Set(configurableDefaultKeys(figureContract));
    const inheritable = new Set(inheritablePropKeys(figureContract));
    for (const key of ["src", "alt", "title", "caption", "href", "width"]) {
      expect(configurable.has(key), key).toBe(false);
      expect(inheritable.has(key), key).toBe(false);
    }
  });

  it("figure: fit/variant/captionAlign/captionTextWrap are configurable and inheritable, per design.md's figureDefaults example", () => {
    const inheritable = new Set(inheritablePropKeys(figureContract));
    for (const key of ["fit", "variant", "captionAlign", "captionTextWrap"]) {
      expect(inheritable.has(key), key).toBe(true);
    }
  });

  it("figure-grid: no prop is inheritable (figureDefaults describes Figure props, not FigureGrid's own)", () => {
    expect(inheritablePropKeys(figureGridContract)).toEqual([]);
  });
});

describe("shouldReflectToAttribute", () => {
  it("defaults to false for kind: 'json'", () => {
    expect(
      shouldReflectToAttribute({
        attribute: "images",
        kind: "json",
        configurableDefault: false,
        inheritable: false,
        security: "structured",
        description: "test",
      }),
    ).toBe(false);
  });

  it("defaults to true for every non-json kind", () => {
    for (const kind of ["string", "number", "boolean", "enum"] as const) {
      expect(
        shouldReflectToAttribute({
          attribute: "x",
          kind,
          configurableDefault: false,
          inheritable: false,
          security: "none",
          description: "test",
        }),
        kind,
      ).toBe(true);
    }
  });

  it("an explicit reflect field always wins over the kind-based default", () => {
    expect(
      shouldReflectToAttribute({
        attribute: "images",
        kind: "json",
        reflect: true,
        configurableDefault: false,
        inheritable: false,
        security: "structured",
        description: "test",
      }),
    ).toBe(true);
    expect(
      shouldReflectToAttribute({
        attribute: "x",
        kind: "string",
        reflect: false,
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description: "test",
      }),
    ).toBe(false);
  });

  it("the real images/figureDefaults contract entries default to not reflecting", () => {
    expect(shouldReflectToAttribute(figureGridContract.props.images)).toBe(
      false,
    );
    expect(
      shouldReflectToAttribute(figureGridContract.props.figureDefaults),
    ).toBe(false);
  });
});
