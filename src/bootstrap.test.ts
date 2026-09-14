import { waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadRuntimeConfigMock = vi.fn();
vi.mock("./shared/runtimeConfigStore", () => ({
  loadRuntimeConfig: loadRuntimeConfigMock,
}));
// bootstrap.ts's own upgrade() calls the real entry loader - mocked here
// too, so these tests exercise only the runtime-config trigger, not a
// real dynamic import of the whole Figure custom-element chunk.
vi.mock("./entries/met-figure.ts", () => ({}));

// bootstrap.ts sets up a page-lifetime MutationObserver it never
// disconnects (by design - see its own comment). Each test below imports
// the module fresh (vi.resetModules()), which would otherwise leave a
// real observer from every PRIOR test still alive and watching
// `document`, double-counting `loadRuntimeConfigMock` calls once a later
// test mutates the DOM. Stubbed to a no-op here since none of these
// tests exercise the live-mutation path (the DOM is already in its final
// shape before `import("./bootstrap")` runs the initial scan()).
class NoopMutationObserver {
  observe(): void {}
  disconnect(): void {}
}

beforeEach(() => {
  loadRuntimeConfigMock.mockClear();
  window.__MET_COMPONENTS_CONFIG_URL__ = undefined;
  document.body.innerHTML = "";
  vi.stubGlobal("MutationObserver", NoopMutationObserver);
  vi.resetModules();
});

afterEach(() => {
  window.__MET_COMPONENTS_CONFIG_URL__ = undefined;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("bootstrap.ts - runtime config loading trigger", () => {
  it("calls loadRuntimeConfig once a real <met-*> tag is found on the page", async () => {
    window.__MET_COMPONENTS_CONFIG_URL__ =
      "/lib/exe/ajax.php?call=metcomponents_config";
    document.body.appendChild(document.createElement("met-figure"));

    await import("./bootstrap");

    // A dynamic import (see bootstrap.ts's own comment on why) - the call
    // lands a microtask or two after the module's own synchronous top
    // level (and so this `await import(...)`) has already resolved.
    await waitFor(() => {
      expect(loadRuntimeConfigMock).toHaveBeenCalledWith(
        "/lib/exe/ajax.php?call=metcomponents_config",
      );
    });
  });

  it("never calls loadRuntimeConfig when the global is absent (any non-DokuWiki embedding)", async () => {
    document.body.appendChild(document.createElement("met-figure"));

    await import("./bootstrap");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(loadRuntimeConfigMock).not.toHaveBeenCalled();
  });

  it("never calls loadRuntimeConfig on a page with no recognized tags at all, even with the global set - action.php injects the loader unconditionally on every page", async () => {
    window.__MET_COMPONENTS_CONFIG_URL__ =
      "/lib/exe/ajax.php?call=metcomponents_config";

    await import("./bootstrap");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(loadRuntimeConfigMock).not.toHaveBeenCalled();
  });

  it("calls loadRuntimeConfig only once even if multiple recognized tags are present", async () => {
    window.__MET_COMPONENTS_CONFIG_URL__ =
      "/lib/exe/ajax.php?call=metcomponents_config";
    document.body.appendChild(document.createElement("met-figure"));
    document.body.appendChild(document.createElement("met-figure"));

    await import("./bootstrap");

    await waitFor(() => {
      expect(loadRuntimeConfigMock).toHaveBeenCalledTimes(1);
    });
  });
});
