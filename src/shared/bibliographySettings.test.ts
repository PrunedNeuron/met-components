import { describe, expect, it } from "vitest";
import {
  BIBLIOGRAPHY_DATASET_ATTRIBUTES,
  profileSetting,
  readReferenceSettings,
  resolveActions,
  resolveDividers,
  resolveFormatProfile,
  resolveMarker,
  resolveReferencePresentation,
  STANDALONE_REFERENCE_SETTINGS,
} from "./bibliographySettings";

describe("bibliography settings", () => {
  it("auto markers reproduce the pre-existing looks", () => {
    const base = { numbered: true, citationStyle: "author-year" as const };
    expect(resolveMarker({ ...base, variant: "legacy" })).toBe("disc");
    expect(resolveMarker({ ...base, variant: "plain" })).toBe("number");
    expect(resolveMarker({ ...base, variant: "plain", numbered: false })).toBe(
      "none",
    );
    expect(resolveMarker({ ...base, variant: "cards" })).toBe("number");
  });

  it("numeric citation styles number their entries accordingly", () => {
    expect(
      resolveMarker({
        variant: "legacy",
        numbered: false,
        citationStyle: "numeric",
      }),
    ).toBe("bracket");
    expect(
      resolveMarker({
        variant: "plain",
        numbered: true,
        citationStyle: "superscript",
      }),
    ).toBe("number");
  });

  it("an explicit marker always wins", () => {
    expect(
      resolveMarker({
        marker: "square",
        variant: "plain",
        numbered: true,
        citationStyle: "numeric",
      }),
    ).toBe("square");
  });

  it("actions and dividers resolve per variant", () => {
    expect(resolveActions("auto", "legacy")).toBe("none");
    expect(resolveActions("auto", "plain")).toBe("show");
    expect(resolveActions("always", "legacy")).toBe("show");
    expect(resolveActions("auto", "cards")).toBe("show");
    expect(resolveDividers("auto", "plain")).toBe("solid");
    expect(resolveDividers("auto", "legacy")).toBe("none");
    expect(resolveDividers("dashed", "legacy")).toBe("dashed");
  });

  it("exposes the observed attribute names", () => {
    expect(BIBLIOGRAPHY_DATASET_ATTRIBUTES).toContain(
      "data-met-bibliography-previews",
    );
    expect(BIBLIOGRAPHY_DATASET_ATTRIBUTES).toContain(
      "data-met-bibliography-citation-style",
    );
    expect(BIBLIOGRAPHY_DATASET_ATTRIBUTES).toContain(
      "data-met-bibliography-content-source",
    );
    expect(BIBLIOGRAPHY_DATASET_ATTRIBUTES).toContain(
      "data-met-bibliography-author-style",
    );
  });

  it("resolves reference presentation overrides over inherited defaults", () => {
    const settings = {
      ...STANDALONE_REFERENCE_SETTINGS,
      contentSource: "generated" as const,
      authorStyle: "initials-first" as const,
    };
    expect(resolveReferencePresentation(settings, {})).toEqual({
      contentSource: "generated",
      authorStyle: "initials-first",
      authorConjunction: "and",
      containerStyle: "italic",
      titleStyle: "plain",
      doiStyle: "url",
      linkTarget: "new-tab",
    });
    expect(
      resolveReferencePresentation(
        { ...settings, doiStyle: "label" as const },
        { doiStyle: "identifier" },
      ).doiStyle,
    ).toBe("identifier");
    expect(
      resolveReferencePresentation(settings, {
        contentSource: "manual",
        authorStyle: "full-name",
      }),
    ).toMatchObject({
      contentSource: "manual",
      authorStyle: "full-name",
      authorConjunction: "and",
    });
    expect(
      resolveReferencePresentation(
        { ...settings, authorConjunction: "none" as const },
        {},
      ).authorConjunction,
    ).toBe("none");
    expect(
      resolveReferencePresentation(
        { ...settings, authorConjunction: "none" as const },
        { authorConjunction: "ampersand" },
      ).authorConjunction,
    ).toBe("ampersand");
  });
});

describe("formatting profiles", () => {
  it("knows only its named profiles", () => {
    expect(resolveFormatProfile("surname-ampersand")).toBe("surname-ampersand");
    // The former name resolves to the profile it was renamed to.
    expect(resolveFormatProfile("apa")).toBe("surname-ampersand");
    expect(resolveFormatProfile("$aliases")).toBeUndefined();
    expect(profileSetting("surname-ampersand", "authorConjunction")).toBe(
      "ampersand",
    );
    expect(resolveFormatProfile("constructor")).toBeUndefined();
    expect(resolveFormatProfile("$comment")).toBeUndefined();
    expect(profileSetting("apa", "authorStyle")).toBe("surname-first");
    expect(profileSetting("compact", "doiStyle")).toBe("link");
    expect(profileSetting("nope", "doiStyle")).toBeUndefined();
  });

  it("puts a reference's profile under its own settings and over the bibliography's", () => {
    const settings = {
      ...STANDALONE_REFERENCE_SETTINGS,
      authorStyle: "initials-first" as const,
    };
    expect(
      resolveReferencePresentation(settings, { profile: "apa" }),
    ).toMatchObject({
      authorStyle: "surname-first",
      authorConjunction: "ampersand",
    });
    expect(
      resolveReferencePresentation(settings, {
        profile: "apa",
        authorStyle: "full-name",
      }).authorStyle,
    ).toBe("full-name");
    // An unknown profile is ignored, not an error.
    expect(
      resolveReferencePresentation(settings, { profile: "nope" }).authorStyle,
    ).toBe("initials-first");
  });
});

describe("reference density", () => {
  it("falls back per variant in a bibliography, compact standalone", () => {
    const bibliography = document.createElement("met-bibliography");
    const reference = document.createElement("met-reference");
    bibliography.append(reference);
    document.body.append(bibliography);
    try {
      // No dataset written yet, then an invalid one: compact, as unset.
      expect(readReferenceSettings(reference).density).toBe("compact");
      bibliography.dataset.metBibliographyDensity = "bogus";
      expect(readReferenceSettings(reference).density).toBe("compact");
      // legacy's unset default is comfortable.
      bibliography.dataset.metBibliographyVariant = "legacy";
      expect(readReferenceSettings(reference).density).toBe("comfortable");
      bibliography.dataset.metBibliographyDensity = "compact";
      expect(readReferenceSettings(reference).density).toBe("compact");

      const standalone = document.createElement("met-reference");
      document.body.append(standalone);
      expect(readReferenceSettings(standalone).density).toBe("compact");
      standalone.remove();
    } finally {
      bibliography.remove();
    }
  });
});
