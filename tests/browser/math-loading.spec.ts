import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const { mathFont } = JSON.parse(
  readFileSync("src/shared/generated-config.json", "utf8"),
) as { mathFont: string };

// What a page downloads for math: nothing at all without math, and with
// math only the configured font (never the other two MathJax fonts, never
// mhchem's fonts unless \ce/\pu is used).

const mathAssets: string[] = JSON.parse(
  readFileSync("dokuwiki-plugin/metcomponents/dist/asset-map.json", "utf8"),
).mathAssets;
const mathRequest = (url: string) =>
  url.includes("/mathjax-fonts/") ||
  mathAssets.some((file) => new URL(url).pathname.endsWith(`/${file}`));

function recordRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  return urls;
}

for (const fixture of ["slider", "tabs", "table", "text"]) {
  test(`${fixture}.html (no math) loads no math engine or font`, async ({
    page,
  }) => {
    const urls = recordRequests(page);
    await page.goto(`/${fixture}.html`);
    await page.waitForLoadState("networkidle");
    expect(urls.filter(mathRequest)).toEqual([]);
  });
}

test("a math page loads only the configured font, and no mhchem font", async ({
  page,
}) => {
  const urls = recordRequests(page);
  await page.goto("/math.html");
  await expect
    .poll(
      async () =>
        await page
          .locator("met-math#inline")
          .evaluate(
            (el) => el.shadowRoot?.querySelector("mjx-container") !== null,
          ),
    )
    .toBe(true);
  await page.waitForLoadState("networkidle");

  const fonts = urls.filter((url) => url.includes("/mathjax-fonts/"));
  expect(fonts.length).toBeGreaterThan(0);
  for (const url of fonts) {
    expect(url).toContain(`/mathjax-fonts/${mathFont}/`);
  }
  expect(urls.some((url) => /mhchem/.test(url))).toBe(false);
});

test("inactive math stays deferred across slider navigation and replacement", async ({
  page,
}) => {
  const urls = recordRequests(page);
  await page.goto("/math-demand.html", { waitUntil: "networkidle" });
  const slider = page.locator("#slides");
  await expect(slider).toHaveAttribute("data-ready", "");
  await expect(slider.locator(".met-slide__text a")).toHaveCount(1);
  expect(urls.filter(mathRequest)).toEqual([]);
  const go = (index: number) =>
    slider.evaluate(
      (el, i) => (el as HTMLElement & { goTo(index: number): void }).goTo(i),
      index,
    );
  await go(1);
  await expect(slider.locator("mjx-container")).toHaveAttribute(
    "data-tex",
    "$x^2$",
  );
  await go(0);
  await go(1);
  await slider.evaluate((el) => {
    const slide = el.querySelectorAll("met-slide")[1];
    if (!slide) throw new Error("Missing slide");
    const fresh = document.createElement("met-slide");
    fresh.setAttribute("caption", "Replacement $y$");
    slide.replaceWith(fresh);
    el.remove();
    document.body.prepend(el);
  });
  await go(1);
  await expect(slider.locator("mjx-container")).toHaveAttribute(
    "data-tex",
    "$y$",
  );
  await slider
    .locator("met-slide")
    .nth(1)
    .evaluate((n) => n.setAttribute("caption", "Updated $q$"));
  await expect(slider.locator("mjx-container")).toHaveAttribute(
    "data-tex",
    "$q$",
  );
  await page
    .locator("#prose")
    .evaluate((el) => el.insertAdjacentHTML("beforeend", "<b>$p$</b>"));
  await expect(page.locator("#prose met-math mjx-container")).toHaveCount(1);
  const scripts = urls.filter((url) => mathRequest(url) && url.endsWith(".js"));
  expect(new Set(scripts).size).toBe(scripts.length);
});

test("lightbox-only math starts when opened", async ({ page }) => {
  const urls = recordRequests(page);
  await page.goto("/math-demand.html", { waitUntil: "networkidle" });
  const image = page.locator("#fig img").first();
  await expect(image).toBeVisible();
  expect(urls.filter(mathRequest)).toEqual([]);
  await image.click();
  await expect(page.locator("dialog mjx-container")).toHaveAttribute(
    "data-tex",
    "$z$",
  );
});

test("a second presented card typesets immediately", async ({ page }) => {
  await page.route("**/math-demand.html", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()).replace(
        'style="max-width:640px"',
        'variant="cards" per-view="2"',
      ),
    });
  });
  await page.goto("/math-demand.html");
  await expect(page.locator("#slides mjx-container")).toHaveCount(1);
});

test("autoplay first requests math when it presents the mathematical slide", async ({
  page,
}) => {
  const urls = recordRequests(page);
  await page.goto("/math-demand.html", { waitUntil: "networkidle" });
  expect(urls.filter(mathRequest)).toEqual([]);
  await page.locator("#slides").evaluate((el) => {
    el.setAttribute("autoplay-delay", "1000");
    el.setAttribute("autoplay", "true");
  });
  await expect(page.locator("#slides met-slide").nth(1)).toHaveAttribute(
    "data-active",
    "",
  );
  await expect(page.locator("#slides mjx-container")).toHaveCount(1);
});

test("only an open mathematical preview loads math and reuses its output", async ({
  page,
}) => {
  const urls = recordRequests(page);
  await page.goto("/scholar-math.html", { waitUntil: "networkidle" });
  await page.locator("#plain a").first().hover();
  await expect(page.locator("#plain .met-scholar-preview")).toBeVisible();
  expect(urls.filter(mathRequest)).toEqual([]);
  const trigger = page.locator("#math .met-scholar-link");
  await trigger.hover();
  const preview = page.locator("#math .met-scholar-preview");
  await expect(preview.locator("mjx-container")).toHaveCount(2);
  await expect(preview.locator(".met-math__mml math")).toHaveCount(2);
  await expect(preview.locator(".met-math").last()).toHaveJSProperty(
    "scrollLeft",
    0,
  );
  expect(
    await preview
      .locator(".met-math")
      .last()
      .evaluate((n) => n.scrollWidth > n.clientWidth),
  ).toBe(true);
  expect(
    await preview.evaluate(
      (n) =>
        n.scrollWidth <= n.clientWidth &&
        n.getBoundingClientRect().bottom <= innerHeight,
    ),
  ).toBe(true);
  await preview
    .locator("mjx-container")
    .first()
    .evaluate((n) => n.setAttribute("data-reused", ""));
  await page.keyboard.press("Escape");
  await expect(preview).toHaveAttribute("aria-hidden", "true");
  await trigger.focus();
  await expect(preview).toHaveAttribute("aria-hidden", "false");
  await expect(preview.locator("[data-reused]")).toHaveCount(1);
});

test("figure and manual previews preserve source and leave page labels intact", async ({
  page,
}) => {
  await page.goto("/math-numbering.html");
  const label = page.locator("#energy-host");
  await expect(label).toHaveAttribute("data-equation-number", /\d/);
  const number = await label.getAttribute("data-equation-number");
  if (!number) throw new Error("Missing equation number");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "afterbegin",
      `
 <met-xref id="fig-ref" target="plot" text="Figure"></met-xref>
 <met-cite id="manual" ref="entry" text="Manual"></met-cite>
 <met-reference id="entry" content-source="manual" extract="off">Flux <met-math tex="F_0"></met-math></met-reference>
 <met-figure id="plot" title="Result $T$" src="/samples/radar-1.svg"><span slot="caption">Body <met-math tex="a+b"></met-math></span></met-figure>
 `,
    );
  });
  for (const [id, count] of [
    ["manual", 1],
    ["fig-ref", 2],
  ] as const) {
    const trigger = page.locator(`#${id} .met-scholar-link`);
    await trigger.hover();
    await expect(
      page.locator(`#${id} .met-scholar-preview mjx-container`),
    ).toHaveCount(count);
    await page.keyboard.press("Escape");
  }
  await page
    .locator("#plot")
    .evaluate((e) =>
      e.setAttribute("title", String.raw`Result $$x\label{energy}$$`),
    );
  await page.locator("#fig-ref .met-scholar-link").focus();
  await expect(
    page.locator("#fig-ref .met-scholar-preview [data-tex]").first(),
  ).toHaveAttribute("data-tex", /label/);
  await expect(label).toHaveAttribute("data-equation-number", number);
  await expect(page.locator("#xref .met-scholar-link")).toContainText(number);
});

test("late preview conversions cannot overwrite updated metadata", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requested = page.waitForRequest("**/chunks/engine-*.js");
  await page.route("**/chunks/engine-*.js", async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto("/scholar-math.html");
  const trigger = page.locator("#math .met-scholar-link");
  const card = page.locator("#math .met-scholar-preview");
  await trigger.hover();
  await requested;
  await page.keyboard.press("Escape");
  await page
    .locator("#ref-math")
    .evaluate((el) => el.setAttribute("publication-title", "Updated $p$"));
  await expect(card).toContainText("Updated");
  release();
  await trigger.focus();
  await expect(
    card.locator(".met-scholar-preview__title mjx-math"),
  ).toHaveAttribute("data-latex", "p");
  await expect(card.locator("mjx-container")).toHaveCount(2);
});

test("mixed table math skips opt-outs, preserves split sources and handles inserted content", async ({
  page,
}) => {
  await page.goto("/math-demand.html");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "afterbegin",
      `<met-table id="mixed"><table><tbody><tr>
      <td>$left</td><td>right$</td>
      <td><span data-no-math>$excluded$</span><code>$code$</code> $x<wbr>+y$ then $5 and $10</td>
      <td id="later">Plain</td>
    </tr></tbody></table></met-table>`,
    );
  });
  const rendered = page.locator("#mixed mjx-container");
  await expect(rendered).toHaveAttribute("data-tex", "$x+y$");
  await page
    .locator("#later")
    .evaluate((el) => el.insertAdjacentHTML("beforeend", "<b>$z$</b>"));
  await expect(rendered).toHaveCount(2);
  await expect(rendered.last()).toHaveAttribute("data-tex", "$z$");
  await expect(page.locator("#mixed code")).toHaveText("$code$");
});

test("in-place caption edits invalidate deferred, pending and completed math", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/chunks/engine-*.js", async (route) => {
    await gate;
    await route.continue();
  });
  const urls = recordRequests(page);
  await page.goto("/math-demand.html", { waitUntil: "networkidle" });
  const slider = page.locator("#slides");
  const captions = slider.locator(".met-slide__text");
  const later = captions.nth(2);
  await later.evaluate((el) => {
    el.textContent = "Deferred $a$";
  });
  await expect(later).toHaveAttribute("data-met-enhanced", "");
  expect(urls.filter(mathRequest)).toEqual([]);
  const requested = page.waitForRequest("**/chunks/engine-*.js");
  await slider.evaluate((el) =>
    (el as HTMLElement & { goTo(index: number): void }).goTo(2),
  );
  await requested;
  await later.evaluate((el) => {
    el.innerHTML = "<b>Changed $b$</b>";
  });
  release();
  await expect(later.locator("mjx-container")).toHaveAttribute(
    "data-tex",
    "$b$",
  );
  await later.evaluate((el) => {
    el.textContent = "Again $c$";
  });
  await expect(later.locator("mjx-container")).toHaveAttribute(
    "data-tex",
    "$c$",
  );
  await later.evaluate((el) => {
    el.textContent = "Plain";
  });
  await later.evaluate((el) => {
    if (el.firstChild) el.firstChild.nodeValue = "Updated $d$";
  });
  await expect(later.locator("mjx-container")).toHaveAttribute(
    "data-tex",
    "$d$",
  );
});
