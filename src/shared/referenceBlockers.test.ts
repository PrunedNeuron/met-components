import { describe, expect, it } from "vitest";
import parity from "../../tests/fixtures/bibliography/corpus.parity.json";
import fixtures from "../../tests/fixtures/bibliography/pipeline.json";
import { BLOCKER_DOCS, blockerDoc, blockerFamily } from "./referenceBlockers";
import type { BodyPiece } from "./referenceBody";
import { canonicalPipeline } from "./referencePipeline.fixture";

/** Every blocker family the pipeline emits over the shared fixtures and the corpus. */
function emittedFamilies(): Set<string> {
  const families = new Set<string>();
  const add = (blockers: readonly string[]) => {
    for (const b of blockers) families.add(blockerFamily(b));
  };
  for (const fixture of fixtures.cases)
    add(
      canonicalPipeline(
        fixture.attrs as unknown as Record<string, string>,
        fixture.pieces as BodyPiece[],
        fixture.presentation as Record<string, string>,
      ).blockers,
    );
  for (const record of parity.records) {
    const pieces = record.pieces as BodyPiece[];
    for (const presentation of [
      { extract: "auto" },
      { contentSource: "auto" },
    ] as Record<string, string>[])
      add(canonicalPipeline({ id: "r" }, pieces, presentation).blockers);
  }
  return families;
}

describe("BLOCKER_DOCS (the documented reasons a body is kept)", () => {
  it("documents every blocker the pipeline emits", () => {
    const undocumented = [...emittedFamilies()].filter((f) => !BLOCKER_DOCS[f]);
    expect(undocumented).toEqual([]);
  });

  it("documents every issue code the extractor can raise", () => {
    // Issue codes become blockers; they are literals in the extractor.
    const source = import.meta.glob("./referenceExtract.ts", {
      query: "?raw",
      import: "default",
      eager: true,
    });
    const text = Object.values(source)[0] as string;
    const codes = new Set(
      [
        ...text.matchAll(
          /issues(?:\.push\(|: \[(?:\.\.\.issues, )?)"([a-z-]+)(?::|")/gu,
        ),
      ].map((m) => m[1] as string),
    );
    codes.delete("authors-incomplete"); // reported, never a blocker
    expect(codes.size).toBeGreaterThan(5);
    expect([...codes].filter((c) => !BLOCKER_DOCS[c])).toEqual([]);
  });

  it("resolves a detailed blocker to its family", () => {
    expect(blockerFamily("unshown:pmid")).toBe("unshown");
    expect(blockerDoc("residual:Berlin")?.label).toBe("residual:<text>");
    expect(blockerDoc("nonsense")).toBeUndefined();
  });
});
