import { describe, expect, it } from "vitest";
import {
  analyseLab,
  LAB_PRESETS,
  labMarkup,
  parseAttributes,
} from "./ReferenceLab";

const SETTINGS = {
  extract: "auto",
  "content-source": "generated",
  "author-style": "meteo",
  "author-conjunction": "and",
  "container-style": "italic",
  "title-style": "plain",
  "doi-style": "url",
} as const;

describe("Reference lab", () => {
  it.each(LAB_PRESETS.map((p) => [p.label, p] as const))("%s", (_, preset) => {
    const { result, fields } = analyseLab(
      preset.text,
      parseAttributes(preset.attrs ?? ""),
      { ...SETTINGS },
    );
    expect(fields.length).toBeGreaterThan(3);
    const families = result.decision.blockers.map((b) => b.split(":")[0]);
    const family = /\(([\w-]+)\)$/u.exec(preset.label)?.[1];
    if (preset.label.startsWith("Kept: ")) {
      // An entry from the fields would misstate the text: kept as written.
      expect(["manual", "enhanced"]).toContain(result.decision.content);
      expect(families).toContain(family);
    } else {
      // Constructed from the fields, with the props applied; text no
      // field holds is a note, never a blocker.
      expect(result.decision.content).toBe("generated");
      expect(result.decision.blockers).toEqual([]);
      if (family === "residual")
        expect(
          (result.decision.notes ?? []).map((n) => n.split(":")[0]),
        ).toContain(family);
    }
    if (preset.label === "Carried over: a subscript")
      expect(result.segments).toContainEqual(
        expect.objectContaining({ kind: "emphasis", tag: "sub", value: "2" }),
      );
    if (preset.label === "Printed: a PMID beside a DOI")
      expect(result.segments).toContainEqual(
        expect.objectContaining({ kind: "link", value: "PMID: 19000000" }),
      );
  });

  it("lets an attribute win over the text", () => {
    const preset = LAB_PRESETS.find((p) => p.label.startsWith("Explicit year"));
    const { fields } = analyseLab(
      preset?.text ?? "",
      { year: "2020" },
      { ...SETTINGS },
    );
    expect(fields.find((f) => f.field === "year")).toMatchObject({
      value: "2020",
      source: "attribute",
    });
  });

  it("reads a bare URL as DokuWiki links it, and keeps bracketed links", () => {
    const bare = analyseLab(
      "Doe, J., 2020: Title. J. Res., 1, 1-2, https://doi.org/10.1175/abc-1.",
      {},
      { ...SETTINGS },
    );
    expect(bare.fields.find((f) => f.field === "doi")?.value).toBe(
      "10.1175/abc-1",
    );
    const bracketed = analyseLab(
      "Doe, J., 2020: Title. J. Res., 1, 1-2, [[https://doi.org/10.1175/abc-2|doi]].",
      {},
      { ...SETTINGS },
    );
    expect(bracketed.fields.find((f) => f.field === "doi")?.value).toBe(
      "10.1175/abc-2",
    );
  });

  it("writes the markup an author would type", () => {
    expect(
      labMarkup("Text.", { volume: "3" }, { ...SETTINGS, "doi-style": "doi" }),
    ).toBe(
      '<met bibliography doi-style="doi">\n<met reference id="lab" volume="3">\nText.\n</met>\n</met>',
    );
    // extract="auto" is the default, so only a non-default mode is written.
    expect(labMarkup("Text.", {}, { ...SETTINGS, extract: "off" })).toContain(
      '<met bibliography extract="off">',
    );
    expect(parseAttributes('year="2020" Volume = "34"')).toEqual({
      year: "2020",
      volume: "34",
    });
  });
});
