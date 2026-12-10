import { describe, expect, it } from "vitest";
import fixtures from "../../tests/fixtures/bibliography/doi.json";
import { displayUrl, doiDisplayUrl, doiUrl, normalizeDoi } from "./doi";

describe("DOI helpers (shared fixtures, mirrored by inc/doi.php)", () => {
  it.each(fixtures.dois)("$input", (row) => {
    const doi = normalizeDoi(row.input) ?? "";
    expect(doi).toBe(row.normalize);
    if (!doi) return;
    expect(doiUrl(doi)).toBe(row.url);
    expect(doiDisplayUrl(doi)).toBe(row.display);
    // Stored DOIs are stable: normalizing again changes nothing.
    expect(normalizeDoi(doi)).toBe(doi);
  });

  it.each(fixtures.links)("link text $input", (row) => {
    expect(displayUrl(row.input)).toBe(row.display);
  });
});
