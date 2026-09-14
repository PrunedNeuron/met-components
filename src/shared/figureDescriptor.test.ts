import { describe, expect, it } from "vitest";
import {
  type FigureDescriptor,
  getFigureDescriptor,
  resolveDescriptorRatio,
  setFigureDescriptor,
} from "./figureDescriptor";

const sampleDescriptor: FigureDescriptor = {
  src: "a.png",
  alt: "",
  lightbox: true,
  zoomable: true,
  maxZoom: 4,
};

describe("setFigureDescriptor / getFigureDescriptor", () => {
  it("returns undefined for an element that has never had a descriptor set", () => {
    const el = document.createElement("met-figure");
    expect(getFigureDescriptor(el)).toBeUndefined();
  });

  it("returns the latest descriptor set for a given element", () => {
    const el = document.createElement("met-figure");
    setFigureDescriptor(el, sampleDescriptor);
    expect(getFigureDescriptor(el)).toEqual(sampleDescriptor);
  });

  it("keeps two different elements' descriptors independent", () => {
    const a = document.createElement("met-figure");
    const b = document.createElement("met-figure");
    setFigureDescriptor(a, sampleDescriptor);
    expect(getFigureDescriptor(a)).toEqual(sampleDescriptor);
    expect(getFigureDescriptor(b)).toBeUndefined();
  });

  it("a later set() overwrites the earlier one for the same element", () => {
    const el = document.createElement("met-figure");
    setFigureDescriptor(el, sampleDescriptor);
    const updated: FigureDescriptor = { ...sampleDescriptor, src: "b.png" };
    setFigureDescriptor(el, updated);
    expect(getFigureDescriptor(el)).toEqual(updated);
  });
});

describe("resolveDescriptorRatio", () => {
  it("prefers an explicit CSS ratio string", () => {
    expect(resolveDescriptorRatio("16/9", 100, 100)).toBeCloseTo(16 / 9);
    expect(resolveDescriptorRatio("4/3", undefined, undefined)).toBeCloseTo(
      4 / 3,
    );
  });

  it("tolerates whitespace around the slash", () => {
    expect(resolveDescriptorRatio("16 / 9", undefined, undefined)).toBeCloseTo(
      16 / 9,
    );
  });

  it("falls back to intrinsicWidth/intrinsicHeight when ratio is absent", () => {
    expect(resolveDescriptorRatio(undefined, 1600, 900)).toBeCloseTo(16 / 9);
  });

  it("falls back to intrinsic dimensions when ratio is an unparseable string", () => {
    expect(resolveDescriptorRatio("not-a-ratio", 1600, 900)).toBeCloseTo(
      16 / 9,
    );
  });

  it("returns undefined when neither ratio nor intrinsic dimensions are given", () => {
    expect(
      resolveDescriptorRatio(undefined, undefined, undefined),
    ).toBeUndefined();
  });

  it("ignores zero/negative intrinsic dimensions", () => {
    expect(resolveDescriptorRatio(undefined, 0, 900)).toBeUndefined();
    expect(resolveDescriptorRatio(undefined, 1600, 0)).toBeUndefined();
  });

  it("ignores only one of intrinsicWidth/intrinsicHeight being given", () => {
    expect(resolveDescriptorRatio(undefined, 1600, undefined)).toBeUndefined();
    expect(resolveDescriptorRatio(undefined, undefined, 900)).toBeUndefined();
  });
});
