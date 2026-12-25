import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { MathFont } from "../src/shared/mathConfig";
import { dynamicFontLoader, loadMathFont } from "../src/shared/mathjax/fonts";
import { dynamicFontModule } from "../vite.config";

type DynamicFile = { file: string; setup?: unknown };

/**
 * The glyph files MathJax fetches on demand are written for its combined
 * bundles (a global `MathJax`). Every one of them has to run as the module
 * this project ships, and register its glyphs on the font class - for each
 * font a site can choose, so a MathJax update that changes what they read
 * fails here rather than as a missing glyph on a page.
 */
describe.each<MathFont>(["mathjax-newcm", "mathjax-stix2", "mathjax-fira"])(
  "%s dynamic glyph files",
  (font) => {
    it("all load as modules and register themselves", async () => {
      const { FontClass } = await loadMathFont(font);
      const files = (
        FontClass as unknown as { dynamicFiles: Record<string, DynamicFile> }
      ).dynamicFiles;
      const before = new Map(
        Object.entries(files).map(([name, file]) => [name, file.setup]),
      );
      const dir = resolve(
        dirname(
          fileURLToPath(
            import.meta.resolve(`@mathjax/${font}-font/package.json`),
          ),
        ),
        "chtml/dynamic",
      );
      const load = dynamicFontLoader(font, FontClass);
      const names = readdirSync(dir).map((file) => file.replace(/\.js$/, ""));
      for (const name of names) {
        const source = readFileSync(resolve(dir, `${name}.js`), "utf8");
        await load(
          `data:text/javascript,${encodeURIComponent(dynamicFontModule(source))}`,
        );
      }
      expect(names.length).toBeGreaterThan(10);
      expect(Object.keys(files).sort()).toEqual(names.sort());
      for (const name of names) {
        expect(files[name]?.setup, name).not.toBe(before.get(name));
      }
    });
  },
);
