import { describe, expect, it } from "vitest";
import {
  candidateBranchForVersion,
  classifyRemotePublication,
  compareStableSemver,
  normalizeGeneratedChangelog,
  parseArgs,
  parseChangesetsPlan,
  parseLsRemote,
  selectCiRun,
  verifySuccessfulCiRun,
} from "./release.mjs";

const sourceSha = "1111111111111111111111111111111111111111";
const mainSha = "2222222222222222222222222222222222222222";
const releaseSha = "3333333333333333333333333333333333333333";
const tagObjectSha = "4444444444444444444444444444444444444444";

function changesetsStatus(overrides = {}) {
  return {
    changesets: [
      {
        id: "bright-tools-release",
        summary: "Introduce the stable component API.",
        releases: [{ name: "met-components", type: "major" }],
      },
    ],
    releases: [
      {
        name: "met-components",
        type: "major",
        oldVersion: "0.2.0",
        changesets: ["bright-tools-release"],
        newVersion: "1.0.0",
      },
    ],
    ...overrides,
  };
}

describe("release planning", () => {
  it("accepts one meaningful Changesets release with a newer stable version", () => {
    expect(
      parseChangesetsPlan(changesetsStatus(), "met-components", "0.2.0"),
    ).toEqual({
      type: "major",
      newVersion: "1.0.0",
      changesetIds: ["bright-tools-release"],
      changesetCount: 1,
    });
  });

  it("tracks advisory empty Changesets that versioning will also consume", () => {
    const status = changesetsStatus({
      changesets: [
        ...changesetsStatus().changesets,
        {
          id: "quiet-docs-change",
          summary:
            "Record that the documentation update has no release impact.",
          releases: [],
        },
      ],
    });

    expect(
      parseChangesetsPlan(status, "met-components", "0.2.0").changesetIds,
    ).toEqual(["bright-tools-release", "quiet-docs-change"]);
  });

  it("accepts lower-impact Changesets combined into the highest bump", () => {
    const status = changesetsStatus({
      changesets: [
        ...changesetsStatus().changesets,
        {
          id: "small-compatible-fix",
          summary: "Correct a public rendering defect.",
          releases: [{ name: "met-components", type: "patch" }],
        },
      ],
      releases: [
        {
          ...changesetsStatus().releases[0],
          changesets: ["bright-tools-release", "small-compatible-fix"],
        },
      ],
    });

    expect(parseChangesetsPlan(status, "met-components", "0.2.0").type).toBe(
      "major",
    );
  });

  it("rejects empty, ambiguous, stale, and non-increasing plans", () => {
    const invalidStatuses = [
      changesetsStatus({ changesets: [], releases: [] }),
      changesetsStatus({
        releases: [
          ...changesetsStatus().releases,
          {
            name: "another-package",
            type: "patch",
            oldVersion: "1.0.0",
            changesets: ["another"],
            newVersion: "1.0.1",
          },
        ],
      }),
      changesetsStatus({
        releases: [{ ...changesetsStatus().releases[0], oldVersion: "0.1.0" }],
      }),
      changesetsStatus({
        releases: [{ ...changesetsStatus().releases[0], newVersion: "0.2.0" }],
      }),
      changesetsStatus({
        changesets: [{ ...changesetsStatus().changesets[0], summary: "   " }],
      }),
    ];

    for (const status of invalidStatuses) {
      expect(() =>
        parseChangesetsPlan(status, "met-components", "0.2.0"),
      ).toThrow();
    }
  });

  it("compares stable SemVer numerically and derives candidate names", () => {
    expect(compareStableSemver("1.0.0", "0.2.0")).toBe(1);
    expect(compareStableSemver("1.2.0", "1.10.0")).toBe(-1);
    expect(compareStableSemver("2.0.0", "2.0.0")).toBe(0);
    expect(candidateBranchForVersion("1.0.0")).toBe("release/v1.0.0");
    expect(() => candidateBranchForVersion("1.0.0-rc.1")).toThrow();
  });

  it("removes indentation from generated blank changelog lines only", () => {
    const generated =
      "- Summary with a hard break.  \n  \n  - Nested detail\r\n\t\r\n  Final paragraph.\n";

    expect(normalizeGeneratedChangelog(generated)).toBe(
      "- Summary with a hard break.  \n\n  - Nested detail\r\n\r\n  Final paragraph.\n",
    );
  });

  it("accepts only the documented command modes", () => {
    expect(parseArgs([])).toEqual({ preflightOnly: false });
    expect(parseArgs(["--preflight"])).toEqual({ preflightOnly: true });
    expect(() => parseArgs(["--preflight", "--extra"])).toThrow();
  });
});

describe("GitHub Actions run selection", () => {
  const exactRun = {
    databaseId: 20,
    createdAt: "2026-09-15T12:00:00Z",
    event: "push",
    headBranch: "release/v1.0.0",
    headSha: releaseSha,
    workflowName: "CI",
  };

  it("selects the newest run only when workflow, event, branch, and SHA match", () => {
    const selected = selectCiRun(
      [
        { ...exactRun, databaseId: 10, createdAt: "2026-09-15T11:00:00Z" },
        { ...exactRun, databaseId: 30, event: "pull_request" },
        { ...exactRun, databaseId: 31, headBranch: "next" },
        { ...exactRun, databaseId: 32, headSha: sourceSha },
        { ...exactRun, databaseId: 33, workflowName: "Storybook" },
        exactRun,
      ],
      { branch: "release/v1.0.0", sha: releaseSha },
    );

    expect(selected?.databaseId).toBe(20);
  });

  it("requires the aggregate CI gate for a candidate run", () => {
    const completedRun = {
      ...exactRun,
      status: "completed",
      conclusion: "success",
      jobs: [{ name: "CI gate", status: "completed", conclusion: "success" }],
    };
    expect(
      verifySuccessfulCiRun(completedRun, {
        branch: "release/v1.0.0",
        sha: releaseSha,
        requireGate: true,
      }),
    ).toBe(completedRun);

    expect(() =>
      verifySuccessfulCiRun(
        { ...completedRun, jobs: [] },
        {
          branch: "release/v1.0.0",
          sha: releaseSha,
          requireGate: true,
        },
      ),
    ).toThrow(/CI gate/);
  });
});

describe("atomic publication inspection", () => {
  const context = {
    tag: "v1.0.0",
    releaseCommit: releaseSha,
    startHead: sourceSha,
    remoteMain: mainSha,
  };

  it("distinguishes published, rejected, and ambiguous remote states", () => {
    const published = parseLsRemote(
      `${releaseSha}\trefs/heads/main\n` +
        `${releaseSha}\trefs/heads/next\n` +
        `${tagObjectSha}\trefs/tags/v1.0.0\n` +
        `${releaseSha}\trefs/tags/v1.0.0^{}\n`,
    );
    const notPublished = parseLsRemote(
      `${mainSha}\trefs/heads/main\n${sourceSha}\trefs/heads/next\n`,
    );
    const partial = parseLsRemote(
      `${releaseSha}\trefs/heads/main\n${sourceSha}\trefs/heads/next\n`,
    );
    const developmentAdvanced = parseLsRemote(
      `${mainSha}\trefs/heads/main\n${tagObjectSha}\trefs/heads/next\n`,
    );

    expect(classifyRemotePublication(published, context)).toBe("published");
    expect(classifyRemotePublication(notPublished, context)).toBe(
      "not-published",
    );
    expect(classifyRemotePublication(developmentAdvanced, context)).toBe(
      "not-published",
    );
    expect(classifyRemotePublication(partial, context)).toBe("ambiguous");
  });
});
