import { describe, expect, it, vi } from "vitest";
import {
  DEFERRED_CHUNK,
  EAGER_FIRST_RENDER_LIMIT,
  flushFirstRenderBatch,
  isNearViewport,
} from "./defineMetElement";

/** A host stand-in at `top` px (laid out) or with no boxes at all. */
const host = (top: number | "hidden"): Element =>
  ({
    getClientRects: () => (top === "hidden" ? [] : [{}]),
    getBoundingClientRect: () =>
      top === "hidden" ? { top: 0, bottom: 0 } : { top, bottom: top + 100 },
  }) as unknown as Element;

describe("isNearViewport", () => {
  it("treats an element without boxes as far, even at 0,0", () => {
    expect(isNearViewport(host("hidden"))).toBe(false);
  });
  it("counts one screen above to two below as near", () => {
    const h = window.innerHeight;
    expect(isNearViewport(host(0))).toBe(true);
    expect(isNearViewport(host(h * 1.5))).toBe(true);
    expect(isNearViewport(host(h * 3))).toBe(false);
    expect(isNearViewport(host(-h * 3))).toBe(false);
  });
});

describe("flushFirstRenderBatch", () => {
  const batchOf = (tops: (number | "hidden")[], log: string[]) =>
    tops.map((top, i) => ({ run: () => log.push(`r${i}`), host: host(top) }));

  it("renders a small batch in one commit, whatever the position", async () => {
    const log: string[] = [];
    const flush = vi.fn((runs: (() => void)[]) => {
      for (const r of runs) r();
    });
    await flushFirstRenderBatch(
      batchOf(Array(EAGER_FIRST_RENDER_LIMIT).fill(99999), log),
      flush,
    );
    expect(flush).toHaveBeenCalledTimes(1);
    expect(log).toHaveLength(EAGER_FIRST_RENDER_LIMIT);
  });

  it("renders near elements first in one commit, then the rest in chunks", async () => {
    const log: string[] = [];
    const commits: number[] = [];
    const tops: (number | "hidden")[] = [
      ...Array(30).fill(99999),
      0,
      "hidden",
      10,
    ];
    await flushFirstRenderBatch(batchOf(tops, log), (runs) => {
      commits.push(runs.length);
      for (const r of runs) r();
    });
    expect(log.slice(0, 2)).toEqual(["r30", "r32"]);
    expect(log).toHaveLength(tops.length);
    expect(commits[0]).toBe(2);
    expect(commits.slice(1).every((n) => n <= DEFERRED_CHUNK)).toBe(true);
    expect(commits.slice(1).reduce((a, b) => a + b, 0)).toBe(31);
  });

  it("yields between chunks: the first commit happens before the rest", async () => {
    const log: string[] = [];
    const done = flushFirstRenderBatch(
      batchOf([0, ...Array(40).fill(99999)], log),
      (runs) => {
        for (const r of runs) r();
      },
    );
    expect(log).toEqual(["r0"]);
    await done;
    expect(log).toHaveLength(41);
  });
});
