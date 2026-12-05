import { expect, test } from "@playwright/test";

test.describe("met-card-section content variants", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
    await page.evaluate(() => {
      const host = document.querySelector("#host") as HTMLElement;
      host.innerHTML = `
        <met-card id="c" title="T">
          <met-card-section id="tags" variant="tags"><ul><li>One</li><li>Two</li></ul></met-card-section>
          <met-card-section id="stats" variant="stats"><ul><li><strong>42</strong> papers</li><li><strong>7</strong> grants</li></ul></met-card-section>
          <met-card-section id="quote" variant="quote"><p>Words.</p></met-card-section>
          <met-card-section id="actions" variant="actions"><a href="/a">A</a><a href="/b">B</a></met-card-section>
        </met-card>`;
    });
    await page.waitForFunction(() => customElements.get("met-card-section"));
    await page.waitForTimeout(150);
  });

  test("tags render as pills in a wrapping row", async ({ page }) => {
    const r = await page.evaluate(() => {
      const li = document.querySelectorAll("#tags li");
      const cs = getComputedStyle(li[0]);
      return {
        radius: cs.borderTopLeftRadius,
        sameRow:
          li[0].getBoundingClientRect().top ===
          li[1].getBoundingClientRect().top,
      };
    });
    expect(r.sameRow).toBe(true);
    expect(parseFloat(r.radius)).toBeGreaterThan(8);
  });

  test("stats put the figure over its label", async ({ page }) => {
    const r = await page.evaluate(() => {
      const s = document.querySelector("#stats strong") as HTMLElement;
      return parseFloat(getComputedStyle(s).fontSize);
    });
    expect(r).toBeGreaterThanOrEqual(24);
  });

  test("quote uses a real blockquote", async ({ page }) => {
    const tag = await page.evaluate(
      () =>
        document
          .getElementById("quote")
          ?.shadowRoot?.querySelector("blockquote")?.tagName,
    );
    expect(tag).toBe("BLOCKQUOTE");
  });

  test("actions lay links out in a row", async ({ page }) => {
    const same = await page.evaluate(() => {
      const [a, b] = Array.from(document.querySelectorAll("#actions a"));
      return a.getBoundingClientRect().top === b.getBoundingClientRect().top;
    });
    expect(same).toBe(true);
  });
});

// The markup DokuWiki itself writes for the same sections: list items
// wrap their content in div.li, and inline content sits in a <p>.
test.describe("met-card-section content variants from DokuWiki markup", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
    await page.evaluate(() => {
      const host = document.querySelector("#host") as HTMLElement;
      host.innerHTML = `
        <met-card title="T">
          <met-card-section id="stats" variant="stats"><ul>
<li class="level1"><div class="li"> <strong>42</strong> papers</div>
</li>
<li class="level1"><div class="li"> <strong>7</strong> grants</div>
</li>
</ul>
</met-card-section>
          <met-card-section id="actions" variant="actions">
<p>
<a href="/a" class="urlextern">Data</a> <a href="/b" class="urlextern">Papers</a>
</p>
</met-card-section>
        </met-card>`;
    });
    await page.waitForFunction(() => customElements.get("met-card-section"));
    await page.waitForTimeout(150);
  });

  test("stats put the figure over its label", async ({ page }) => {
    const r = await page.evaluate(() => {
      const s = document.querySelector("#stats strong") as HTMLElement;
      const label = s.nextSibling as Text;
      const range = document.createRange();
      range.selectNodeContents(label);
      return {
        size: parseFloat(getComputedStyle(s).fontSize),
        below:
          range.getBoundingClientRect().top >=
          s.getBoundingClientRect().bottom - 1,
      };
    });
    expect(r.size).toBeGreaterThanOrEqual(24);
    expect(r.below).toBe(true);
  });

  test("actions space their links as a row", async ({ page }) => {
    const r = await page.evaluate(() => {
      const [a, b] = Array.from(
        document.querySelectorAll("#actions a"),
      ) as HTMLElement[];
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return { sameRow: ra.top === rb.top, gap: rb.left - ra.right };
    });
    expect(r.sameRow).toBe(true);
    // The flex gap (0.75rem), not a collapsed space character.
    expect(r.gap).toBeGreaterThanOrEqual(10);
  });
});
