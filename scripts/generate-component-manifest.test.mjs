import { describe, expect, it } from "vitest";
import {
  contractToManifestEntry,
  KNOWN_COERCION_KINDS,
} from "./generate-component-manifest.mjs";

/** A minimal synthetic contract - enough shape to exercise
 * contractToManifestEntry() without spinning up Vite/importing the real
 * TypeScript contracts (that's covered end-to-end by actually running
 * the generator - see its own header comment - and by
 * componentContract.test.ts, which is what guards the real contracts'
 * own structural validity). */
/**
 * @param {Record<string, unknown>} [overrides]
 * @returns {import("./generate-component-manifest.mjs").Contract}
 */
function makeContract(overrides = {}) {
  return /** @type {import("./generate-component-manifest.mjs").Contract} */ ({
    name: "widget",
    tag: "met-widget",
    aliases: ["wiki-widget"],
    dokuwiki: { content: "leaf", paragraph: "block" },
    props: {
      src: {
        attribute: "src",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "image-url",
        description: "test",
      },
      internal: {
        attribute: false,
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description: "browser-property-only, no HTML attribute",
      },
    },
    ...overrides,
  });
}

describe("contractToManifestEntry", () => {
  it("carries tag/aliases through unchanged", () => {
    const entry = contractToManifestEntry(makeContract());
    expect(entry.tag).toBe("met-widget");
    expect(entry.aliases).toEqual(["wiki-widget"]);
  });

  it("defaults aliases to an empty array when the contract has none", () => {
    const entry = contractToManifestEntry(makeContract({ aliases: undefined }));
    expect(entry.aliases).toEqual([]);
  });

  it("maps authoring.content/paragraph from the contract's dokuwiki block", () => {
    const entry = contractToManifestEntry(
      makeContract({ dokuwiki: { content: "components", paragraph: "block" } }),
    );
    expect(entry.authoring).toEqual({
      content: "components",
      paragraph: "block",
    });
  });

  it("includes legacyLeafWhenAttributes only when the contract declares discriminators", () => {
    const withDiscriminator = contractToManifestEntry(
      makeContract({
        dokuwiki: {
          content: "components",
          paragraph: "block",
          legacyLeafDiscriminators: ["images"],
        },
      }),
    );
    expect(withDiscriminator.authoring.legacyLeafWhenAttributes).toEqual([
      "images",
    ]);

    const without = contractToManifestEntry(makeContract());
    expect(without.authoring).not.toHaveProperty("legacyLeafWhenAttributes");
  });

  it("includes allowedChildren only when the contract declares them", () => {
    const withChildren = contractToManifestEntry(
      makeContract({
        dokuwiki: {
          content: "components",
          paragraph: "block",
          allowedChildren: ["figure"],
        },
      }),
    );
    expect(withChildren.authoring.allowedChildren).toEqual(["figure"]);

    const without = contractToManifestEntry(makeContract());
    expect(without.authoring).not.toHaveProperty("allowedChildren");
  });

  it("throws a clear error when the contract has no dokuwiki authoring metadata at all", () => {
    expect(() =>
      contractToManifestEntry(makeContract({ dokuwiki: undefined })),
    ).toThrow(/dokuwiki authoring metadata/);
  });

  it("includes attribute/kind/security for every reflected prop, keyed by its JS prop name", () => {
    const entry = contractToManifestEntry(makeContract());
    expect(entry.attributes.src).toEqual({
      attribute: "src",
      kind: "string",
      security: "image-url",
    });
  });

  it("excludes browser-property-only props (attribute: false) - PHP never sees them in wiki markup", () => {
    const entry = contractToManifestEntry(makeContract());
    expect(entry.attributes).not.toHaveProperty("internal");
  });

  it("throws on an unrecognized coercion kind rather than silently emitting bad data for PHP to trip over", () => {
    const contract = makeContract({
      props: {
        bogus: {
          attribute: "bogus",
          kind: "not-a-real-kind",
          configurableDefault: false,
          inheritable: false,
          security: "none",
          description: "test",
        },
      },
    });
    expect(() => contractToManifestEntry(contract)).toThrow(
      /unrecognized coercion kind/,
    );
  });
});

describe("KNOWN_COERCION_KINDS", () => {
  it("matches componentContract.ts's PropCoercion union exactly", () => {
    // Kept in sync by hand (see this module's own header comment on why
    // this file doesn't import contract *types*) - this test is the
    // tripwire: if componentContract.ts ever adds/removes a coercion
    // kind without updating this list, contractToManifestEntry would
    // start throwing for every real component using it, and this test
    // documents exactly what the list is expected to contain right now.
    expect([...KNOWN_COERCION_KINDS].sort()).toEqual([
      "boolean",
      "enum",
      "json",
      "number",
      "numberOrAuto",
      "string",
    ]);
  });
});
