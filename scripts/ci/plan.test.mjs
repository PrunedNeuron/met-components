import { describe, expect, it } from "vitest";
import { evaluate } from "./gate.mjs";
import {
  decide,
  fingerprint,
  globToRegExp,
  isInput,
  markerName,
  parseTree,
  runMode,
  SUITES,
  trustedMarker,
} from "./plan.mjs";

/** @param {string} path */
const suitesReading = (path) =>
  Object.entries(SUITES)
    .filter(([, suite]) => isInput(suite, path))
    .map(([name]) => name);

describe("globToRegExp", () => {
  it("matches across directories only with **", () => {
    expect(globToRegExp("docs/**").test("docs/a/b.md")).toBe(true);
    expect(globToRegExp("docs/*").test("docs/a/b.md")).toBe(false);
    expect(globToRegExp("**/*.md").test("README.md")).toBe(true);
    expect(globToRegExp("**/*.md").test("a/b/c.md")).toBe(true);
    expect(globToRegExp("**/*.md").test("a/b/c.mdx")).toBe(false);
    expect(globToRegExp("LICENSE").test("x/LICENSE")).toBe(false);
    expect(globToRegExp("a?c").test("abc")).toBe(true);
    expect(globToRegExp("a.c").test("abc")).toBe(false);
  });
});

describe("suite inputs", () => {
  it("prose reaches lint only", () => {
    expect(suitesReading("docs/RELEASING.md")).toEqual(["lint"]);
    expect(suitesReading("README.md")).toEqual(["lint"]);
    expect(suitesReading(".changeset/some-change.md")).toEqual(["lint"]);
    expect(suitesReading("_typos.toml")).toEqual(["lint"]);
  });

  it("plugin PHP reaches the PHP suite and the spell check only", () => {
    expect(
      suitesReading("dokuwiki-plugin/metcomponents/syntax/leaf.php"),
    ).toEqual(["lint", "php"]);
    expect(suitesReading("docker/compose.yaml")).toEqual(["php"]);
  });

  it("component source reaches every executing suite", () => {
    expect(suitesReading("src/components/figure/Figure.tsx")).toEqual([
      "lint",
      "build",
      "unit",
      "php",
      "browser",
    ]);
  });

  it("shared fixtures reach unit, PHP and browser", () => {
    for (const p of [
      "tests/browser/fixtures/table-composed.golden.html",
      "tests/fixtures/docs/inputs.json",
    ]) {
      expect(suitesReading(p)).toEqual(
        expect.arrayContaining(["unit", "php", "browser"]),
      );
    }
  });

  it("test-only files reach their own runner", () => {
    expect(suitesReading("tests/browser/tabs.spec.ts")).toEqual([
      "lint",
      "build",
      "browser",
    ]);
    expect(suitesReading("src/components/tabs/Tabs.test.tsx")).toEqual([
      "lint",
      "build",
      "unit",
    ]);
    expect(suitesReading("tests/storybook/site.spec.ts")).not.toContain("php");
  });

  it("CI definitions and toolchain reach every suite", () => {
    for (const p of [
      ".github/workflows/ci.yml",
      ".github/actions/setup-node-pnpm/action.yml",
      "pnpm-lock.yaml",
      "package.json",
      ".nvmrc",
    ]) {
      expect(suitesReading(p)).toEqual(
        expect.arrayContaining(["build", "unit", "php", "browser"]),
      );
    }
    expect(suitesReading(".github/workflows/ci.yml")).toContain("workflows");
    expect(suitesReading("src/index.ts")).not.toContain("workflows");
    expect(suitesReading(".github/zizmor.yml")).toContain("workflows");
  });

  it("a new top-level file is an input by default", () => {
    expect(suitesReading("something-new.config.ts")).toEqual([
      "lint",
      "build",
      "unit",
      "php",
      "browser",
    ]);
  });

  it("supports re-inclusion", () => {
    /** @type {import("./plan.mjs").Suite} */
    const suite = {
      job: "verify",
      draft: true,
      exclude: ["a/**", "!a/keep/**"],
    };
    expect(isInput(suite, "a/x")).toBe(false);
    expect(isInput(suite, "a/keep/x")).toBe(true);
  });
});

/**
 * @param {Array<[string, string]>} tree
 * @param {string} path
 * @param {string} id
 * @returns {Array<[string, string]>}
 */
const edit = (tree, path, id) => tree.map(([p, v]) => [p, p === path ? id : v]);

describe("fingerprint", () => {
  const tree = parseTree(
    [
      "100644 blob aaa\tsrc/a.ts",
      "100644 blob bbb\tdocs/guide.md",
      "100755 blob ccc\tscripts/x.sh",
    ].join("\0"),
  );

  it("parses ls-tree output", () => {
    expect(tree[0]).toEqual(["src/a.ts", "100644 aaa"]);
  });

  it("ignores files the suite cannot read, and entry order", () => {
    const fp = fingerprint("unit", SUITES.unit, tree);
    const edited = edit(tree, "docs/guide.md", "100644 zzz");
    expect(fingerprint("unit", SUITES.unit, edited)).toBe(fp);
    expect(fingerprint("unit", SUITES.unit, [...tree].reverse())).toBe(fp);
    expect(fingerprint("lint", SUITES.lint, edited)).not.toBe(
      fingerprint("lint", SUITES.lint, tree),
    );
  });

  it("changes with content, file mode and suite", () => {
    const fp = fingerprint("unit", SUITES.unit, tree);
    const content = edit(tree, "src/a.ts", "100644 ddd");
    const mode = edit(tree, "src/a.ts", "100755 aaa");
    expect(fingerprint("unit", SUITES.unit, content)).not.toBe(fp);
    expect(fingerprint("unit", SUITES.unit, mode)).not.toBe(fp);
    expect(fingerprint("build", SUITES.build, tree)).not.toBe(fp);
    expect(markerName("unit", fp)).toMatch(/^ci-pass-unit-[0-9a-f]{64}$/);
  });
});

describe("trustedMarker", () => {
  const repo = 42;
  /** @param {object} [over] */
  const artifact = (over) => ({
    expired: false,
    workflow_run: { id: 7, repository_id: repo, head_repository_id: repo },
    ...over,
  });

  it("accepts this repository's own runs", () => {
    expect(
      trustedMarker({ artifacts: [artifact()] }, repo)?.workflow_run?.id,
    ).toBe(7);
  });

  it("rejects forks, expired markers and other repositories", () => {
    const fork = artifact({
      workflow_run: { id: 8, repository_id: repo, head_repository_id: 99 },
    });
    expect(trustedMarker({ artifacts: [fork] }, repo)).toBeUndefined();
    expect(
      trustedMarker({ artifacts: [artifact({ expired: true })] }, repo),
    ).toBeUndefined();
    expect(trustedMarker({ artifacts: [artifact()] }, 43)).toBeUndefined();
    expect(trustedMarker({}, repo)).toBeUndefined();
  });
});

describe("runMode", () => {
  const base = {
    event: "pull_request",
    refName: "12/merge",
    refType: "branch",
    force: false,
    draft: false,
  };

  it("always runs release candidates in full", () => {
    expect(runMode({ ...base, event: "push", refName: "release/v2.8.0" })).toBe(
      "full",
    );
  });

  it("honours force only on manual dispatch", () => {
    expect(runMode({ ...base, event: "workflow_dispatch", force: true })).toBe(
      "full",
    );
    expect(runMode({ ...base, event: "workflow_dispatch" })).toBe("cached");
  });

  it("recognises drafts, schedules and tags", () => {
    expect(runMode({ ...base, draft: true })).toBe("draft");
    expect(runMode({ ...base, event: "schedule" })).toBe("scheduled");
    expect(
      runMode({ ...base, event: "push", refName: "v2.8.0", refType: "tag" }),
    ).toBe("cached");
    expect(runMode({ ...base, event: "push", refName: "next" })).toBe("cached");
  });
});

describe("decide", () => {
  const fingerprints = Object.fromEntries(
    Object.keys(SUITES).map((n) => [n, `fp-${n}`]),
  );

  it("skips exactly the suites with a pass marker", () => {
    const out = decide({ mode: "cached", fingerprints, markers: { unit: 5 } });
    expect(out.unit).toMatchObject({ run: false, fingerprint: "fp-unit" });
    expect(out.unit.reason).toContain("5");
    expect(out.browser.run).toBe(true);
  });

  it("ignores markers on full runs", () => {
    const out = decide({ mode: "full", fingerprints, markers: { unit: 5 } });
    expect(Object.values(out).every((s) => s.run)).toBe(true);
  });

  it("defers slow suites on drafts, but still uses markers", () => {
    const out = decide({ mode: "draft", fingerprints, markers: { lint: 3 } });
    expect(out.browser).toMatchObject({
      run: false,
      reason: "draft pull request",
    });
    expect(out.php.run).toBe(false);
    expect(out.unit.run).toBe(true);
    expect(out.lint.run).toBe(false);
  });

  it("runs the weekly schedule in full unless next has not moved", () => {
    const fresh = decide({ mode: "scheduled", fingerprints, markers: {} });
    expect(Object.values(fresh).every((s) => s.run)).toBe(true);
    const same = decide({
      mode: "scheduled",
      fingerprints,
      markers: {},
      scheduleUnchangedRun: 9,
    });
    expect(Object.values(same).some((s) => s.run)).toBe(false);
  });
});

describe("gate", () => {
  /** @param {string[]} runs */
  const suites = (runs) =>
    Object.fromEntries(
      Object.keys(SUITES).map((n) => [
        n,
        { run: runs.includes(n), reason: "r", fingerprint: `fp-${n}` },
      ]),
    );
  const ok = { result: "success" };
  const skipped = { result: "skipped" };

  it("passes and marks what ran", () => {
    const out = evaluate(suites(["unit", "browser"]), {
      plan: ok,
      verify: ok,
      browser: ok,
    });
    expect(out.errors).toEqual([]);
    expect(out.marks).toEqual({ unit: "fp-unit", browser: "fp-browser" });
  });

  it("passes a fully cached run with skipped jobs", () => {
    const out = evaluate(suites([]), {
      plan: ok,
      verify: skipped,
      browser: skipped,
    });
    expect(out.errors).toEqual([]);
    expect(out.marks).toEqual({});
  });

  it("fails a scheduled suite whose job did not succeed", () => {
    for (const result of ["failure", "cancelled", "skipped"]) {
      const out = evaluate(suites(["browser"]), {
        plan: ok,
        verify: skipped,
        browser: { result },
      });
      expect(out.errors).toHaveLength(1);
      expect(out.marks).toEqual({});
    }
  });

  it("fails when the plan failed or a job failed with nothing to run", () => {
    expect(
      evaluate(suites([]), {
        plan: { result: "failure" },
        verify: skipped,
        browser: skipped,
      }).errors,
    ).toHaveLength(1);
    expect(
      evaluate(suites([]), {
        plan: ok,
        verify: { result: "failure" },
        browser: skipped,
      }).errors,
    ).toHaveLength(1);
  });

  it("fails when a suite decision is missing", () => {
    const partial = suites(["unit"]);
    delete partial.php;
    expect(
      evaluate(partial, { plan: ok, verify: ok, browser: skipped }).errors,
    ).toHaveLength(1);
  });
});
