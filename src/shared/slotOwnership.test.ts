import { describe, expect, it } from "vitest";
import { createSlotOwnership } from "./slotOwnership";

describe("createSlotOwnership", () => {
  it("assigns a stable slot name across repeated calls for the same element", () => {
    const owner = createSlotOwnership("test-slot");
    const el = document.createElement("div");
    const first = owner.slotNameFor(el);
    const second = owner.slotNameFor(el);
    expect(first).toBe(second);
    expect(el.getAttribute("slot")).toBe(first);
  });

  it("restores an element that originally had no slot attribute to having none", () => {
    const owner = createSlotOwnership("test-slot");
    const el = document.createElement("div");
    owner.slotNameFor(el);
    owner.restoreSlot(el);
    expect(el.hasAttribute("slot")).toBe(false);
  });

  it("restores an element's original non-empty authored slot value", () => {
    const owner = createSlotOwnership("test-slot");
    const el = document.createElement("div");
    el.setAttribute("slot", "author-chosen");
    owner.slotNameFor(el);
    owner.restoreSlot(el);
    expect(el.getAttribute("slot")).toBe("author-chosen");
  });

  it("restores an element's original explicitly-empty authored slot value, distinct from no attribute at all", () => {
    const owner = createSlotOwnership("test-slot");
    const el = document.createElement("div");
    el.setAttribute("slot", "");
    owner.slotNameFor(el);
    owner.restoreSlot(el);
    expect(el.hasAttribute("slot")).toBe(true);
    expect(el.getAttribute("slot")).toBe("");
  });

  it("restoreAll restores every currently-owned element", () => {
    const owner = createSlotOwnership("test-slot");
    const a = document.createElement("div");
    const b = document.createElement("div");
    b.setAttribute("slot", "original-b");
    owner.slotNameFor(a);
    owner.slotNameFor(b);
    owner.restoreAll();
    expect(a.hasAttribute("slot")).toBe(false);
    expect(b.getAttribute("slot")).toBe("original-b");
  });

  it("two independent owners never generate the same slot name, even with an identical namePrefix", () => {
    const ownerA = createSlotOwnership("same-prefix");
    const ownerB = createSlotOwnership("same-prefix");
    const elA1 = document.createElement("div");
    const elA2 = document.createElement("div");
    const elB1 = document.createElement("div");
    const elB2 = document.createElement("div");

    const namesA = [ownerA.slotNameFor(elA1), ownerA.slotNameFor(elA2)];
    const namesB = [ownerB.slotNameFor(elB1), ownerB.slotNameFor(elB2)];

    const allNames = [...namesA, ...namesB];
    expect(new Set(allNames).size).toBe(allNames.length);
  });

  it("a third owner created later still never collides with two earlier same-prefix owners", () => {
    const ownerA = createSlotOwnership("shared");
    const ownerB = createSlotOwnership("shared");
    const ownerC = createSlotOwnership("shared");
    const elA = document.createElement("div");
    const elB = document.createElement("div");
    const elC = document.createElement("div");

    const names = [
      ownerA.slotNameFor(elA),
      ownerB.slotNameFor(elB),
      ownerC.slotNameFor(elC),
    ];
    expect(new Set(names).size).toBe(3);
  });
});
