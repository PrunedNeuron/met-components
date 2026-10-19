import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildAssetMap,
  contentVersion,
  entryChunksByTag,
} from "./generate-asset-map.mjs";

/** @type {string[]} */
const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

/**
 * A dist/ shaped like the real build's output.
 * @param {Record<string, string>} files
 */
function dist(files) {
  const dir = mkdtempSync(join(tmpdir(), "asset-map-"));
  dirs.push(dir);
  mkdirSync(join(dir, "chunks"));
  for (const [path, content] of Object.entries(files)) {
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

const ENTRY = `import{t as e}from"./chunks/preload-helper-AAAA.js";const l={"./entries/met-tabs.ts":()=>e(()=>import(\`./chunks/met-tabs-B_x-1.js\`),__vite__mapDeps([0,1]),import.meta.url),"./entries/met-figure.ts":()=>e(()=>import(\`./chunks/met-figure-C2.js\`),__vite__mapDeps([2,1]),import.meta.url)};`;

describe("asset map", () => {
  it("reads each tag's chunk from the loader's compiled map, hashes included", () => {
    expect([...entryChunksByTag(ENTRY)]).toEqual([
      ["met-tabs", "met-tabs-B_x-1.js"],
      ["met-figure", "met-figure-C2.js"],
    ]);
  });

  it("lists each tag's chunk and its static imports transitively, once each, and hashes the linked files", () => {
    const dir = dist({
      "met-components.js": ENTRY,
      "met-components.css": "a{}",
      "chunks/preload-helper-AAAA.js": "export const t=1;",
      "chunks/met-tabs-B_x-1.js": `import"./react-R.js";import{a}from"./shared-S.js";import("./lazy-L.js");`,
      "chunks/met-figure-C2.js": `import"./shared-S.js";`,
      "chunks/react-R.js": "",
      "chunks/shared-S.js": `import"./react-R.js";`,
    });
    expect(buildAssetMap(dir)).toEqual({
      versions: {
        "met-components.js": contentVersion(ENTRY),
        "met-components.css": contentVersion("a{}"),
      },
      entryImports: ["chunks/preload-helper-AAAA.js"],
      tags: {
        "met-figure": [
          "chunks/met-figure-C2.js",
          "chunks/shared-S.js",
          "chunks/react-R.js",
        ],
        "met-tabs": [
          "chunks/met-tabs-B_x-1.js",
          "chunks/react-R.js",
          "chunks/shared-S.js",
        ],
      },
    });
  });

  it("fails rather than describe a file the build did not produce", () => {
    const dir = dist({
      "met-components.js": ENTRY,
      "met-components.css": "",
      "chunks/preload-helper-AAAA.js": "",
      "chunks/met-tabs-B_x-1.js": `import"./pruned-P.js";`,
      "chunks/met-figure-C2.js": "",
    });
    expect(() => buildAssetMap(dir)).toThrow(/chunks\/pruned-P\.js/);
  });

  it("changes a version exactly when the content changes", () => {
    expect(contentVersion("a")).toBe(contentVersion("a"));
    expect(contentVersion("a")).not.toBe(contentVersion("b"));
    expect(contentVersion("a")).toMatch(/^[0-9a-f]{12}$/);
  });
});
