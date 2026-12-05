import { describe, expect, it } from "vitest";
import {
  directCards,
  directSections,
  hasOwnMedia,
  isCardElement,
  isCardGridElement,
  isCardSectionElement,
  ownerGrid,
} from "./cardStructure";

const html = (markup: string): HTMLElement => {
  const root = document.createElement("div");
  root.innerHTML = markup;
  return root;
};

describe("cardStructure", () => {
  it("recognises the three family tags (case-insensitively) and nothing else", () => {
    const root = html(
      "<met-card-grid><met-card><met-card-section></met-card-section></met-card></met-card-grid><div></div>",
    );
    expect(
      isCardGridElement(root.querySelector("met-card-grid") as Element),
    ).toBe(true);
    expect(isCardElement(root.querySelector("met-card") as Element)).toBe(true);
    expect(
      isCardSectionElement(root.querySelector("met-card-section") as Element),
    ).toBe(true);
    const div = root.querySelector("div") as Element;
    expect(
      isCardGridElement(div) || isCardElement(div) || isCardSectionElement(div),
    ).toBe(false);
  });

  it("counts only DIRECT children, ignoring nested lookalikes", () => {
    const root = html(
      `<met-card-grid>
        <met-card>
          <met-card-section></met-card-section>
          <met-card-section><met-card-section></met-card-section></met-card-section>
        </met-card>
        <div><met-card></met-card></div>
        <met-card></met-card>
      </met-card-grid>`,
    );
    const grid = root.querySelector("met-card-grid") as Element;
    const [first] = directCards(grid);
    expect(directCards(grid)).toHaveLength(2);
    expect(directSections(first as Element)).toHaveLength(2);
  });

  it("ownerGrid only resolves a direct parent grid", () => {
    const root = html(
      `<met-card-grid><met-card id="direct"></met-card><div><met-card id="nested"></met-card></div></met-card-grid><met-card id="alone"></met-card>`,
    );
    const grid = root.querySelector("met-card-grid");
    expect(ownerGrid(root.querySelector("#direct") as Element)).toBe(grid);
    expect(ownerGrid(root.querySelector("#nested") as Element)).toBeNull();
    expect(ownerGrid(root.querySelector("#alone") as Element)).toBeNull();
  });

  it("hasOwnMedia reads the image attribute or a non-empty image property", () => {
    const card = document.createElement("met-card");
    expect(hasOwnMedia(card)).toBe(false);
    (card as unknown as { image: string }).image = "";
    expect(hasOwnMedia(card)).toBe(false);
    (card as unknown as { image: string }).image = "/a.jpg";
    expect(hasOwnMedia(card)).toBe(true);
    const attributed = document.createElement("met-card");
    attributed.setAttribute("image", "/b.jpg");
    expect(hasOwnMedia(attributed)).toBe(true);
  });
});
