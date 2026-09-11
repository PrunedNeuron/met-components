import { expect, test } from "@playwright/test";

// Confirms `srcset`/`sizes` actually reach the real rendered <img> inside
// the Shadow DOM - the one thing a unit test re-importing Figure.tsx
// can't fully distinguish from "the prop was accepted" (jsdom does parse
// srcset, but this is cheap to verify for real too, and it's the one part
// of this feature that also has a PHP-layer counterpart -
// dokuwiki-plugin/metcomponents/test-syntax.php's own srcset URL-allowlist
// tests cover that half).
test("passes srcset/sizes through to the on-page thumbnail <img>", async ({
  page,
}) => {
  await page.goto("/figure.html");

  const img = page.locator("met-figure img");
  await expect(img).toHaveAttribute("srcset", /400w/);
  await expect(img).toHaveAttribute("sizes", "400px");
});
