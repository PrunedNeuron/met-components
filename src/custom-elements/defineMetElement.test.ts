import { waitFor } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { defineComponentContract } from "../contracts/componentContract";
import { defineMetElement } from "./defineMetElement";

// A minimal test contract/component exercising defineMetElement's own
// guarantees in isolation (design.md §9/§76) - independent of any real
// component's rendering logic, so these tests fail only for a genuine
// adapter regression, not an unrelated Figure/FigureGrid/Math change.
type TestProps = {
  label?: string;
  active?: boolean;
  count?: number;
  data?: { x: number };
};

let testTagCounter = 0;
function freshTestContract(aliasSuffix = "") {
  testTagCounter += 1;
  const tag = `met-adapter-test-${testTagCounter}` as const;
  return defineComponentContract<TestProps>()({
    name: `adapter-test-${testTagCounter}`,
    tag,
    aliases: aliasSuffix ? [`wiki-adapter-test-${testTagCounter}`] : undefined,
    props: {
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
      count: {
        attribute: "count",
        kind: "number",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description: "test",
      },
      data: {
        attribute: "data",
        kind: "json",
        configurableDefault: false,
        inheritable: false,
        security: "structured",
        description: "test",
      },
    },
  });
}

function TestComponent(props: TestProps & { container?: ShadowRoot }) {
  return createElement("span", {
    className: "test-output",
    "data-label": props.label ?? "(none)",
    "data-active": String(props.active),
    "data-count": String(props.count),
    "data-has-container": String(props.container instanceof ShadowRoot),
  });
}

function output(el: Element): HTMLElement | null | undefined {
  return el.shadowRoot?.querySelector<HTMLElement>(".test-output");
}

describe("defineMetElement - adapter contract guarantees", () => {
  it("registers the canonical tag and every alias as distinct constructors pointing at identical behavior", () => {
    const contract = freshTestContract("alias");
    defineMetElement(contract, TestComponent, []);

    const canonical = customElements.get(contract.tag);
    const alias = customElements.get(contract.aliases?.[0] as string);
    expect(canonical).toBeDefined();
    expect(alias).toBeDefined();
    expect(alias).not.toBe(canonical);
  });

  it("injects the ShadowRoot as `container`, unconditionally", async () => {
    const contract = freshTestContract();
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    await waitFor(() => {
      expect(output(el)).toHaveAttribute("data-has-container", "true");
    });

    document.body.removeChild(el);
  });

  describe("native boolean-attribute semantics", () => {
    it("a bare attribute (<met-x active>) parses to true", async () => {
      const contract = freshTestContract();
      defineMetElement(contract, TestComponent, []);
      const el = document.createElement(contract.tag);
      el.setAttribute("active", "");
      document.body.appendChild(el);

      await waitFor(() => {
        expect(output(el)).toHaveAttribute("data-active", "true");
      });

      document.body.removeChild(el);
    });

    it("removing the attribute afterwards resolves to false/absent", async () => {
      const contract = freshTestContract();
      defineMetElement(contract, TestComponent, []);
      const el = document.createElement(contract.tag);
      el.setAttribute("active", "");
      document.body.appendChild(el);
      await waitFor(() => {
        expect(output(el)).toHaveAttribute("data-active", "true");
      });

      el.removeAttribute("active");
      await waitFor(() => {
        expect(output(el)).toHaveAttribute("data-active", "undefined");
      });

      document.body.removeChild(el);
    });

    it('an explicit "false" value parses to real false, never absent', async () => {
      const contract = freshTestContract();
      defineMetElement(contract, TestComponent, []);
      const el = document.createElement(contract.tag);
      el.setAttribute("active", "false");
      document.body.appendChild(el);

      await waitFor(() => {
        expect(output(el)).toHaveAttribute("data-active", "false");
      });
      // biome-ignore lint/suspicious/noExplicitAny: reading a dynamically-defined property accessor
      expect((el as any).active).toBe(false);

      document.body.removeChild(el);
    });
  });

  describe("property access", () => {
    it("a JS property assignment updates React and reflects to the attribute", async () => {
      const contract = freshTestContract();
      defineMetElement(contract, TestComponent, []);
      const el = document.createElement(contract.tag);
      document.body.appendChild(el);

      // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
      (el as any).label = "hello";
      expect(el.getAttribute("label")).toBe("hello");
      await waitFor(() => {
        expect(output(el)).toHaveAttribute("data-label", "hello");
      });

      document.body.removeChild(el);
    });

    it('el.active = false reflects as the literal "false" attribute, not removal, and round-trips', async () => {
      const contract = freshTestContract();
      defineMetElement(contract, TestComponent, []);
      const el = document.createElement(contract.tag);
      document.body.appendChild(el);

      // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
      (el as any).active = false;
      expect(el.getAttribute("active")).toBe("false");
      // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
      expect((el as any).active).toBe(false);

      document.body.removeChild(el);
    });

    it("el.active = undefined removes the attribute entirely", async () => {
      const contract = freshTestContract();
      defineMetElement(contract, TestComponent, []);
      const el = document.createElement(contract.tag);
      el.setAttribute("active", "");
      document.body.appendChild(el);

      // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
      (el as any).active = undefined;
      expect(el.hasAttribute("active")).toBe(false);

      document.body.removeChild(el);
    });
  });

  it('an explicitly empty string attribute (label="") is preserved, not dropped', async () => {
    const contract = freshTestContract();
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    el.setAttribute("label", "");
    document.body.appendChild(el);

    await waitFor(() => {
      // React renders an empty data-attribute value as "" (present), not
      // dropped/"(none)" - confirming the prop really is "" not undefined.
      expect(output(el)?.getAttribute("data-label")).toBe("");
    });

    document.body.removeChild(el);
  });

  it("pre-upgrade property assignment is replayed once the element is defined", async () => {
    testTagCounter += 1;
    const tag = `met-adapter-preupgrade-${testTagCounter}`;
    const contract = defineComponentContract<TestProps>()({
      name: `preupgrade-${testTagCounter}`,
      tag: tag as `met-${string}`,
      props: {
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
        count: {
          attribute: "count",
          kind: "number",
          configurableDefault: false,
          inheritable: false,
          security: "none",
          description: "test",
        },
        data: {
          attribute: "data",
          kind: "json",
          configurableDefault: false,
          inheritable: false,
          security: "structured",
          description: "test",
        },
      },
    });

    // Undefined custom elements can still be created and have plain own
    // properties set on them before their class is ever registered - this
    // is exactly what a page's own inline script can do while this
    // project's lazy bootstrap hasn't yet fetched the matching chunk.
    const el = document.createElement(tag);
    // biome-ignore lint/suspicious/noExplicitAny: pre-upgrade plain own property
    (el as any).active = true;
    // biome-ignore lint/suspicious/noExplicitAny: pre-upgrade plain own property
    (el as any).label = "pre-upgrade";
    document.body.appendChild(el);

    defineMetElement(contract, TestComponent, []);

    await waitFor(() => {
      expect(output(el)).toHaveAttribute("data-active", "true");
      expect(output(el)).toHaveAttribute("data-label", "pre-upgrade");
    });
    // The replayed values also correctly reflected to real attributes,
    // not just the internal props store.
    expect(el.getAttribute("active")).toBe("");
    expect(el.getAttribute("label")).toBe("pre-upgrade");

    document.body.removeChild(el);
  });

  it("disconnect then reconnect does not leak React roots or throw, and re-renders fresh", async () => {
    const contract = freshTestContract();
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    el.setAttribute("label", "first");
    document.body.appendChild(el);
    await waitFor(() => {
      expect(output(el)).toHaveAttribute("data-label", "first");
    });

    document.body.removeChild(el);
    expect(() => document.body.appendChild(el)).not.toThrow();

    await waitFor(() => {
      expect(output(el)).toHaveAttribute("data-label", "first");
    });
    // Exactly one .test-output node, never a stale one left behind by a
    // leaked prior root.
    expect(el.shadowRoot?.querySelectorAll(".test-output").length).toBe(1);

    document.body.removeChild(el);
  });

  it("a malformed JSON attribute does not throw and resolves to absent", async () => {
    const contract = freshTestContract();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    expect(() => el.setAttribute("data", "{not valid json")).not.toThrow();
    expect(() => document.body.appendChild(el)).not.toThrow();

    await waitFor(() => {
      expect(output(el)).toBeInTheDocument();
    });
    expect(spy).toHaveBeenCalled();

    document.body.removeChild(el);
    spy.mockRestore();
  });
});
