import { expect, test } from "@playwright/test";

// Real-browser coverage for design.md's Custom Element upgrade-order
// independence requirement (architecture overhaul: a durable,
// element-keyed descriptor store in shared/figureDescriptor.ts, replacing
// an events-only design that could permanently miss a child's state if
// its parent FigureGrid started listening after the child's one
// met-figure-state-change event had already fired and gone unheard).
// jsdom (useFigureChildren.test.ts, FigureGrid.test.tsx) already proves
// the mechanism itself is correct; this file proves it holds up against
// the real thing that mechanism exists for - genuinely independent,
// lazily-loaded Custom Element module chunks resolving in whichever
// order the browser's own module loader/network happens to produce, not
// a jsdom test manually dispatching events in a chosen order.
const RED_SVG =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27200%27 height=%27200%27%3E%3Crect width=%27200%27 height=%27200%27 fill=%27%23e83e3e%27/%3E%3C/svg%3E";

test.describe("Custom Element upgrade-order independence (slotted FigureGrid composition)", () => {
  test("child-first: a Figure that upgrades and reports its state BEFORE its parent FigureGrid exists is still discovered correctly", async ({
    page,
  }) => {
    await page.goto("/figure-grid-slotted.html");

    // The child Figure is inserted and fully upgrades on its own,
    // standalone, before any FigureGrid exists on the page at all - its
    // own met-figure-state-change event, if anyone were listening (no
    // one is yet), would already have fired and be long gone by the time
    // the grid shows up below.
    await page.evaluate((src) => {
      const fig = document.createElement("met-figure");
      fig.setAttribute("src", src);
      fig.setAttribute("alt", "Child-first figure");
      document.querySelector("#host")?.appendChild(fig);
    }, RED_SVG);
    await page.waitForFunction(
      () => customElements.get("met-figure") !== undefined,
    );
    // Confirms the child has genuinely rendered on its own (a real
    // shadow-DOM img), not just that its constructor ran.
    await expect(page.locator("met-figure img")).toHaveCount(1);

    // Only now does the FigureGrid appear, wrapping the already-upgraded
    // child by moving it into a brand-new <met-figure-grid> element.
    await page.evaluate(() => {
      const fig = document.querySelector("met-figure") as HTMLElement;
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("lightbox", "true");
      grid.appendChild(fig);
      document.querySelector("#host")?.appendChild(grid);
    });
    await page.waitForFunction(
      () => customElements.get("met-figure-grid") !== undefined,
    );

    // The real proof: clicking the child's own trigger opens the GRID's
    // shared gallery (a real met-figure-grid-open event, at index 0) -
    // only possible if the grid actually discovered this child's
    // descriptor despite having connected after the child's one state-
    // change event already happened.
    const openEvents: number[] = [];
    await page.exposeFunction("__recordOpen", (index: number) => {
      openEvents.push(index);
    });
    await page.evaluate(() => {
      document
        .querySelector("met-figure-grid")
        ?.addEventListener("met-figure-grid-open", (e) => {
          (
            window as unknown as { __recordOpen: (i: number) => void }
          ).__recordOpen((e as CustomEvent<{ index: number }>).detail.index);
        });
    });
    await page.locator("met-figure-grid button").click();
    await expect.poll(() => openEvents).toEqual([0]);
  });

  test("parent-first: a FigureGrid that upgrades with no children yet still discovers a Figure added to it later", async ({
    page,
  }) => {
    await page.goto("/figure-grid-slotted.html");

    // The grid upgrades completely on its own first, with no children at
    // all - its first real render is the "no images provided" error
    // state (design.md's own documented reason useFigureChildren.ts uses
    // useLayoutEffect, not useEffect).
    await page.evaluate(() => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("lightbox", "true");
      document.querySelector("#host")?.appendChild(grid);
    });
    await page.waitForFunction(
      () => customElements.get("met-figure-grid") !== undefined,
    );
    await expect(
      page.locator("met-figure-grid .met-figure-grid__error"),
    ).toBeVisible();

    // Only now does a Figure child get added, into the already-upgraded grid.
    await page.evaluate((src) => {
      const fig = document.createElement("met-figure");
      fig.setAttribute("src", src);
      fig.setAttribute("alt", "Parent-first figure");
      document.querySelector("met-figure-grid")?.appendChild(fig);
    }, RED_SVG);
    await page.waitForFunction(
      () => customElements.get("met-figure") !== undefined,
    );

    // The error state is gone, replaced by the real slotted child -
    // useFigureChildren's MutationObserver picked up the new child and
    // FigureGrid re-rendered its real markup.
    await expect(
      page.locator("met-figure-grid .met-figure-grid__error"),
    ).toHaveCount(0);
    await expect(page.locator("met-figure img")).toHaveCount(1);

    const openEvents: number[] = [];
    await page.exposeFunction("__recordOpenPF", (index: number) => {
      openEvents.push(index);
    });
    await page.evaluate(() => {
      document
        .querySelector("met-figure-grid")
        ?.addEventListener("met-figure-grid-open", (e) => {
          (
            window as unknown as { __recordOpenPF: (i: number) => void }
          ).__recordOpenPF((e as CustomEvent<{ index: number }>).detail.index);
        });
    });
    await page.locator("met-figure-grid button").click();
    await expect.poll(() => openEvents).toEqual([0]);
  });

  test("concurrent: both FigureGrid and its Figure children are present from the start and still compose correctly", async ({
    page,
  }) => {
    await page.goto("/figure-grid-slotted.html");

    await page.evaluate((src) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("lightbox", "true");
      for (let i = 0; i < 2; i++) {
        const fig = document.createElement("met-figure");
        fig.setAttribute("src", src);
        fig.setAttribute("alt", `Concurrent figure ${i}`);
        grid.appendChild(fig);
      }
      document.querySelector("#host")?.appendChild(grid);
    }, RED_SVG);

    await page.waitForFunction(
      () =>
        customElements.get("met-figure") !== undefined &&
        customElements.get("met-figure-grid") !== undefined,
    );
    await expect(page.locator("met-figure")).toHaveCount(2);
    await expect(page.locator("met-figure img")).toHaveCount(2);

    const openEvents: number[] = [];
    await page.exposeFunction("__recordOpenC", (index: number) => {
      openEvents.push(index);
    });
    await page.evaluate(() => {
      document
        .querySelector("met-figure-grid")
        ?.addEventListener("met-figure-grid-open", (e) => {
          (
            window as unknown as { __recordOpenC: (i: number) => void }
          ).__recordOpenC((e as CustomEvent<{ index: number }>).detail.index);
        });
    });
    await page.locator("met-figure-grid button").nth(1).click();
    await expect.poll(() => openEvents).toEqual([1]);
  });

  test("slot cleanup: removing a Figure from its FigureGrid restores it to a fully standalone, working element", async ({
    page,
  }) => {
    await page.goto("/figure-grid-slotted.html");

    await page.evaluate((src) => {
      const grid = document.createElement("met-figure-grid");
      grid.setAttribute("lightbox", "true");
      const fig = document.createElement("met-figure");
      fig.setAttribute("src", src);
      fig.setAttribute("alt", "Removable figure");
      grid.appendChild(fig);
      document.querySelector("#host")?.appendChild(grid);
    }, RED_SVG);
    await page.waitForFunction(
      () =>
        customElements.get("met-figure") !== undefined &&
        customElements.get("met-figure-grid") !== undefined,
    );
    await expect(page.locator("met-figure img")).toHaveCount(1);
    // While owned by the grid, the child carries FigureGrid's own
    // private slot attribute, not left unset.
    const slotWhileOwned = await page
      .locator("met-figure")
      .getAttribute("slot");
    expect(slotWhileOwned).not.toBeNull();

    await page.evaluate(() => {
      const fig = document.querySelector("met-figure") as HTMLElement;
      fig.remove();
      document.querySelector("#host")?.appendChild(fig);
    });

    // Removed from the grid, appended directly back onto the page - the
    // slot attribute FigureGrid privately assigned must be gone (this
    // Figure never authored one itself), and the Figure keeps rendering
    // correctly as a fully standalone instance (unmoved/unmounted by the
    // reparenting).
    await expect(page.locator("met-figure")).not.toHaveAttribute("slot", /.+/);
    await expect(page.locator("met-figure img")).toHaveCount(1);
  });
});
