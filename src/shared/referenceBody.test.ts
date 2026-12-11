import { describe, expect, it } from "vitest";
import fixtures from "../../tests/fixtures/bibliography/body.json";
import { buildBodyModel, domBodyPieces } from "./referenceBody";

describe("body model of authored markup (shared with component.php bodyPiecesFromCalls())", () => {
  for (const fixture of fixtures.cases) {
    it(fixture.name, () => {
      const host = document.createElement("div");
      host.innerHTML = fixture.html;
      expect(buildBodyModel(domBodyPieces(host.childNodes))).toEqual(
        fixture.expected,
      );
    });
  }

  it("reads the legacy single-kind piece as one span", () => {
    expect(buildBodyModel([{ text: "Journal", kind: "i" }]).spans).toEqual([
      { start: 0, end: 7, kind: "i" },
    ]);
  });
});
