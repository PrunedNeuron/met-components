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
    const slide = el.querySelectorAll("met-slide")[1];
    if (!slide) throw new Error("Missing math slide");
    const mark = () => performance.mark("math-presented");
    if (el.getAttribute("data-mode") === "fade") {
      const observer = new MutationObserver(() => {
        if (slide.hasAttribute("data-active")) {
          mark();
          observer.disconnect();
        }
      });
      observer.observe(slide, { attributeFilter: ["data-active"] });
    } else {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            if (entry.intersectionRatio >= 0.5) {
              performance.mark("math-presented", { startTime: entry.time });
              observer.disconnect();
            }
        },
        { root: slide.parentElement, threshold: 0.5 },
      );
      observer.observe(slide);
    }
    el.setAttribute("autoplay-delay", "1000");
    el.setAttribute("autoplay", "true");
  });
  await expect(page.locator("#slides met-slide").nth(1)).toHaveAttribute(
    "data-active",
    "",
  );
  await expect(page.locator("#slides mjx-container")).toHaveCount(1);
  const timing = await page.evaluate((files) => {
    const first = performance
      .getEntriesByType("resource")
      .find((entry) => files.some((file) => entry.name.endsWith(`/${file}`)));
    return {
      start: first?.startTime,
      presented: performance.getEntriesByName("math-presented")[0]?.startTime,
    };
  }, mathAssets);
  expect(timing.start).toBeGreaterThanOrEqual(timing.presented ?? Infinity);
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
  await expect(preview.locator(".met-math__visual").last()).toHaveJSProperty(
    "scrollLeft",
    0,
  );
  expect(
    await preview
      .locator(".met-math__visual")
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
 <met-figure id="plot" title="Result $T$" src="/samples/radar-1.svg"><span slot="caption">Body <code>$code$</code> <met-math tex="a+b"></met-math></span></met-figure>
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

test("late table edits respect opt-outs, links and split text", async ({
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
  await page.goto("/math-demand.html", { waitUntil: "networkidle" });
  const requested = page.waitForRequest("**/chunks/engine-*.js");
  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      "afterbegin",
      `<met-table id="live"><table><tbody><tr>
     <td id="opt">$z$</td><td id="edit">$a$</td>
     <td id="split">$x<wbr>+y</td><td><a href="#live">$b$</a></td>
     </tr></tbody></table></met-table>`,
    ),
  );
  await requested;
  await page.evaluate(() => {
    document.querySelector("#opt")?.setAttribute("data-no-math", "");
    document.querySelector("#edit")?.setAttribute("contenteditable", "true");
  });
  release();
  await expect(
    page.locator('#live a[href="#live"] mjx-container'),
  ).toHaveAttribute("data-tex", "$b$");
  await expect(page.locator("#opt, #edit")).toHaveText(["$z$", "$a$"]);
  await page.locator("#split").evaluate((cell) => cell.append("$"));
  await expect(page.locator("#split mjx-container")).toHaveAttribute(
    "data-tex",
    "$x+y$",
  );
  await page
    .locator("#opt")
    .evaluate((cell) => cell.removeAttribute("data-no-math"));
  await expect(page.locator("#opt mjx-container")).toHaveAttribute(
    "data-tex",
    "$z$",
  );
});

test("figure preview preserves literal code and TeX inequalities", async ({
  page,
}) => {
  const requests = recordRequests(page);
  await page.goto("/math-demand.html", { waitUntil: "networkidle" });
  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<met-xref id="see" target="fig" text="Figure"></met-xref>',
    ),
  );
  await page.locator("#see .met-scholar-link").focus();
  const card = page.locator("#see .met-scholar-preview");
  await expect(card).toContainText("$ignore$");
  await page.waitForLoadState("networkidle");
  expect(requests.filter(mathRequest)).toEqual([]);
  await page
    .locator("#fig")
    .evaluate((el) =>
      el.setAttribute(
        "caption",
        "<code>$ignore$</code> <span data-no-math>$literal$</span> $x<y$ and text",
      ),
    );
  for (const surface of [page.locator("#fig"), card]) {
    await expect(surface.locator("mjx-container")).toHaveCount(1);
    await expect(surface.locator("mjx-math")).toHaveAttribute(
      "data-latex",
      "x<y",
    );
  }
  await expect(card).toContainText("and text");
});

test("inline expressions keep sentence periods on their line", async ({
  page,
}) => {
  await page.goto("/math-demand.html");
  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<div id="standalone">Result <met-math tex="x+y"></met-math>.</div><met-table><table><tbody><tr><td><div id="rich">Result $x+y$.</div></td></tr></tbody></table></met-table>',
    ),
  );
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<met-cite id="period-cite" ref="period-ref" text="Result"></met-cite><met-reference id="period-ref" content-source="manual" authors="Example, A." year="2025" extract="off" publication-title="Result $x+y$.">Entry</met-reference>',
    );
    document
      .querySelector("#period-ref")
      ?.setAttribute("container-title", "Flux \\[a  % comment\n + b\\]");
  });
  await page.locator("#period-cite .met-scholar-link").focus();
  await expect(
    page.locator("#period-cite .met-scholar-preview__publication mjx-math"),
  ).toHaveAttribute("data-latex", /comment\s*\n\s*\+ b/);
  for (const id of [
    "#standalone",
    "#rich",
    "#period-cite .met-scholar-preview__title",
  ]) {
    const line = page.locator(id);
    await expect(line.locator("mjx-container")).toBeVisible();
    expect(
      await line.evaluate(async (el) => {
        await document.fonts.ready;
        el.style.cssText =
          "font:20px monospace;line-height:40px;width:max-content;white-space:normal";
        const math = el.querySelector("met-math,mjx-container");
        const period = document.createRange();
        if (!math || !el.lastChild || el.lastChild.textContent !== ".")
          return false;
        period.selectNodeContents(el.lastChild);
        const width = el.getBoundingClientRect().width;
        for (let i = 1; i <= 16; i++) {
          el.style.width = `${width - i}px`;
          const r = period.getBoundingClientRect();
          const m = math.getBoundingClientRect();
          if (
            r.top >= m.bottom ||
            r.bottom <= m.top ||
            el.scrollWidth > el.clientWidth + 1
          )
            return false;
        }
        return true;
      }),
      id,
    ).toBe(true);
  }
});

test("a glyph outside the font's base set is fetched and typeset", async ({
  page,
}) => {
  const urls = recordRequests(page);
  const warnings: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "warning") warnings.push(message.text());
  });
  await page.goto("/math.html");
  await page.evaluate(() => {
    const math = document.createElement("met-math");
    math.id = "cyrillic";
    math.setAttribute("tex", "\\text{Ж}");
    document.querySelector("main, body")?.append(math);
  });
  await expect
    .poll(() =>
      page
        .locator("met-math#cyrillic")
        .evaluate((el) =>
          Array.from(
            el.shadowRoot?.querySelectorAll("mjx-c") ?? [],
            (c) => c.className,
          ).join(" "),
        ),
    )
    .toMatch(/mjx-c416/);
  expect(urls.some((url) => url.endsWith("/dynamic/cyrillic.js"))).toBe(true);
  expect(warnings.filter((text) => text.includes("Can't load"))).toEqual([]);
});
