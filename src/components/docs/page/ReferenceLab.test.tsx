import { describe, expect, it } from "vitest";
import {
  analyseLab,
  LAB_PRESETS,
  labMarkup,
  parseAttributes,
} from "./ReferenceLab";

/** Every setting left to inherit: the site defaults. */
const SETTINGS = {} as const;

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
    // Only a setting the author gives is written.
    expect(labMarkup("Text.", {}, { ...SETTINGS, extract: "off" })).toContain(
      '<met bibliography extract="off">',
    );
    expect(parseAttributes('year="2020" Volume = "34"')).toEqual({
      year: "2020",
      volume: "34",
    });
  });

  it("applies a profile, and an explicit setting over it", () => {
    const text =
      "Chen, J.-Y., and S. Trömel, 2020: Radar networks. J. Hydrometeor., 21, 1-10.";
    const entry = (attrs: Record<string, string>, settings = {}) =>
      analyseLab(text, attrs, settings)
        .result.segments.map((s) => s.value)
        .join("");
    expect(entry({})).toContain("Chen, J.-Y. and S. Trömel, 2020");
    expect(entry({}, { profile: "surname-ampersand" })).toContain(
      "Chen, J.-Y. & Trömel, S., 2020",
    );
    // The reference's own profile beats its bibliography's.
    expect(
      entry({ profile: "surname-ampersand" }, { profile: "meteo" }),
    ).toContain("Chen, J.-Y. & Trömel, S., 2020");
    // An explicit setting beats the profile.
    expect(
      entry({ profile: "surname-ampersand", "author-conjunction": "and" }, {}),
    ).toContain("Chen, J.-Y. and Trömel, S., 2020");
    expect(labMarkup("Text.", {}, { profile: "apa" })).toContain(
      '<met bibliography profile="apa">',
    );
  });

  it("reads a type hint when the text does not settle the type", () => {
    const text = "Doe, J., 2020: Cloud mask product. Zenodo.";
    const typed = analyseLab(text, {}, { "type-hint": "dataset" });
    expect(typed.fields.find((f) => f.field === "type")?.value).toBe("dataset");
  });

  it("exports the new metadata kinds", () => {
    const find = (prefix: string) => {
      const preset = LAB_PRESETS.find((p) => p.label.startsWith(prefix));
      if (!preset) throw new Error(prefix);
      return analyseLab(preset.text, parseAttributes(preset.attrs ?? ""), {});
    };
    const bib = (a: ReturnType<typeof analyseLab>) =>
      a.exports.find((e) => e.format === "bibtex")?.text ?? "";
    expect(bib(find("Conference"))).toContain(
      "eventdate = {2026-08-24/2026-08-28}",
    );
    expect(bib(find("Dissertation"))).toContain(
      "school = {Ludwig-Maximilians-University of Munich}",
    );
    expect(bib(find("Dissertation"))).not.toContain("publisher");
    const dataset = find("Dataset");
    expect(bib(dataset)).toContain("note = {Processing level: L1}");
    expect(dataset.exports.find((e) => e.format === "ris")?.text).toMatch(
      /^UR {2}- https:\/\/github\.com\/maahn\/VISSS$/mu,
    );
  });
});
