import { describe, expect, it } from "vitest";
import {
  checkPluginInfo,
  generatePluginInfo,
  parseArgs,
  validateDate,
} from "./generate-plugin-info.mjs";

const pkg = {
  version: "0.1.2",
  description: "Example components",
  author: { name: "Example Author", email: "author@example.org" },
  homepage: "https://example.org/components",
  dokuwiki: { base: "metcomponents", name: "Example Components" },
};

describe("plugin release metadata", () => {
  it("renders only supported fields in stable order with one final newline", () => {
    expect(generatePluginInfo(pkg, "2024-02-29")).toBe(
      "base   metcomponents\nauthor Example Author\nemail  author@example.org\ndate   2024-02-29\nname   Example Components v0.1.2\ndesc   Example components\nurl    https://example.org/components\n",
    );
  });

  it("checks historical dates without consulting today's date or changing inputs", () => {
    const committed = generatePluginInfo(pkg, "2000-01-01");
    const before = JSON.stringify(pkg);
    expect(checkPluginInfo(pkg, committed)).toBe("2000-01-01");
    expect(JSON.stringify(pkg)).toBe(before);
    // The version is part of the title, so a new version needs regenerating.
    expect(
      generatePluginInfo({ ...pkg, version: "0.1.3" }, "2000-01-01"),
    ).toContain("name   Example Components v0.1.3\n");
    expect(() =>
      checkPluginInfo({ ...pkg, version: "0.1.3" }, committed),
    ).toThrow();
  });

  it.each([
    "2023-02-29",
    "2024-04-31",
    "2024-13-01",
    "0000-01-01",
    "2024-2-01",
    "today",
    "2024-01-01\n",
  ])("rejects invalid release date %j", (date) =>
    expect(() => validateDate(date)).toThrow(),
  );

  it("detects static drift, unknown fields, duplicate dates and newline drift", () => {
    const manifest = generatePluginInfo(pkg, "2024-02-29");
    expect(() =>
      checkPluginInfo({ ...pkg, description: "Changed" }, manifest),
    ).toThrow();
    for (const content of [
      `${manifest}version 0.1.2\n`,
      `${manifest}date   2024-02-29\n`,
      manifest.replace("date   2024-02-29\n", ""),
      manifest.trimEnd(),
      manifest.replaceAll("\n", "\r\n"),
    ])
      expect(() => checkPluginInfo(pkg, content)).toThrow();
  });

  it("fails on missing metadata, injected fields, invalid identifiers and credential URLs", () => {
    for (const change of [
      { author: "Someone" },
      { description: "Text\nversion 9.0.0" },
      { description: " text " },
      { dokuwiki: { base: "../plugin", name: "Plugin" } },
      { homepage: "https://user:password@example.org/" },
      { homepage: "file:///tmp/plugin" },
      { version: "01.2.3" },
      { author: { name: "Someone", email: "invalid" } },
    ])
      expect(() =>
        generatePluginInfo({ ...pkg, ...change }, "2024-02-29"),
      ).toThrow();
  });

  it("requires an explicit mode and an explicit date for writes", () => {
    expect(parseArgs(["--check"])).toEqual({ check: true });
    expect(parseArgs(["--write", "--date", "2024-02-29"])).toEqual({
      check: false,
      date: "2024-02-29",
    });
    for (const args of [
      [],
      ["--write"],
      ["--check", "--date", "2024-02-29"],
      ["--write", "--date", "today"],
      ["--check", "--write"],
    ]) {
      expect(() => parseArgs(args)).toThrow();
    }
  });
});
