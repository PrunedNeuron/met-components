import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import viteConfig, { resolveFontAsset } from "../vite.config";

describe("dev font middleware path resolution", () => {
  const pkg = mkdtempSync(join(tmpdir(), "font-pkg-"));
  afterAll(() => rmSync(pkg, { recursive: true, force: true }));
  const chtml = join(pkg, "chtml");
  mkdirSync(join(chtml, "woff2"), { recursive: true });
  mkdirSync(join(chtml, "dynamic"), { recursive: true });
  writeFileSync(join(chtml, "woff2", "a.woff2"), "");
  writeFileSync(join(chtml, "dynamic", "latin.js"), "");
  writeFileSync(join(pkg, "chtml.js"), "");
  mkdirSync(join(pkg, "chtml-other"));
  writeFileSync(join(pkg, "chtml-other", "x.woff2"), "");
  const at = (url: string) => resolveFontAsset(chtml, url);

  it("serves woff2 and dynamic glyph modules with their real MIME types", () => {
    expect(at("/src/shared/mathjax-fonts/newcm/woff2/a.woff2?v=1")).toEqual({
      filePath: join(chtml, "woff2", "a.woff2"),
      contentType: "font/woff2",
    });
    expect(at("/src/shared/mathjax-fonts/newcm/dynamic/latin.js")).toEqual({
      filePath: join(chtml, "dynamic", "latin.js"),
      contentType: "text/javascript",
    });
  });

  it("never resolves outside the font's chtml directory", () => {
    for (const url of [
      // A sibling sharing the directory's name prefix.
      "/src/shared/mathjax-fonts/newcm/../chtml.js",
      "/src/shared/mathjax-fonts/newcm/../chtml-other/x.woff2",
      "/src/shared/mathjax-fonts/newcm/%2e%2e/chtml.js",
      "/src/shared/mathjax-fonts/newcm/woff2/..%2f..%2fchtml.js",
      "/src/shared/mathjax-fonts/newcm/../../../../etc/passwd",
    ]) {
      expect(at(url), url).toBeNull();
    }
  });

  it("ignores directories, unknown types, missing files and malformed URLs", () => {
    expect(at("/src/shared/mathjax-fonts/newcm/woff2")).toBeNull();
    expect(
      at("/src/shared/mathjax-fonts/newcm/woff2/missing.woff2"),
    ).toBeNull();
    expect(at("/src/shared/mathjax-fonts/newcm/woff2/a.txt")).toBeNull();
    expect(at("/src/shared/mathjax-fonts/newcm")).toBeNull();
    expect(at("/src/shared/mathjax-fonts/newcm/%E0%A4%A.woff2")).toBeNull();
    expect(at("/src/other/a.woff2")).toBeNull();
  });
});

describe("React mode follows Vite's mode", () => {
  const define = (mode: string) => {
    const config =
      typeof viteConfig === "function"
        ? viteConfig({
            mode,
            command: mode === "production" ? "build" : "serve",
          })
        : viteConfig;
    return (config as { define?: Record<string, string> }).define;
  };

  it("is production for builds and development for the dev server", () => {
    expect(define("production")?.["process.env.NODE_ENV"]).toBe('"production"');
    expect(define("development")?.["process.env.NODE_ENV"]).toBe(
      '"development"',
    );
  });
});
