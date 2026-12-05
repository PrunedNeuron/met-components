import { expect, test } from "@playwright/test";

/**
 * `align` on a display equation. MathJax places display math itself
 * (inside a line-wide box), so the alignment has to reach it as MathML
 * `indentalign`; a CSS text-align on the wrapper has no effect. Tagged
 * equations are a table whose tag sits on the far side.
 */
const EQUATIONS = [
  ["plain-start", 'tex="p = \\rho R T" display align="start"'],
  ["plain-center", 'tex="p = \\rho R T" display'],
  ["plain-end", 'tex="p = \\rho R T" display align="end"'],
  ["tag-start", 'tex="p = \\rho R T" display tag="A1" align="start"'],
  ["tag-end", 'tex="p = \\rho R T" display tag="A1" align="end"'],
  ["rtl-start", 'tex="p = \\rho R T" display align="start" dir="rtl"'],
] as const;

test("display equations follow align, tagged or not", async ({ page }) => {
  await page.goto("/math.html");
  await page.evaluate((equations) => {
    const box = document.createElement("div");
    box.style.width = "600px";
    box.innerHTML = equations
      .map(([id, attrs]) => `<met-math id="${id}" ${attrs}></met-math>`)
      .join("");
    document.body.prepend(box);
  }, EQUATIONS);

  // Offsets of the formula's glyphs from the host's left and right edges.
  const offsets = async (id: string) =>
    page.locator(`#${id}`).evaluate((host) => {
      const glyphs = host.shadowRoot?.querySelector(
        "mjx-math mjx-mi, mjx-math mjx-mtd",
      );
      if (!glyphs) return null;
      const h = host.getBoundingClientRect();
      const g = (
        glyphs.closest("mjx-mtd") ??
        glyphs.closest("mjx-math") ??
        glyphs
      ).getBoundingClientRect();
      return { left: g.left - h.left, right: h.right - g.right };
    });

  for (const [id] of EQUATIONS) {
    await expect.poll(() => offsets(id)).not.toBeNull();
  }

  const start = await offsets("plain-start");
  const center = await offsets("plain-center");
  const end = await offsets("plain-end");
  expect(start?.left).toBeLessThan(5);
  expect(end?.right).toBeLessThan(5);
  expect(Math.abs((center?.left ?? 0) - (center?.right ?? 0))).toBeLessThan(5);

  const tagStart = await offsets("tag-start");
  const tagEnd = await offsets("tag-end");
  expect(tagStart?.left).toBeLessThan(5);
  // The tag stays on the right; the formula moves to just before it.
  expect(tagEnd?.left).toBeGreaterThan(300);

  const rtl = await offsets("rtl-start");
  expect(rtl?.right).toBeLessThan(5);
});
