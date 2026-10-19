import { waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadRuntimeConfigMock = vi.fn();
const applyRuntimeConfigMock = vi.fn();
vi.mock("./shared/runtimeConfigStore", () => ({
  loadRuntimeConfig: loadRuntimeConfigMock,
  applyRuntimeConfig: applyRuntimeConfigMock,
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
  applyRuntimeConfigMock.mockClear();
  window.__MET_COMPONENTS_CONFIG__ = undefined;
  loadRuntimeConfigMock.mockClear();
  loadRuntimeConfigMock.mockResolvedValue(undefined);
  window.__MET_COMPONENTS_CONFIG_URL__ = undefined;
  window.__MET_COMPONENTS_CONFIG_READY__ = undefined;
  document.body.innerHTML = "";
  vi.stubGlobal("MutationObserver", NoopMutationObserver);
  vi.resetModules();
});

afterEach(() => {
  window.__MET_COMPONENTS_CONFIG__ = undefined;
  window.__MET_COMPONENTS_CONFIG_URL__ = undefined;
  window.__MET_COMPONENTS_CONFIG_READY__ = undefined;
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

  it("sets window.__MET_COMPONENTS_CONFIG_READY__ to a promise as soon as a recognized tag is found - config before registration", async () => {
    window.__MET_COMPONENTS_CONFIG_URL__ =
      "/lib/exe/ajax.php?call=metcomponents_config";
    document.body.appendChild(document.createElement("met-figure"));

    await import("./bootstrap");

    await waitFor(() => {
      expect(window.__MET_COMPONENTS_CONFIG_READY__).toBeInstanceOf(Promise);
    });
    // The shared promise settles - defineMetElement.ts's connectedCallback
    // relies on this to eventually stop waiting and render.
    await expect(
      window.__MET_COMPONENTS_CONFIG_READY__,
    ).resolves.toBeUndefined();
  });

  it("still resolves __MET_COMPONENTS_CONFIG_READY__ (never rejects it) even when the config module itself fails to load - fail-open, registration is never blocked", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    loadRuntimeConfigMock.mockRejectedValueOnce(new Error("offline"));
    window.__MET_COMPONENTS_CONFIG_URL__ =
      "/lib/exe/ajax.php?call=metcomponents_config";
    document.body.appendChild(document.createElement("met-figure"));

    await import("./bootstrap");

    await waitFor(() => {
      expect(window.__MET_COMPONENTS_CONFIG_READY__).toBeInstanceOf(Promise);
    });
    // loadRuntimeConfig itself already fails open in production (never
    // actually rejects - see runtimeConfigStore.ts); this test's mock
    // rejects on purpose to prove bootstrap.ts's own wrapper never lets
    // that turn into an unhandled rejection or a permanently-pending
    // instance - every consumer of this global only needs "settled",
    // logged diagnostics aside.
    await expect(
      window.__MET_COMPONENTS_CONFIG_READY__,
    ).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalled();
  });

  it("never sets __MET_COMPONENTS_CONFIG_READY__ on a page with no recognized tags, even with the global set", async () => {
    window.__MET_COMPONENTS_CONFIG_URL__ =
      "/lib/exe/ajax.php?call=metcomponents_config";

    await import("./bootstrap");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(window.__MET_COMPONENTS_CONFIG_READY__).toBeUndefined();
  });

  it("upgrades a tag inserted dynamically after initial page load, DokuWiki-preview style, and still shares the one config request", async () => {
    window.__MET_COMPONENTS_CONFIG_URL__ =
      "/lib/exe/ajax.php?call=metcomponents_config";
    // A real MutationObserver here (not the NoopMutationObserver every
    // other test in this file stubs in), since this specific test
    // exercises exactly the live-mutation path that stub exists to avoid
    // cross-test double-counting on.
    vi.unstubAllGlobals();

    await import("./bootstrap");
    expect(loadRuntimeConfigMock).not.toHaveBeenCalled();

    document.body.appendChild(document.createElement("met-figure"));

    await waitFor(() => {
      expect(loadRuntimeConfigMock).toHaveBeenCalledTimes(1);
    });

    // A second, later insertion doesn't trigger a second config fetch -
    // "one shared request" holds for dynamically-inserted content too,
    // not just tags already present at initial scan.
    document.body.appendChild(document.createElement("met-figure"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadRuntimeConfigMock).toHaveBeenCalledTimes(1);
  });

  it("applies inline config data without any fetch, and settles the ready promise", async () => {
    const data = { components: { figure: { defaults: { radius: 4 } } } };
    window.__MET_COMPONENTS_CONFIG__ = data;
    window.__MET_COMPONENTS_CONFIG_URL__ =
      "/lib/exe/ajax.php?call=metcomponents_config";
    document.body.appendChild(document.createElement("met-figure"));

    await import("./bootstrap");

    await expect(
      window.__MET_COMPONENTS_CONFIG_READY__,
    ).resolves.toBeUndefined();
    expect(applyRuntimeConfigMock).toHaveBeenCalledExactlyOnceWith(data);
    expect(loadRuntimeConfigMock).not.toHaveBeenCalled();
  });
});
