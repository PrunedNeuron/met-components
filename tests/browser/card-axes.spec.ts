import { expect, test } from "@playwright/test";

/**
 * Orthogonal card axes (appearance / density / text-align / clickable).
 * Every axis is opt-in: an unmodified card must carry none of the
 * `data-resolved-*` markers and keep its byte-identical computed surface.
 */

async function mount(
  page: import("@playwright/test").Page,
  attrs: Record<string, string>,
  body = "",
) {
  await page.evaluate(
    ({ attrs, body }) => {
      const grid = document.createElement("met-card-grid");
      grid.setAttribute("columns", "2");
      const card = document.createElement("met-card");
      card.id = "c";
      for (const [k, v] of Object.entries(attrs)) card.setAttribute(k, v);
      card.innerHTML = body;
      grid.appendChild(card);
      document.querySelector("#host")?.appendChild(grid);
    },
    { attrs, body },
  );
  await page.waitForFunction(() => customElements.get("met-card"));
  await page.waitForTimeout(80);
}

const style = (page: import("@playwright/test").Page, prop: string) =>
  page.evaluate(
    (prop) =>
      getComputedStyle(
        document.querySelector("#c") as HTMLElement,
      ).getPropertyValue(prop),
    prop,
  );

test.describe("met-card axes", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/card-grid.html");
  });

  test("defaults write no axis markers", async ({ page }) => {
    await mount(page, { title: "T" });
    const attrs = await page.evaluate(() =>
      (document.querySelector("#c") as HTMLElement)
        .getAttributeNames()
        .filter((n) =>
          /resolved-(appearance|density|text-align)|clickable/.test(n),
        ),
    );
    expect(attrs).toEqual([]);
  });

  test("appearance changes the surface and explicit props still win", async ({
    page,
  }) => {
    await mount(page, { title: "T", appearance: "outlined" });
    expect(await style(page, "box-shadow")).toBe("none");
    expect(await style(page, "border-top-width")).toBe("1px");
    await page.evaluate(() =>
      document.querySelector("#c")?.setAttribute("appearance", "minimal"),
    );
    await page.waitForTimeout(50);
    expect(await style(page, "background-color")).toBe("rgba(0, 0, 0, 0)");
    await page.evaluate(() => {
      const c = document.querySelector("#c") as HTMLElement;
      c.setAttribute("border-width", "3");
    });
    await page.waitForTimeout(50);
    expect(await style(page, "border-top-width")).toBe("3px");
  });

  test("density scales content padding; explicit content-padding wins", async ({
    page,
  }) => {
    await mount(page, { title: "T" }, "<met-card-section>x</met-card-section>");
    const base = await page.evaluate(() => {
      const h = document
        .querySelector("#c")
        ?.shadowRoot?.querySelector(".met-card__header") as HTMLElement;
      return parseFloat(getComputedStyle(h).paddingLeft);
    });
    await page.evaluate(() =>
      document.querySelector("#c")?.setAttribute("density", "compact"),
    );
    await page.waitForTimeout(50);
    const compact = await page.evaluate(() => {
      const h = document
        .querySelector("#c")
        ?.shadowRoot?.querySelector(".met-card__header") as HTMLElement;
      return parseFloat(getComputedStyle(h).paddingLeft);
    });
    expect(compact).toBeCloseTo(base * 0.75, 1);
    await page.evaluate(() =>
      document.querySelector("#c")?.setAttribute("content-padding", "40"),
    );
    await page.waitForTimeout(50);
    const explicit = await page.evaluate(() => {
      const h = document
        .querySelector("#c")
        ?.shadowRoot?.querySelector(".met-card__header") as HTMLElement;
      return parseFloat(getComputedStyle(h).paddingLeft);
    });
    expect(explicit).toBe(40);
  });

  test("text-align aligns header text", async ({ page }) => {
    await mount(page, { title: "T", "text-align": "center" });
    expect(await style(page, "text-align")).toBe("center");
  });

  test("clickable stretches the single link over the card, sections stay independent", async ({
    page,
  }) => {
    await mount(
      page,
      { title: "T", href: "/x", clickable: "" },
      '<met-card-section><a id="inner" href="/y">inner</a></met-card-section>',
    );
    const r = await page.evaluate(() => {
      const card = document.querySelector("#c") as HTMLElement;
      const box = card.getBoundingClientRect();
      const link = card.shadowRoot?.querySelector("a") as HTMLElement;
      const inner = document.querySelector("#inner") as HTMLElement;
      const ib = inner.getBoundingClientRect();
      const hit = (x: number, y: number) => {
        const el = document.elementFromPoint(x, y);
        return el === card ? "card" : (el?.id ?? el?.tagName);
      };
      return {
        links: card.shadowRoot?.querySelectorAll("a").length,
        linkTag: link.tagName,
        // a point in the card's empty padding area, inside the host box
        pad: hit(box.left + 4, box.bottom - 4),
        inner: hit(ib.left + 2, ib.top + ib.height / 2),
      };
    });
    expect(r.links).toBe(1);
    expect(r.inner).toBe("inner");
    expect(r.pad).toBe("card");
  });

  test("clickable: a real click on section text or the badge follows the card link; inner links keep theirs", async ({
    page,
  }) => {
    const body =
      '<met-card-section><p id="text">Plain words here</p><p><a id="inner" href="#inner-target">inner</a></p></met-card-section>';
    await mount(
      page,
      { title: "T", href: "#card-target", clickable: "", badge: "New" },
      body,
    );
    await page.waitForFunction(() =>
      document.querySelector("#c")?.hasAttribute("data-clickable"),
    );
    // By coordinates: the cover is meant to take this click, which
    // page.click() would treat as the target being obscured.
    const text = await page.locator("#text").boundingBox();
    if (!text) throw new Error("no #text box");
    await page.mouse.click(text.x + 4, text.y + text.height / 2);
    await expect(page).toHaveURL(/#card-target$/);

    await page.click("#inner");
    await expect(page).toHaveURL(/#inner-target$/);

    const badge = await page.evaluate(() => {
      const card = document.querySelector("#c") as HTMLElement;
      const b = card.shadowRoot?.querySelector(
        ".met-card__badge",
      ) as HTMLElement;
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await page.evaluate(() => {
      location.hash = "reset";
    });
    await expect(page).toHaveURL(/#reset$/);
    await page.mouse.click(badge.x, badge.y);
    await expect(page).toHaveURL(/#card-target$/);
  });

  for (const position of ["overlay", "background"]) {
    test(`clickable over ${position} media: section text follows the card link, inner links keep theirs`, async ({
      page,
    }) => {
      const image =
        "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2740%27 height=%2730%27/%3E";
      await mount(
        page,
        {
          title: "T",
          href: "#card-target",
          clickable: "",
          image,
          alt: "x",
          "media-position": position,
        },
        '<met-card-section><p id="text">Plain words here</p><p><a id="inner" href="#inner-target">inner</a></p></met-card-section>',
      );
      await page.waitForFunction(() =>
        document.querySelector("#c")?.hasAttribute("data-clickable"),
      );
      await page.locator("#text").scrollIntoViewIfNeeded();
      const text = await page.locator("#text").boundingBox();
      if (!text) throw new Error("no #text box");
      await page.mouse.click(text.x + 4, text.y + text.height / 2);
      await expect(page).toHaveURL(/#card-target$/);
      await page.click("#inner");
      await expect(page).toHaveURL(/#inner-target$/);
    });
  }

  test("clickable: keyboard focus rings the whole card", async ({ page }) => {
    await mount(page, { title: "T", href: "#x", clickable: "" });
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => {
      const card = document.querySelector("#c") as HTMLElement;
      const link = card.shadowRoot?.querySelector("a") as HTMLElement;
      const after = getComputedStyle(link, "::after");
      return {
        focused: card.shadowRoot?.activeElement === link,
        style: after.outlineStyle,
        linkStyle: getComputedStyle(link).outlineStyle,
      };
    });
    expect(ring).toEqual({ focused: true, style: "solid", linkStyle: "none" });
  });

  test("clickable needs a link that renders: href without a title or alt is inert", async ({
    page,
  }) => {
    await mount(page, { href: "/x", clickable: "" });
    const has = await page.evaluate(() =>
      document.querySelector("#c")?.hasAttribute("data-clickable"),
    );
    expect(has).toBe(false);
  });

  test("clickable without a safe href is inert", async ({ page }) => {
    await mount(page, {
      title: "T",
      clickable: "",
      href: "javascript:alert(1)",
    });
    const has = await page.evaluate(() =>
      document.querySelector("#c")?.hasAttribute("data-clickable"),
    );
    expect(has).toBe(false);
  });

  test("preset applies its bundle and explicit props win", async ({ page }) => {
    await mount(page, { title: "T", preset: "project", href: "/x" });
    expect(await style(page, "box-shadow")).not.toBe("none");
    expect(
      await page.evaluate(() =>
        document.querySelector("#c")?.hasAttribute("data-clickable"),
      ),
    ).toBe(true);
    await page.evaluate(() =>
      document.querySelector("#c")?.setAttribute("appearance", "outlined"),
    );
    // box-shadow transitions on the host; let it settle.
    await page.waitForTimeout(500);
    expect(await style(page, "box-shadow")).toBe("none");
  });

  test("preset media at overlay and publication are stretch cards", async ({
    page,
  }) => {
    await mount(page, { title: "T", preset: "publication" });
    expect(
      await page.evaluate(() =>
        document.querySelector("#c")?.hasAttribute("data-stretch"),
      ),
    ).toBe(true);
  });

  test("badge floats over the card without taking layout space", async ({
    page,
  }) => {
    await mount(page, { title: "T" });
    const before = await page.evaluate(
      () =>
        (document.querySelector("#c") as HTMLElement).getBoundingClientRect()
          .height,
    );
    await page.evaluate(() =>
      document.querySelector("#c")?.setAttribute("badge", "New"),
    );
    await page.waitForTimeout(80);
    const r = await page.evaluate(() => {
      const c = document.querySelector("#c") as HTMLElement;
      const b = c.shadowRoot?.querySelector(".met-card__badge") as HTMLElement;
      const br = b.getBoundingClientRect();
      const cr = c.getBoundingClientRect();
      return {
        h: cr.height,
        text: b.textContent,
        inside: br.left >= cr.left && br.top >= cr.top,
      };
    });
    expect(r.text).toBe("New");
    expect(r.inside).toBe(true);
    expect(r.h).toBe(before);
  });
});
