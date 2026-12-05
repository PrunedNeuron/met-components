import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CARD_STRUCTURE_CHANGE_EVENT,
  type CardStructureChangeDetail,
} from "../../shared/cardGridEvents";
import { useCardSections } from "./useCardSections";

afterEach(() => document.body.replaceChildren());

function mountCard(innerHtml = "") {
  const host = document.createElement("met-card");
  host.innerHTML = innerHtml;
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  return { host, root };
}

const section = () => document.createElement("met-card-section");

describe("useCardSections", () => {
  it("returns only direct met-card-section children, each with a private slot name", () => {
    const { host, root } = mountCard(
      `<met-card-section id="a"></met-card-section>
       <div><met-card-section id="nested"></met-card-section></div>
       <met-card-section id="b"></met-card-section>`,
    );
    const { result } = renderHook(() => useCardSections(root));
    expect(result.current.map((s) => s.element.id)).toEqual(["a", "b"]);
    const names = result.current.map((s) => s.slotName);
    expect(new Set(names).size).toBe(2);
    for (const { element, slotName } of result.current) {
      expect(element.getAttribute("slot")).toBe(slotName);
    }
    expect(host.querySelector("#nested")?.hasAttribute("slot")).toBe(false);
  });

  it("is empty for a card with no sections, or without a shadow host", () => {
    const { root } = mountCard();
    expect(renderHook(() => useCardSections(root)).result.current).toEqual([]);
    expect(renderHook(() => useCardSections(undefined)).result.current).toEqual(
      [],
    );
  });

  it("announces structure once, then only when the section count or media changes", async () => {
    const { host, root } = mountCard(`<met-card-section></met-card-section>`);
    const seen: CardStructureChangeDetail[] = [];
    host.addEventListener(CARD_STRUCTURE_CHANGE_EVENT, (e) =>
      seen.push((e as CustomEvent<CardStructureChangeDetail>).detail),
    );
    const { result } = renderHook(() => useCardSections(root));
    expect(seen).toEqual([{ sectionCount: 1, hasMedia: false }]);

    // An unrelated attribute neither re-announces nor changes the sections.
    const before = result.current;
    act(() => host.setAttribute("title", "x"));
    await Promise.resolve();
    expect(seen).toHaveLength(1);
    expect(result.current).toBe(before);

    act(() => host.append(section()));
    await waitFor(() => expect(result.current).toHaveLength(2));
    expect(seen.at(-1)).toEqual({ sectionCount: 2, hasMedia: false });

    act(() => host.setAttribute("image", "/a.jpg"));
    await waitFor(() =>
      expect(seen.at(-1)).toEqual({ sectionCount: 2, hasMedia: true }),
    );
    expect(seen).toHaveLength(3);
  });

  it("bubbles the announcement to an ancestor grid", () => {
    const grid = document.createElement("met-card-grid");
    const host = document.createElement("met-card");
    grid.append(host);
    document.body.append(grid);
    const root = host.attachShadow({ mode: "open" });
    const onChange = vi.fn();
    grid.addEventListener(CARD_STRUCTURE_CHANGE_EVENT, onChange);
    renderHook(() => useCardSections(root));
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("returns a removed section to its authored (slotless) state", async () => {
    const { host, root } = mountCard(
      `<met-card-section id="a"></met-card-section>`,
    );
    const { result } = renderHook(() => useCardSections(root));
    const el = result.current[0]?.element as HTMLElement;
    expect(el.hasAttribute("slot")).toBe(true);
    act(() => el.remove());
    await waitFor(() => expect(result.current).toHaveLength(0));
    expect(el.hasAttribute("slot")).toBe(false);
    expect(host.children).toHaveLength(0);
  });

  it("restores every section's slot on unmount", () => {
    const { root } = mountCard(
      `<met-card-section></met-card-section><met-card-section></met-card-section>`,
    );
    const { result, unmount } = renderHook(() => useCardSections(root));
    const els = result.current.map((s) => s.element);
    expect(els.every((e) => e.hasAttribute("slot"))).toBe(true);
    unmount();
    expect(els.some((e) => e.hasAttribute("slot"))).toBe(false);
  });
});
