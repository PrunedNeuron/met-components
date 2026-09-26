import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  __resetRuntimeConfigForTests,
  loadRuntimeConfig,
} from "../../shared/runtimeConfigStore";
import "./Card.element";

function mockConfig(overrides: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      json: () => Promise.resolve({ components: { card: overrides } }),
    }),
  );
  return loadRuntimeConfig("/config.json");
}

/**
 * `variant` drives a whole family of `:host([data-resolved-variant="..."])`
 * CSS preset rules (Card.css) - the actual attribute reflection only
 * happens through the property setter (custom-elements/defineMetElement.ts),
 * which a runtime-config auto-filled default never goes through (it's
 * injected straight into the React props object - see defineMetElement.ts's
 * own `#render()` comment). `data-resolved-variant` is written imperatively
 * from the ACTUAL resolved value every render, regardless of where it came
 * from, specifically so the CSS can stay in sync in every case below.
 */
describe("<met-card> resolved-variant precedence (authored / runtime / explicit)", () => {
  afterEach(() => {
    __resetRuntimeConfigForTests();
    vi.unstubAllGlobals();
  });

  it("reflects an authored variant attribute as data-resolved-variant", async () => {
    const el = document.createElement("met-card");
    el.setAttribute("variant", "flush");
    document.body.appendChild(el);
    await waitFor(() => {
      expect(el.getAttribute("data-resolved-variant")).toBe("flush");
    });
    document.body.removeChild(el);
  });

  it("defaults to the plain variant when nothing is authored and no runtime default exists", async () => {
    const el = document.createElement("met-card");
    document.body.appendChild(el);
    await waitFor(() => {
      expect(el.getAttribute("data-resolved-variant")).toBe("plain");
    });
    document.body.removeChild(el);
  });

  it("resolves a runtime-configured default variant even though the host's own `variant` ATTRIBUTE is never set for it", async () => {
    await mockConfig({ variant: "inset" });
    const el = document.createElement("met-card");
    document.body.appendChild(el);
    await waitFor(() => {
      expect(el.getAttribute("data-resolved-variant")).toBe("inset");
    });
    // The real bug this guards against: the plain attribute selector
    // Card.css used to rely on (`:host([variant="inset"])`) never matches
    // here, because the runtime default was injected straight into React
    // props, bypassing the property setter that reflects to the attribute.
    expect(el.getAttribute("variant")).toBeNull();
    document.body.removeChild(el);
  });

  it("an explicit authored variant always wins over a runtime-configured default", async () => {
    await mockConfig({ variant: "inset" });
    const el = document.createElement("met-card");
    el.setAttribute("variant", "flush");
    document.body.appendChild(el);
    await waitFor(() => {
      expect(el.getAttribute("data-resolved-variant")).toBe("flush");
    });
    document.body.removeChild(el);
  });
});
