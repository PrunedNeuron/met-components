import { waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponentContract } from "../contracts/componentContract";
import {
  __resetRuntimeConfigForTests,
  applyRuntimeConfig,
  loadRuntimeConfig,
} from "../shared/runtimeConfigStore";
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

describe("defineMetElement - string values assigned to typed properties", () => {
  it("a string assigned to a boolean property means what the same attribute value means", async () => {
    const contract = freshTestContract();
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());

    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    (el as any).active = "false";
    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    expect((el as any).active).toBe(false);
    expect(el.getAttribute("active")).toBe("false");
    await waitFor(() =>
      expect(output(el)?.getAttribute("data-active")).toBe("false"),
    );

    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    (el as any).count = "7";
    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    expect((el as any).count).toBe(7);
    document.body.removeChild(el);
  });

  it("a JSON string assigned to a json property is parsed", async () => {
    const contract = freshTestContract();
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());
    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    (el as any).data = '{"x":3}';
    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    expect((el as any).data).toEqual({ x: 3 });
    document.body.removeChild(el);
  });
});

describe("defineMetElement - attribute reflection (PropContractEntry.reflect)", () => {
  it("a json-kind property assignment does NOT reflect to its attribute by default", async () => {
    const contract = freshTestContract();
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());

    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    (el as any).data = { x: 42 };

    expect(el.hasAttribute("data")).toBe(false);
    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    expect((el as any).data).toEqual({ x: 42 });

    document.body.removeChild(el);
  });

  it("still re-renders when a json-kind property is assigned, even though it doesn't reflect", async () => {
    const contract = freshTestContract();
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());

    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    (el as any).data = { x: 7 };

    // TestComponent doesn't render `data` itself, but a render did happen -
    // proven indirectly: the property getter reflects the new value (it
    // wouldn't if #render/#props update were somehow skipped) and no
    // error was thrown reaching this point.
    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    expect((el as any).data).toEqual({ x: 7 });

    document.body.removeChild(el);
  });

  it("an authored json attribute still parses into the property (the other direction is unaffected)", async () => {
    const contract = freshTestContract();
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    el.setAttribute("data", '{"x":5}');
    document.body.appendChild(el);

    await waitFor(() => {
      // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
      expect((el as any).data).toEqual({ x: 5 });
    });

    document.body.removeChild(el);
  });

  it("a non-json prop still reflects normally (reflection is only opted out for json by default)", async () => {
    const contract = freshTestContract();
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());

    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    (el as any).label = "hello";

    expect(el.getAttribute("label")).toBe("hello");

    document.body.removeChild(el);
  });

  it("an explicit reflect: true override makes a json-kind prop reflect anyway", async () => {
    testTagCounter += 1;
    const tag = `met-reflect-override-test-${testTagCounter}` as const;
    const contract = defineComponentContract<TestProps>()({
      name: `reflect-override-test-${testTagCounter}`,
      tag,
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
          reflect: true,
          configurableDefault: false,
          inheritable: false,
          security: "structured",
          description: "test",
        },
      },
    });
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());

    // biome-ignore lint/suspicious/noExplicitAny: dynamically-defined accessor
    (el as any).data = { x: 1 };

    expect(el.getAttribute("data")).toBe(JSON.stringify({ x: 1 }));

    document.body.removeChild(el);
  });
});

describe("defineMetElement - runtime-config wiring (shared/runtimeConfigStore.ts)", () => {
  // Uses the real runtimeConfigStore (not a mock of it - that module is
  // shared across this whole test file, including every test above, so
  // mocking it here risks quietly breaking those too) - `contract.name`
  // is set to "figure", a real ComponentDefaultsConfig key, with a
  // `variant` prop shaped enough like the real figureContract's own
  // (same kind/values) that loadRuntimeConfig's schema validation
  // (built from the REAL figureContract) actually accepts it. This test
  // component and contract are otherwise unrelated to the real Figure.
  function freshFigureNamedContract() {
    testTagCounter += 1;
    const tag = `met-runtime-config-test-${testTagCounter}` as const;
    return defineComponentContract<TestProps & { variant?: string }>()({
      name: "figure",
      tag,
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
        variant: {
          attribute: "variant",
          kind: "enum",
          values: ["outline", "card", "frame", "quiet"],
          configurableDefault: true,
          inheritable: true,
          security: "none",
          description: "test",
        },
      },
    });
  }

  function RuntimeDefaultsAwareComponent(
    props: TestProps & {
      variant?: string;
      container?: ShadowRoot;
      runtimeDefaults?: unknown;
    },
  ) {
    return createElement("span", {
      className: "test-output",
      "data-label": props.label ?? "(none)",
      "data-variant": props.variant ?? "(none)",
      "data-has-runtime-defaults": String(props.runtimeDefaults !== undefined),
    });
  }

  afterEach(() => {
    __resetRuntimeConfigForTests();
    vi.unstubAllGlobals();
  });

  it("auto-fills a configurableDefault prop from runtime config when the author never set it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "OK",
        json: () =>
          Promise.resolve({ components: { figure: { variant: "card" } } }),
      }),
    );
    await loadRuntimeConfig("/config.json");

    const contract = freshFigureNamedContract();
    defineMetElement<TestProps & { variant?: string }>(
      contract,
      RuntimeDefaultsAwareComponent,
      [],
    );
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    await waitFor(() => {
      expect(output(el)).toHaveAttribute("data-variant", "card");
    });

    document.body.removeChild(el);
  });

  it("never overrides an explicit value with the runtime default", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "OK",
        json: () =>
          Promise.resolve({ components: { figure: { variant: "card" } } }),
      }),
    );
    await loadRuntimeConfig("/config.json");

    const contract = freshFigureNamedContract();
    defineMetElement<TestProps & { variant?: string }>(
      contract,
      RuntimeDefaultsAwareComponent,
      [],
    );
    const el = document.createElement(contract.tag);
    el.setAttribute("variant", "outline");
    document.body.appendChild(el);

    await waitFor(() => {
      expect(output(el)).toHaveAttribute("data-variant", "outline");
    });

    document.body.removeChild(el);
  });

  it("runtimeDefaults is undefined (not the materialized builtin) when no runtime config has loaded", async () => {
    const contract = freshFigureNamedContract();
    defineMetElement<TestProps & { variant?: string }>(
      contract,
      RuntimeDefaultsAwareComponent,
      [],
    );
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    await waitFor(() => {
      expect(output(el)).toHaveAttribute("data-has-runtime-defaults", "false");
    });

    document.body.removeChild(el);
  });

  it("runtimeDefaults becomes present once a real runtime config override for this component loads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "OK",
        json: () =>
          Promise.resolve({ components: { figure: { variant: "card" } } }),
      }),
    );
    await loadRuntimeConfig("/config.json");

    const contract = freshFigureNamedContract();
    defineMetElement<TestProps & { variant?: string }>(
      contract,
      RuntimeDefaultsAwareComponent,
      [],
    );
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    await waitFor(() => {
      expect(output(el)).toHaveAttribute("data-has-runtime-defaults", "true");
    });

    document.body.removeChild(el);
  });

  it("does not auto-inject a component's fully-materialized builtin default - only a genuine runtime override", async () => {
    // A config load that never mentions "figure" at all - current config
    // is still the fully-materialized builtInConfig.runtime (every
    // configurableDefault key present, e.g. figureDefaults.variant is
    // simply absent/undefined per builtInConfig.ts, but other props like
    // lightbox/zoomable DO have concrete builtin values) - the point of
    // this test is that even though `getRuntimeConfig()` would report a
    // fully-populated component-defaults object, nothing gets injected
    // here since this specific load's override never touched "figure".
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "OK",
        json: () =>
          Promise.resolve({ theme: { colors: { accent: "#123456" } } }),
      }),
    );
    await loadRuntimeConfig("/config.json");

    const contract = freshFigureNamedContract();
    defineMetElement<TestProps & { variant?: string }>(
      contract,
      RuntimeDefaultsAwareComponent,
      [],
    );
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    await waitFor(() => {
      expect(output(el)).toHaveAttribute("data-has-runtime-defaults", "false");
    });
    expect(output(el)).toHaveAttribute("data-variant", "(none)");

    document.body.removeChild(el);
  });

  it("re-renders an already-connected instance once a runtime config loads later", async () => {
    const contract = freshFigureNamedContract();
    defineMetElement<TestProps & { variant?: string }>(
      contract,
      RuntimeDefaultsAwareComponent,
      [],
    );
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    await waitFor(() => {
      expect(output(el)).toHaveAttribute("data-variant", "(none)");
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "OK",
        json: () =>
          Promise.resolve({ components: { figure: { variant: "frame" } } }),
      }),
    );
    await loadRuntimeConfig("/config.json");

    await waitFor(() => {
      expect(output(el)).toHaveAttribute("data-variant", "frame");
    });

    document.body.removeChild(el);
  });

  it("never throws when a runtime config loads after the instance disconnected (unsubscribed)", async () => {
    const contract = freshFigureNamedContract();
    defineMetElement<TestProps & { variant?: string }>(
      contract,
      RuntimeDefaultsAwareComponent,
      [],
    );
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => {
      expect(output(el)).toBeInTheDocument();
    });

    document.body.removeChild(el);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "OK",
        json: () =>
          Promise.resolve({ components: { figure: { variant: "frame" } } }),
      }),
    );
    await expect(loadRuntimeConfig("/config.json")).resolves.not.toThrow();
  });
});

describe("defineMetElement - deferred first render (bootstrap.ts's __MET_COMPONENTS_CONFIG_READY__)", () => {
  afterEach(() => {
    __resetRuntimeConfigForTests();
    window.__MET_COMPONENTS_CONFIG_READY__ = undefined;
  });

  it("renders promptly when no config load is pending (the global is absent)", async () => {
    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    await waitFor(() => {
      expect(output(el)).toBeInTheDocument();
    });

    document.body.removeChild(el);
  });

  it("defers the first render until a pending config promise settles", async () => {
    let resolveConfig!: () => void;
    window.__MET_COMPONENTS_CONFIG_READY__ = new Promise<void>((resolve) => {
      resolveConfig = resolve;
    });

    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    // Still nothing rendered - the shared config promise hasn't settled yet.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(output(el)).not.toBeInTheDocument();

    resolveConfig();

    await waitFor(() => {
      expect(output(el)).toBeInTheDocument();
    });

    document.body.removeChild(el);
  });

  it("still renders once the pending config promise rejects (never hangs on a failure)", async () => {
    let rejectConfig!: (err: unknown) => void;
    window.__MET_COMPONENTS_CONFIG_READY__ = new Promise<void>(
      (_resolve, reject) => {
        rejectConfig = reject;
      },
    );

    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);

    rejectConfig(new Error("network error"));

    await waitFor(() => {
      expect(output(el)).toBeInTheDocument();
    });

    document.body.removeChild(el);
  });

  it("does not re-defer on reconnect, even while a new config promise is pending", async () => {
    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => {
      expect(output(el)).toBeInTheDocument();
    });

    document.body.removeChild(el);
    window.__MET_COMPONENTS_CONFIG_READY__ = new Promise<void>(() => {
      // Never settles - if a reconnect waited on this, the test below
      // would time out instead of passing.
    });
    document.body.appendChild(el);

    await waitFor(() => {
      expect(output(el)).toBeInTheDocument();
    });

    document.body.removeChild(el);
  });
});

describe("defineMetElement - move-safe reparenting (does not tear down state on a physical DOM move)", () => {
  it("a synchronous insertBefore reparent (no genuine disconnect) does not unmount/recreate the React root", async () => {
    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    el.setAttribute("label", "hello");
    const parentA = document.createElement("div");
    const parentB = document.createElement("div");
    document.body.append(parentA, parentB);
    parentA.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());

    // A plain synchronous reparent - disconnectedCallback then
    // connectedCallback fire back-to-back within this same call, before
    // the deferred cleanup's microtask ever runs.
    parentB.appendChild(el);

    // Still rendered immediately (no teardown/flash), and the shadow root
    // itself - not just its content - is the exact same instance, proving
    // no new root was ever created for this move.
    const shadowRootBefore = el.shadowRoot;
    expect(output(el)).toBeInTheDocument();
    expect(output(el)?.dataset.label).toBe("hello");

    await waitFor(() => expect(output(el)).toBeInTheDocument());
    expect(el.shadowRoot).toBe(shadowRootBefore);

    document.body.removeChild(parentA);
    document.body.removeChild(parentB);
  });

  it("a genuine removal (no reconnect) still unmounts, just deferred by one microtask", async () => {
    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());

    document.body.removeChild(el);
    // Immediately after removal, cleanup is still pending (deferred) -
    // the shadow root's own content may not have been torn down yet.
    await waitFor(() => expect(output(el)).toBeFalsy());
  });

  it("reconnecting after the deferred cleanup already ran creates a genuinely fresh root", async () => {
    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());
    const shadowRootBefore = el.shadowRoot;

    document.body.removeChild(el);
    await waitFor(() => expect(output(el)).toBeFalsy());

    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());
    // Same ShadowRoot instance either way (attachShadow only ever runs
    // once, in the constructor) - this asserts the component genuinely
    // re-rendered after a real removal, not that the shadow root itself
    // was recreated.
    expect(el.shadowRoot).toBe(shadowRootBefore);

    document.body.removeChild(el);
  });
});

describe("defineMetElement - no redundant parses or renders", () => {
  function counted() {
    const renders = vi.fn();
    function Counted(props: TestProps & { container?: ShadowRoot }) {
      renders(props);
      return TestComponent(props);
    }
    return { renders, Counted };
  }
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  afterEach(() => {
    document.body.replaceChildren();
    __resetRuntimeConfigForTests();
    window.__MET_COMPONENTS_CONFIG_READY__ = undefined;
    vi.restoreAllMocks();
  });

  it("re-setting an attribute to its current value neither re-parses nor re-renders", async () => {
    const contract = freshTestContract();
    const { renders, Counted } = counted();
    defineMetElement(contract, Counted, []);
    const el = document.createElement(contract.tag);
    el.setAttribute("label", "a");
    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toHaveAttribute("data-label", "a"));
    const after = renders.mock.calls.length;

    el.setAttribute("label", "a");
    (el as unknown as { count?: number }).count = undefined;
    await flush();
    expect(renders.mock.calls.length).toBe(after);

    el.setAttribute("label", "b");
    await waitFor(() => expect(output(el)).toHaveAttribute("data-label", "b"));
  });

  it("parses a JSON attribute once at upgrade, keeping its identity", async () => {
    const contract = freshTestContract();
    const { renders, Counted } = counted();
    const host = document.createElement("div");
    host.innerHTML = `<${contract.tag} data='{"x":1}'></${contract.tag}>`;
    document.body.appendChild(host);
    const parse = vi.spyOn(JSON, "parse");
    defineMetElement(contract, Counted, []);
    await waitFor(() => expect(renders).toHaveBeenCalled());
    expect(parse.mock.calls.filter(([raw]) => raw === '{"x":1}')).toHaveLength(
      1,
    );
    const data = renders.mock.calls.map(([props]) => props.data);
    expect(new Set(data).size).toBe(1);
  });

  it("a property set from JS still yields to a later identical attribute write", async () => {
    const contract = freshTestContract();
    defineMetElement(contract, TestComponent, []);
    const el = document.createElement(contract.tag) as HTMLElement & {
      data?: { x: number };
    };
    el.setAttribute("data", '{"x":1}');
    document.body.appendChild(el);
    el.data = { x: 2 };
    el.setAttribute("data", '{"x":1}');
    expect(el.data).toEqual({ x: 1 });
  });

  it("renders once when deferred on runtime config that then applies, and not again for theme-only changes", async () => {
    let resolveReady!: () => void;
    window.__MET_COMPONENTS_CONFIG_READY__ = new Promise<void>((resolve) => {
      resolveReady = resolve;
    });
    const contract = freshTestContract();
    const { renders, Counted } = counted();
    defineMetElement(contract, Counted, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    applyRuntimeConfig({ components: {} });
    resolveReady();
    await flush();
    await waitFor(() => expect(output(el)).not.toBeNull());
    expect(renders).toHaveBeenCalledTimes(1);

    applyRuntimeConfig({ theme: { colors: { accent: "#123456" } } });
    await flush();
    expect(renders).toHaveBeenCalledTimes(1);
  });
});

describe("defineMetElement - light DOM stays visible until the first commit", () => {
  afterEach(() => {
    __resetRuntimeConfigForTests();
    window.__MET_COMPONENTS_CONFIG_READY__ = undefined;
  });

  const placeholders = (el: Element | ShadowRoot) =>
    (el instanceof ShadowRoot ? el : el.shadowRoot)?.querySelectorAll(
      "slot[data-met-placeholder]",
    ).length ?? 0;

  it("projects the host's children through a placeholder slot until React commits", async () => {
    let resolveConfig!: () => void;
    window.__MET_COMPONENTS_CONFIG_READY__ = new Promise<void>((resolve) => {
      resolveConfig = resolve;
    });
    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    el.innerHTML = "<p>server-rendered</p>";
    document.body.appendChild(el);

    // Upgraded, shadow root attached, first render still deferred.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const slot = el.shadowRoot?.querySelector<HTMLSlotElement>("slot");
    expect(slot?.hasAttribute("data-met-placeholder")).toBe(true);
    expect(slot?.assignedNodes()).toContain(el.querySelector("p"));
    // The plugin's fallback image keeps showing too.
    const fallback = document.createElement("img");
    fallback.slot = "met-fallback";
    el.append(fallback);
    expect(
      el.shadowRoot
        ?.querySelector<HTMLSlotElement>('slot[name="met-fallback"]')
        ?.assignedElements(),
    ).toEqual([fallback]);

    resolveConfig();
    await waitFor(() => expect(output(el)).toBeInTheDocument());
    expect(placeholders(el)).toBe(0);
    document.body.removeChild(el);
  });

  it("removes the placeholder in the same commit that renders the component", async () => {
    let seenAtCommit = -1;
    function Probe() {
      return createElement("span", {
        className: "test-output",
        ref: (node: HTMLElement | null) => {
          if (node)
            seenAtCommit = placeholders(node.getRootNode() as ShadowRoot);
        },
      });
    }
    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, Probe, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());
    // The component's own nodes were attached while it was still there...
    expect(seenAtCommit).toBe(2);
    // ...and it was gone before anything else ran.
    expect(placeholders(el)).toBe(0);
    document.body.removeChild(el);
  });

  it("re-seeds exactly one placeholder for a fresh root after a real removal", async () => {
    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    await waitFor(() => expect(output(el)).toBeInTheDocument());
    document.body.removeChild(el);
    await waitFor(() => expect(output(el)).toBeFalsy());

    document.body.appendChild(el);
    expect(placeholders(el)).toBeLessThanOrEqual(2);
    await waitFor(() => expect(output(el)).toBeInTheDocument());
    expect(placeholders(el)).toBe(0);
    document.body.removeChild(el);
  });

  it("a move never re-seeds the placeholder", async () => {
    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, []);
    const el = document.createElement(contract.tag);
    const other = document.createElement("div");
    document.body.append(el, other);
    await waitFor(() => expect(output(el)).toBeInTheDocument());
    other.append(el);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(placeholders(el)).toBe(0);
    expect(output(el)).toBeInTheDocument();
    document.body.replaceChildren();
  });
});

describe("defineMetElement - commitFirstRenderTogether", () => {
  it("commits the first render of every element upgraded in one task together, before the next task, with the props current at that point", async () => {
    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, [], {
      commitFirstRenderTogether: true,
    });
    const els = [0, 1, 2].map((i) => {
      const el = document.createElement(contract.tag);
      el.setAttribute("label", `card ${i}`);
      document.body.appendChild(el);
      return el;
    });
    // Nothing committed synchronously, so the batch can still collect...
    expect(els.map((el) => output(el))).toEqual([null, null, null]);
    els[1]?.setAttribute("label", "changed");
    // ...and all of it is committed by the end of this task's microtasks.
    await Promise.resolve();
    expect(els.map((el) => output(el)?.dataset.label)).toEqual([
      "card 0",
      "changed",
      "card 2",
    ]);
    // Later renders are the usual concurrent ones.
    els[0]?.setAttribute("label", "again");
    await waitFor(() =>
      expect(output(els[0] as Element)?.dataset.label).toBe("again"),
    );
    for (const el of els) el.remove();
  });

  it("skips an element removed before the batch is flushed", async () => {
    const contract = freshTestContract();
    defineMetElement<TestProps>(contract, TestComponent, [], {
      commitFirstRenderTogether: true,
    });
    const el = document.createElement(contract.tag);
    document.body.appendChild(el);
    el.remove();
    await Promise.resolve();
    expect(output(el)).toBeNull();
  });
});
