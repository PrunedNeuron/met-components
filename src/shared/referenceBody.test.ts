import { describe, expect, it } from "vitest";
import fixtures from "../../tests/fixtures/bibliography/body.json";
import {
  bodyFingerprint,
  buildBodyModel,
  domBodyPieces,
} from "./referenceBody";

describe("body model of authored markup (shared with component.php bodyPiecesFromCalls())", () => {
  it("preserves TeX comment boundaries and code-point offsets", () => {
    const body = buildBodyModel(
      fixtures.math.pieces as Parameters<typeof buildBodyModel>[0],
    );
    expect(body).toEqual(fixtures.math.expected);
    expect(bodyFingerprint(body, 1)).not.toBe(
      bodyFingerprint({ ...body, text: body.text.replaceAll("\n", " ") }, 1),
    );
  });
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

describe("domBodyPieces and <wbr>", () => {
  it("reads a link split by <wbr> break opportunities as one link", () => {
    const p = document.createElement("p");
    p.innerHTML =
      'See <a href="https://doi.org/10.1/x">https://<wbr>doi<wbr>.org<wbr>/10.1<wbr>/x</a>.';
    const plain = document.createElement("p");
    plain.innerHTML =
      'See <a href="https://doi.org/10.1/x">https://doi.org/10.1/x</a>.';
    expect(domBodyPieces([p])).toEqual(domBodyPieces([plain]));
    expect(bodyFingerprint(buildBodyModel(domBodyPieces([p])), 1)).toBe(
      bodyFingerprint(buildBodyModel(domBodyPieces([plain])), 1),
    );
  });
});
