import { describe, expect, it } from "vitest";
import { defineComponentContract } from "../contracts/componentContract";
import { defineMetLightElement } from "./defineMetLightElement";

// A minimal test contract exercising defineMetLightElement's own
// guarantees in isolation - independent of the real `<met-tab>` contract,
// so these tests fail only for a genuine helper regression.
type TestProps = {
  id: string;
  label?: string;
  active?: boolean;
};

let testTagCounter = 0;
function freshTestContract(aliasSuffix = "") {
  testTagCounter += 1;
  const tag = `met-light-test-${testTagCounter}` as const;
  return defineComponentContract<TestProps>()({
    name: `light-test-${testTagCounter}`,
    tag,
    aliases: aliasSuffix ? [`wiki-light-test-${testTagCounter}`] : undefined,
    props: {
      id: {
        attribute: "id",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description: "test",
      },
      label: {
        attribute: "label",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description: "test",
      },
      active: {
        attribute: "active",
        kind: "boolean",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description: "test",
      },
    },
  });
}

describe("defineMetLightElement", () => {
  it("registers the canonical tag and every alias as distinct constructors", () => {
    const contract = freshTestContract("alias");
    defineMetLightElement(contract);

    const canonical = customElements.get(contract.tag);
    const alias = customElements.get(contract.aliases?.[0] as string);
    expect(canonical).toBeDefined();
    expect(alias).toBeDefined();
    expect(alias).not.toBe(canonical);
  });

  it("attaches no shadow root at all", () => {
    const contract = freshTestContract();
    defineMetLightElement(contract);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    expect(el.shadowRoot).toBeNull();

    document.body.removeChild(el);
  });

  it("light-DOM children are present and untouched by registration", () => {
    const contract = freshTestContract();
    defineMetLightElement(contract);
    const el = document.createElement(contract.tag);
    el.innerHTML = "<p>real authored content</p>";
    document.body.appendChild(el);

    expect(el.querySelector("p")?.textContent).toBe("real authored content");
    expect(el.children).toHaveLength(1);

    document.body.removeChild(el);
  });

  it("reads an already-present attribute into the property on construction", () => {
    const contract = freshTestContract();
    defineMetLightElement(contract);
    const el = document.createElement(contract.tag);
    el.setAttribute("label", "Abstract");
    document.body.appendChild(el);

    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    expect((el as any).label).toBe("Abstract");

    document.body.removeChild(el);
  });

  it("a later attribute change updates the property (attributeChangedCallback)", () => {
    const contract = freshTestContract();
    defineMetLightElement(contract);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    el.setAttribute("label", "2025");

    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    expect((el as any).label).toBe("2025");

    document.body.removeChild(el);
  });

  it("a JS property assignment reflects to the attribute", () => {
    const contract = freshTestContract();
    defineMetLightElement(contract);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    (el as any).label = "Final Report 2026";
    expect(el.getAttribute("label")).toBe("Final Report 2026");

    document.body.removeChild(el);
  });

  describe("native boolean-attribute semantics", () => {
    it("a bare attribute (<met-x active>) parses to true", () => {
      const contract = freshTestContract();
      defineMetLightElement(contract);
      const el = document.createElement(contract.tag);
      el.setAttribute("active", "");
      document.body.appendChild(el);

      // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
      expect((el as any).active).toBe(true);

      document.body.removeChild(el);
    });

    it('an explicit "false" value parses to real false, never absent', () => {
      const contract = freshTestContract();
      defineMetLightElement(contract);
      const el = document.createElement(contract.tag);
      el.setAttribute("active", "false");
      document.body.appendChild(el);

      // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
      expect((el as any).active).toBe(false);

      document.body.removeChild(el);
    });

    it('el.active = false reflects as the literal "false" attribute, not removal', () => {
      const contract = freshTestContract();
      defineMetLightElement(contract);
      const el = document.createElement(contract.tag);
      document.body.appendChild(el);

      // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
      (el as any).active = false;
      expect(el.getAttribute("active")).toBe("false");

      document.body.removeChild(el);
    });
  });

  it("pre-upgrade property assignment is replayed once the element is defined", () => {
    testTagCounter += 1;
    const tag = `met-light-preupgrade-${testTagCounter}`;
    const contract = defineComponentContract<TestProps>()({
      name: `light-preupgrade-${testTagCounter}`,
      tag: tag as `met-${string}`,
      props: {
        id: {
          attribute: "id",
          kind: "string",
          configurableDefault: false,
          inheritable: false,
          security: "plain-text",
          description: "test",
        },
        label: {
          attribute: "label",
          kind: "string",
          configurableDefault: false,
          inheritable: false,
          security: "plain-text",
          description: "test",
        },
        active: {
          attribute: "active",
          kind: "boolean",
          configurableDefault: false,
          inheritable: false,
          security: "none",
          description: "test",
        },
      },
    });

    const el = document.createElement(tag);
    // biome-ignore lint/suspicious/noExplicitAny: pre-upgrade plain own property
    (el as any).label = "pre-upgrade";
    document.body.appendChild(el);

    defineMetLightElement(contract);

    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    expect((el as any).label).toBe("pre-upgrade");
    expect(el.getAttribute("label")).toBe("pre-upgrade");

    document.body.removeChild(el);
  });

  it("never creates a custom accessor for the native `id` attribute - Element.id keeps working exactly as normal", () => {
    const contract = freshTestContract();
    defineMetLightElement(contract);
    const el = document.createElement(contract.tag);
    el.id = "abstract";
    document.body.appendChild(el);

    expect(el.id).toBe("abstract");
    expect(document.getElementById("abstract")).toBe(el);
    expect(el.getAttribute("id")).toBe("abstract");

    document.body.removeChild(el);
  });

  it("a string assigned to a boolean property means what the same attribute value means", () => {
    const contract = freshTestContract();
    defineMetLightElement(contract);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    (el as any).active = "false";
    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    expect((el as any).active).toBe(false);
    expect(el.getAttribute("active")).toBe("false");
    document.body.removeChild(el);
  });
});
