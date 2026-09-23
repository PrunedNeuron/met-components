import { render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RealElement } from "./RealElement";

/**
 * Regression coverage for the root-`html` bug: `buildElementTree` (used
 * for NESTED elements) always applied `spec.html`, but `RealElement`'s own
 * root-sync effect only ever applied `spec.children`, silently dropping
 * `html` authored at the root level - concretely reproduced by
 * `Tab.stories.tsx`'s `Default`/`Disabled` stories, which author `html` at
 * the root and rendered empty as a result. Both call `applySpecContent`
 * now, so this exercises the fix through the real, registered `<met-tab>`
 * element (no shadow root - `defineMetLightElement`), not a mock.
 */
describe("RealElement", () => {
  it("applies a root spec's own `html`, not just its `children`", async () => {
    const { container } = render(
      <RealElement
        spec={{
          name: "tab",
          attrs: { id: "root-html-tab", label: "A" },
          html: "<p>Root html content.</p>",
        }}
      />,
    );

    await waitFor(() => {
      const host = container.querySelector("met-tab");
      expect(host).not.toBeNull();
      expect(host?.innerHTML).toContain("Root html content.");
    });
  });

  it("still supports root-level `children` (no `html`) as before", async () => {
    const { container } = render(
      <RealElement
        spec={{
          name: "tab",
          attrs: { id: "root-children-tab", label: "A" },
          children: [{ name: "tab", attrs: { id: "nested", label: "B" } }],
        }}
      />,
    );

    await waitFor(() => {
      const host = container.querySelector("met-tab");
      expect(host?.querySelector("met-tab")).not.toBeNull();
    });
  });
});
