import { expect, test } from "@playwright/test";
import "./react-harness/harnessApi";

/**
 * Pins the React 19 JSX forms the docs generate (src/components/docs/
 * model/reactBinding.ts) against the REAL bundle, with the element
 * registered BEFORE React's first render (React writes attributes) and
 * AFTER it (React assigns properties). Every form must resolve to the same
 * typed property value either way, and omitted must stay distinct from an
 * explicit `false`.
 */
type Case = {
  tag: string;
  props: Record<string, unknown>;
  /** attribute name -> expected resolved property value. */
  expect: Record<string, unknown>;
};

const CASES: Case[] = [
  {
    tag: "met-figure",
    props: { "caption-align": "center" },
    expect: { "caption-align": "center" },
  },
  {
    tag: "met-figure",
    props: { variant: "card" },
    expect: { variant: "card" },
  },
  { tag: "met-figure", props: { width: 420 }, expect: { width: 420 } },
  { tag: "met-figure", props: { lightbox: true }, expect: { lightbox: true } },
  {
    tag: "met-figure",
    props: { zoomable: "false" },
    expect: { zoomable: false },
  },
  {
    tag: "met-figure",
    props: { "hide-lightbox-caption": "false" },
    expect: { "hide-lightbox-caption": false },
  },
  { tag: "met-figure", props: {}, expect: { zoomable: undefined } },
  {
    tag: "met-figure-grid",
    props: { images: JSON.stringify([{ src: "a.png" }]) },
    expect: { images: [{ src: "a.png" }] },
  },
  {
    tag: "met-figure-grid",
    props: { columns: "auto" },
    expect: { columns: "auto" },
  },
  { tag: "met-figure-grid", props: { columns: 3 }, expect: { columns: 3 } },
  { tag: "met-math", props: { display: true }, expect: { display: true } },
  { tag: "met-math", props: { display: "false" }, expect: { display: false } },
  {
    tag: "met-tab",
    props: { id: "t", label: "T", disabled: "false" },
    expect: { disabled: false },
  },
  {
    tag: "met-tab",
    props: { id: "t", label: "T", disabled: true },
    expect: { disabled: true },
  },
  { tag: "met-text", props: { justify: "false" }, expect: { justify: false } },
  {
    tag: "met-card-grid",
    props: { "fill-width": "false" },
    expect: { "fill-width": false },
  },
  {
    tag: "met-card-grid",
    props: { "card-defaults": JSON.stringify({ variant: "inset" }) },
    expect: { "card-defaults": { variant: "inset" } },
  },
  {
    tag: "met-project",
    props: { "max-width": 800 },
    expect: { "max-width": 800 },
  },
  {
    tag: "met-carousel",
    props: { autoplay: "false" },
    expect: { autoplay: false },
  },
  // React reserves `ref`; the capitalized spelling sets the `ref` attribute.
  {
    tag: "met-cite",
    props: { Ref: "smith2020" },
    expect: { ref: "smith2020" },
  },
];

for (const order of ["before", "after"] as const) {
  test.describe(`React 19 binding - element registered ${order} first render`, () => {
    // One test per order, one step (and fresh document) per case: a
    // browser context per order instead of per case.
    test("every JSX form", async ({ page }) => {
      for (const c of CASES) {
        const name = `${c.tag} ${JSON.stringify(c.props)}`;
        await test.step(name, async () => {
          await page.goto("/react-harness/index.html");
          const props = { ...c.props };
          const result = await page.evaluate(
            async ([o, tag, p, keys]) => {
              const out = await window.harness.render(o, tag, {
                ...p,
                "data-probe": "1",
              });
              const el = document.querySelector(`[data-probe="1"]`) as
                | (HTMLElement & Record<string, unknown>)
                | null;
              const resolved: Record<string, unknown> = {};
              for (const key of keys) {
                if (key === "ref") {
                  resolved[key] = el?.getAttribute("ref");
                  continue;
                }
                const camel = key.replace(
                  /-([a-z0-9])/g,
                  (_: string, ch: string) => ch.toUpperCase(),
                );
                resolved[key] = el?.[camel];
              }
              void out;
              return resolved;
            },
            [order, c.tag, props, Object.keys(c.expect)] as const,
          );
          expect.soft(result, name).toEqual(c.expect);
        });
      }
    });
  });
}
