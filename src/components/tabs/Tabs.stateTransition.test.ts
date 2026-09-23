import { describe, expect, it } from "vitest";
import { resolveNextActive } from "./Tabs.stateTransition";

const candidates = [
  { id: "abstract", disabled: false },
  { id: "2025", disabled: false },
  { id: "2024", disabled: true },
];

describe("resolveNextActive", () => {
  it("initial resolution: no current, no request - honors the authored active value", () => {
    const result = resolveNextActive({
      candidates,
      currentActive: undefined,
      requestedActive: undefined,
      authoredActive: "2025",
    });
    expect(result).toEqual({
      active: "2025",
      previous: undefined,
      changed: true,
    });
  });

  it("initial resolution: no authored active either - falls back to the first enabled tab", () => {
    const result = resolveNextActive({
      candidates,
      currentActive: undefined,
      requestedActive: undefined,
      authoredActive: undefined,
    });
    expect(result.active).toBe("abstract");
    expect(result.changed).toBe(true);
  });

  it("an invalid authored active value falls back to the first enabled tab", () => {
    const result = resolveNextActive({
      candidates,
      currentActive: undefined,
      requestedActive: undefined,
      authoredActive: "does-not-exist",
    });
    expect(result.active).toBe("abstract");
  });

  it("an authored active value pointing at a disabled tab falls back to the first enabled tab", () => {
    const result = resolveNextActive({
      candidates,
      currentActive: undefined,
      requestedActive: undefined,
      authoredActive: "2024",
    });
    expect(result.active).toBe("abstract");
  });

  it("a fresh explicit request wins over the current selection", () => {
    const result = resolveNextActive({
      candidates,
      currentActive: "abstract",
      requestedActive: "2025",
      authoredActive: undefined,
    });
    expect(result).toEqual({
      active: "2025",
      previous: "abstract",
      changed: true,
    });
  });

  it("a request for a disabled tab is not honored - falls back to the current selection instead", () => {
    const result = resolveNextActive({
      candidates,
      currentActive: "abstract",
      requestedActive: "2024",
      authoredActive: undefined,
    });
    expect(result.active).toBe("abstract");
    expect(result.changed).toBe(false);
  });

  it("a request for a nonexistent tab id is not honored - falls back to the current selection", () => {
    const result = resolveNextActive({
      candidates,
      currentActive: "abstract",
      requestedActive: "does-not-exist",
      authoredActive: undefined,
    });
    expect(result.active).toBe("abstract");
  });

  it("children-changed re-resolution: keeps the current selection when it is still valid and enabled, even though a different authored active value exists", () => {
    const result = resolveNextActive({
      candidates,
      currentActive: "2025",
      requestedActive: undefined,
      authoredActive: "abstract",
    });
    expect(result.active).toBe("2025");
    expect(result.changed).toBe(false);
  });

  it("children-changed re-resolution: the current tab was removed/disabled - falls back to authored active", () => {
    const result = resolveNextActive({
      candidates,
      currentActive: "removed-tab",
      requestedActive: undefined,
      authoredActive: "2025",
    });
    expect(result.active).toBe("2025");
    expect(result.changed).toBe(true);
    expect(result.previous).toBe("removed-tab");
  });

  it("no-op selection of the already-active tab reports changed: false", () => {
    const result = resolveNextActive({
      candidates,
      currentActive: "abstract",
      requestedActive: "abstract",
      authoredActive: undefined,
    });
    expect(result.changed).toBe(false);
    expect(result.active).toBe("abstract");
  });

  it("all tabs disabled - resolves to undefined (fail open to the stacked fallback is Tabs.tsx's own concern)", () => {
    const allDisabled = [
      { id: "a", disabled: true },
      { id: "b", disabled: true },
    ];
    const result = resolveNextActive({
      candidates: allDisabled,
      currentActive: undefined,
      requestedActive: undefined,
      authoredActive: undefined,
    });
    expect(result.active).toBeUndefined();
  });

  it("no candidates at all - resolves to undefined", () => {
    const result = resolveNextActive({
      candidates: [],
      currentActive: undefined,
      requestedActive: undefined,
      authoredActive: undefined,
    });
    expect(result.active).toBeUndefined();
  });
});
