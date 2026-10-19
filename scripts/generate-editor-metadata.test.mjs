import { describe, expect, it } from "vitest";
import {
  browserContracts,
  contractToCemDeclaration,
  contractToCemModule,
  contractToVscodeCustomDataTags,
  eventToCemEvent,
  propDefaultString,
  propTypeString,
} from "./generate-editor-metadata.mjs";

/** A minimal synthetic contract - see generate-component-manifest.test.mjs's identical rationale for why this doesn't spin up Vite/import the real contracts. */
/**
 * @param {Record<string, unknown>} [overrides]
 * @returns {import("./generate-editor-metadata.mjs").Contract}
 */
function makeContract(overrides = {}) {
  return /** @type {import("./generate-editor-metadata.mjs").Contract} */ ({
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
        description: "Image URL.",
      },
      variant: {
        attribute: "variant",
        kind: "enum",
        values: ["outline", "card"],
        default: "outline",
        configurableDefault: true,
        inheritable: true,
        security: "none",
        description: "Visual chrome preset.",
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
    events: [{ name: "met-widget-open", description: "Fires on open." }],
    slots: [{ name: "", description: "Default slot." }],
    cssParts: [{ name: "media", description: "The media wrapper." }],
    cssProperties: [
      {
        name: "--met-widget-accent",
        description: "Accent color.",
        default: "#2f6feb",
      },
    ],
    ...overrides,
  });
}

describe("propTypeString", () => {
  it("builds a quoted union for an enum prop", () => {
    expect(
      propTypeString({ kind: "enum", values: ["left", "center", "right"] }),
    ).toBe('"left" | "center" | "right"');
  });

  it("maps every other kind to its obvious TS counterpart", () => {
    expect(propTypeString({ kind: "boolean" })).toBe("boolean");
    expect(propTypeString({ kind: "number" })).toBe("number");
    expect(propTypeString({ kind: "string" })).toBe("string");
    expect(propTypeString({ kind: "json" })).toBe("unknown");
  });
});

describe("propDefaultString", () => {
  it("returns undefined when the contract entry has no default", () => {
    expect(propDefaultString({})).toBeUndefined();
  });

  it("formats a literal default as its JSON-encoded form", () => {
    expect(propDefaultString({ default: "left" })).toBe('"left"');
    expect(propDefaultString({ default: 4 })).toBe("4");
    expect(propDefaultString({ default: false })).toBe("false");
  });
});

describe("contractToCemDeclaration", () => {
  it("names the declaration in PascalCase from the contract's own name", () => {
    const decl = contractToCemDeclaration(makeContract());
    expect(decl.name).toBe("Widget");
    expect(decl.tagName).toBe("met-widget");
    expect(decl.customElement).toBe(true);
  });

  it("includes every prop as a member, keyed by its JS prop name", () => {
    const decl = contractToCemDeclaration(makeContract());
    const names = decl.members.map((m) => m.name);
    expect(names).toEqual(["src", "variant", "internal"]);
  });

  it("excludes browser-property-only props (attribute: false) from attributes but not members", () => {
    const decl = contractToCemDeclaration(makeContract());
    expect(decl.attributes.map((a) => a.name)).not.toContain("internal");
    expect(decl.members.map((m) => m.name)).toContain("internal");
  });

  it("includes the default value string only for props that have one", () => {
    const decl = contractToCemDeclaration(makeContract());
    const variantAttr = decl.attributes.find((a) => a.name === "variant");
    expect(variantAttr?.default).toBe('"outline"');
    const srcAttr = decl.attributes.find((a) => a.name === "src");
    expect(srcAttr).not.toHaveProperty("default");
  });

  it("maps events/slots/cssParts/cssProperties through when present", () => {
    const decl = contractToCemDeclaration(makeContract());
    expect(decl.events).toEqual([
      {
        name: "met-widget-open",
        description: "Fires on open.",
        type: { text: "CustomEvent" },
      },
    ]);
    expect(decl.slots).toEqual([{ name: "", description: "Default slot." }]);
    expect(decl.cssParts).toEqual([
      { name: "media", description: "The media wrapper." },
    ]);
    expect(decl.cssProperties).toEqual([
      {
        name: "--met-widget-accent",
        description: "Accent color.",
        default: "#2f6feb",
      },
    ]);
  });

  it("eventToCemEvent embeds an object-shape detail into the type text", () => {
    expect(
      eventToCemEvent({
        name: "met-widget-navigate",
        description: "Fires on navigation.",
        detail: "{ index: number }",
      }),
    ).toEqual({
      name: "met-widget-navigate",
      description: "Fires on navigation.",
      type: { text: "CustomEvent<{ index: number }>" },
    });
  });

  it("eventToCemEvent embeds a bare type-name detail into the type text too", () => {
    expect(
      eventToCemEvent({
        name: "met-widget-state-change",
        description: "Fires on state change.",
        detail: "WidgetDescriptor",
      }),
    ).toEqual({
      name: "met-widget-state-change",
      description: "Fires on state change.",
      type: { text: "CustomEvent<WidgetDescriptor>" },
    });
  });

  it("eventToCemEvent falls back to a bare CustomEvent when detail isn't a type-shaped string", () => {
    expect(
      eventToCemEvent({
        name: "met-widget-thing",
        description: "Fires on thing.",
        detail: "see docs for the full shape",
      }),
    ).toEqual({
      name: "met-widget-thing",
      description: "Fires on thing.",
      type: { text: "CustomEvent" },
    });
  });

  it("eventToCemEvent folds cancelable into the description - CEM v1.0.0 has no dedicated field for it", () => {
    expect(
      eventToCemEvent({
        name: "met-widget-request-open",
        description: "Fires before opening.",
        detail: "{}",
        cancelable: true,
      }),
    ).toEqual({
      name: "met-widget-request-open",
      description:
        "Fires before opening. Cancelable via event.preventDefault().",
      type: { text: "CustomEvent<{}>" },
    });
  });

  it("eventToCemEvent leaves a non-cancelable event's description untouched", () => {
    expect(
      eventToCemEvent({
        name: "met-widget-open",
        description: "Fires on open.",
      }).description,
    ).toBe("Fires on open.");
  });

  it("omits events/slots/cssParts/cssProperties entirely when the contract declares none", () => {
    const decl = contractToCemDeclaration(
      makeContract({
        events: undefined,
        slots: undefined,
        cssParts: undefined,
        cssProperties: undefined,
      }),
    );
    expect(decl).not.toHaveProperty("events");
    expect(decl).not.toHaveProperty("slots");
    expect(decl).not.toHaveProperty("cssParts");
    expect(decl).not.toHaveProperty("cssProperties");
  });
});

describe("contractToCemModule", () => {
  it("produces one custom-element-definition export per tag (canonical + every alias), sharing one declaration", () => {
    const mod = contractToCemModule(makeContract());
    expect(mod.declarations).toHaveLength(1);
    expect(mod.exports.map((e) => e.name)).toEqual([
      "met-widget",
      "wiki-widget",
    ]);
    for (const exp of mod.exports) {
      expect(exp.declaration.name).toBe(mod.declarations[0].name);
      expect(exp.declaration.module).toBe(mod.path);
    }
  });

  it("produces just the canonical tag's export when the contract has no aliases", () => {
    const mod = contractToCemModule(makeContract({ aliases: undefined }));
    expect(mod.exports.map((e) => e.name)).toEqual(["met-widget"]);
  });
});

describe("contractToVscodeCustomDataTags", () => {
  it("produces one tag entry per registered name (canonical + every alias)", () => {
    const tags = contractToVscodeCustomDataTags(makeContract());
    expect(tags.map((t) => t.name)).toEqual(["met-widget", "wiki-widget"]);
  });

  it("gives every tag entry the identical attribute set", () => {
    const [canonical, alias] = contractToVscodeCustomDataTags(makeContract());
    expect(canonical.attributes).toEqual(alias.attributes);
  });

  it("includes enum values as attribute value suggestions", () => {
    const [tag] = contractToVscodeCustomDataTags(makeContract());
    const variantAttr = tag.attributes.find((a) => a.name === "variant");
    expect(variantAttr?.values).toEqual([
      { name: "outline" },
      { name: "card" },
    ]);
  });

  it("excludes browser-property-only props from attributes", () => {
    const [tag] = contractToVscodeCustomDataTags(makeContract());
    expect(tag.attributes.map((a) => a.name)).not.toContain("internal");
  });

  describe("browserContracts", () => {
    it("drops authoring-only parts (dokuwiki.partOf) but keeps real custom elements", () => {
      const table = makeContract({ name: "table", tag: "met-table" });
      const row = makeContract({
        name: "table-row",
        tag: "met-table-row",
        dokuwiki: {
          content: "components",
          paragraph: "block",
          partOf: "table",
        },
      });
      expect(browserContracts([table, row]).map((c) => c.name)).toEqual([
        "table",
      ]);
    });
  });
});
