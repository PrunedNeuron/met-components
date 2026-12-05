import { liteAdaptor } from "@mathjax/src/mjs/adaptors/liteAdaptor.js";
import { STATE } from "@mathjax/src/mjs/core/MathItem.js";
import { SerializedMmlVisitor } from "@mathjax/src/mjs/core/MmlTree/SerializedMmlVisitor.js";
import { RegisterHTMLHandler } from "@mathjax/src/mjs/handlers/html.js";
import { ConfigurationHandler } from "@mathjax/src/mjs/input/tex/Configuration.js";
import { MapHandler } from "@mathjax/src/mjs/input/tex/MapHandler.js";
import { TeX } from "@mathjax/src/mjs/input/tex.js";
import { mathjax } from "@mathjax/src/mjs/mathjax.js";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PACKAGES,
  OPTIONAL_PACKAGES,
  type OptionalPackageName,
  packagesUsedBy,
  registerPackages,
  withMacroDefinitions,
} from "./optionalPackages.mjs";
import { texOptions } from "./texSetup.mjs";

const names = Object.keys(OPTIONAL_PACKAGES) as OptionalPackageName[];

describe("optional TeX packages", () => {
  it.each(names)(
    "%s: the trigger list covers every macro and environment it defines",
    async (name) => {
      const pkg = OPTIONAL_PACKAGES[name];
      await pkg.load();
      const config = ConfigurationHandler.get(name) as unknown as {
        handler: Record<string, string[]>;
      };
      const defined = {
        macro: new Set<string>(),
        environment: new Set<string>(),
      };
      for (const kind of ["macro", "environment"] as const) {
        for (const mapName of config.handler[kind] ?? []) {
          const map = MapHandler.getMap(mapName) as unknown as {
            map: Map<string, unknown>;
          };
          for (const key of map.map.keys()) defined[kind].add(key);
        }
      }
      expect([...defined.macro].sort()).toEqual([...pkg.macros].sort());
      expect([...defined.environment].sort()).toEqual(
        [...(pkg.environments ?? [])].sort(),
      );
    },
  );

  it("finds a package used only inside a site macro, transitively", () => {
    const macros = {
      water: "\\ce{H2O}",
      wet: ["\\water + #1", 1] as const,
      loop: "\\loop",
      plain: "x^2",
    };
    expect(packagesUsedBy("\\water", DEFAULT_PACKAGES, macros)).toEqual([
      "mhchem",
    ]);
    expect(packagesUsedBy("\\wet{a}", DEFAULT_PACKAGES, macros)).toEqual([
      "mhchem",
    ]);
    expect(packagesUsedBy("\\plain \\loop", DEFAULT_PACKAGES, macros)).toEqual(
      [],
    );
    // A macro name only counts as a whole command.
    expect(packagesUsedBy("\\waterfall", DEFAULT_PACKAGES, macros)).toEqual([]);
    expect(withMacroDefinitions("\\wet{a}", macros)).toBe(
      "\\wet{a}\n\\water + #1\n\\ce{H2O}",
    );
  });

  it("detects only real uses of an enabled package", () => {
    const all = { ...DEFAULT_PACKAGES, physics: true };
    expect(packagesUsedBy("x^2 + y", all)).toEqual([]);
    expect(packagesUsedBy("\\ce{H2O}", all)).toEqual(["mhchem"]);
    expect(packagesUsedBy("\\cent \\pupil", all)).toEqual([]);
    expect(packagesUsedBy("\\sin x", all)).toEqual(["physics"]);
    expect(packagesUsedBy("\\sin x", DEFAULT_PACKAGES)).toEqual([]);
    expect(
      packagesUsedBy("\\begin{smallmatrix}a\\end{smallmatrix}", all),
    ).toEqual(["physics"]);
    expect(
      packagesUsedBy("\\ce{A} \\cancel{x}", { mhchem: false, cancel: true }),
    ).toEqual(["cancel"]);
  });

  it("registers on a running TeX jax; physics takes precedence over base", async () => {
    RegisterHTMLHandler(liteAdaptor());
    const tex = new TeX(texOptions());
    const document = mathjax.document("", { InputJax: tex });
    const visitor = new SerializedMmlVisitor();
    const mml = (source: string) =>
      visitor.visitTree(
        document.convert(source, {
          display: false,
          end: STATE.CONVERT,
        }) as never,
      );
    expect(mml("\\div x")).toContain("&#xF7;");
    expect(mml("\\ce{H2O}")).toContain("data-met-undefined");
    await registerPackages(tex, ["mhchem", "physics"]);
    // Registering again is a no-op sharing the first promise.
    await registerPackages(tex, ["mhchem"]);
    expect(mml("\\ce{H2O}")).not.toContain("data-met-undefined");
    expect(mml("\\div x")).toContain("&#x2207;");
    expect(mml("\\dv{f}{x}")).toContain("<mfrac");
  });
});
