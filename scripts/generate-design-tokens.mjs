#!/usr/bin/env node
// Reads build.config.yaml (the project's single source of truth for
// build-time configuration) and writes TWO outputs:
//
// 1. src/shared/generated-tokens.css - CSS custom properties for colors,
//    radius, duration, easing, math sizing, etc. Runs at BUILD TIME ONLY
//    (see package.json's "predev"/"prebuild" scripts) - nothing about this
//    ever runs in the browser; by the time a page loads, the CSS file
//    already exists as an ordinary checked-in file.
//
// 2. src/shared/generated-config.json - JavaScript-consumable config for
//    settings like which math rendering engine/font to use, AND (its
//    nested `theme` key) the exact same colors/radius/duration/easing
//    values CSS_TOKEN_MAP above already emits as CSS custom properties -
//    src/config/builtInConfig.ts's `builtInTheme` reads this instead of
//    hand-transcribing build.config.yaml's values a second time as JS
//    literals, so the two representations (CSS tokens for styling, a JS
//    RuntimeTheme object for the runtime-config pipeline's builtin
//    fallback/merge base) can no longer silently drift apart. This file
//    itself is NOT shipped to the browser as-is - it's read at build
//    time; `builtInTheme`'s own values end up in the real client bundle
//    through the ordinary module-bundling of whatever imports it.
//
// TOKEN_MAP is deliberately explicit (yaml path -> CSS custom property
// name) rather than auto-deriving property names - a typo in the YAML
// then fails THIS script's validation loudly, not silently.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { load as loadYaml } from "js-yaml";
import {
  DEFAULT_PACKAGES,
  OPTIONAL_PACKAGES,
} from "../src/shared/mathjax/optionalPackages.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const CONFIG_PATH = resolve(ROOT, "build.config.yaml");
const CSS_OUTPUT = resolve(ROOT, "src/shared/generated-tokens.css");

/**
 * `--check` writes nothing: it fails, naming each file, when a committed
 * output differs from what build.config.yaml generates (CI and
 * `pnpm run check:generated`).
 */
const CHECK = process.argv.includes("--check");
const stale = /** @type {string[]} */ ([]);

/** @param {string} path @param {string} content */
function emit(path, content) {
  if (!CHECK) {
    writeFileSync(path, content);
    return;
  }
  let current = "";
  try {
    current = readFileSync(path, "utf8");
  } catch {}
  if (current !== content) stale.push(path.slice(ROOT.length + 1));
}
const JSON_OUTPUT = resolve(ROOT, "src/shared/generated-config.json");
const LIGHT_CSS_OUTPUT = resolve(
  ROOT,
  "dokuwiki-plugin/metcomponents/inc/tokens.css",
);
/**
 * yaml dotted-path -> [CSS custom property name, required, site token].
 *
 * The optional site token is the host site's own design token
 * (spp2115's lib/styles/user/tokens.css) the value defers to when the
 * page defines it: `--met-color-accent: var(--color-primary, #2563eb)`.
 * Components then follow the site's palette automatically and still
 * render standalone (RealPEP, Storybook) from the literal. Only tokens
 * whose meaning matches exactly are linked; durations/easing and the
 * smaller radii keep their own values on purpose (the site's are tuned
 * for navigation chrome, not content motion).
 */
/** @type {[path: string, cssVar: string, required: boolean, site?: string][]} */
const CSS_TOKEN_MAP = [
  ["colors.accent", "--met-color-accent", true, "--color-primary"],
  ["colors.text", "--met-color-text", true, "--color-text"],
  ["colors.text-muted", "--met-color-text-muted", true, "--color-text-muted"],
  ["colors.surface", "--met-color-surface", true],
  [
    "colors.surface-elevated",
    "--met-color-surface-elevated",
    true,
    "--color-surface",
  ],
  ["radius.sm", "--met-radius-sm", true],
  ["radius.md", "--met-radius-md", true],
  ["radius.lg", "--met-radius-lg", true, "--radius-lg"],
  ["radius.xl", "--met-radius-xl", true],
  ["container-shadow.subtle", "--met-container-shadow-subtle", true],
  ["container-shadow.medium", "--met-container-shadow-medium", true],
  ["container-shadow.strong", "--met-container-shadow-strong", true],
  ["inset.sm", "--met-inset-sm", true],
  ["inset.md", "--met-inset-md", true],
  ["inset.lg", "--met-inset-lg", true],
  ["duration.instant", "--met-duration-instant", true],
  ["duration.fast", "--met-duration-fast", true],
  ["duration.normal", "--met-duration-normal", true],
  ["easing.standard", "--met-easing-standard", true],
  ["math.size", "--met-math-size", true],
];

/** yaml path -> JSON key. Most of these entries are JSON-only (don't also
 * go into CSS) - math.size is the one exception, already required and
 * validated by CSS_TOKEN_MAP above (--met-math-size); mirrored here too
 * so src/config/builtInConfig.ts's `builtInBuildConfig.math.size` can read
 * it from generated-config.json instead of a second hand-maintained
 * string literal, the same fix already applied to the theme tokens. */
/** @type {[path: string, jsonKey: string, required: boolean][]} */
const JSON_CONFIG_MAP = [
  ["math.font", "mathFont", false], // false = optional, not required
  ["math.size", "mathSize", true],
  ["math.macros", "mathMacros", false],
  ["math.packages", "mathPackages", false],
  ["math.numbering", "mathNumbering", false],
  [
    "lightbox.caption.max-share-of-available",
    "lightboxCaptionMaxShareOfAvailable",
    false,
  ],
  [
    "lightbox.caption.toggle-allowance-lines",
    "lightboxCaptionToggleAllowanceLines",
    false,
  ],
  ["lightbox.caption.min-viable-lines", "lightboxCaptionMinViableLines", false],
  ["lightbox.caption.safety-margin-px", "lightboxCaptionSafetyMarginPx", false],
];

/** Every lightbox.caption.* key is a plain positive number (a share 0-1,
 * a line count, or a px margin) - validated here the same way math.font's
 * enum is, so a typo (a stray unit suffix, a negative value) fails the
 * build loudly instead of silently producing NaN deep inside
 * shared/useLightboxCaptionHeight.ts's arithmetic. max-share-of-available
 * gets its own extra bound (0-1, it's a fraction of the total) - the
 * other three are just "must be a positive number", any magnitude is at
 * least structurally valid for them even if an extreme value would look
 * strange in practice. */
const NUMERIC_JSON_CONFIG_KEYS = [
  "lightboxCaptionMaxShareOfAvailable",
  "lightboxCaptionToggleAllowanceLines",
  "lightboxCaptionMinViableLines",
  "lightboxCaptionSafetyMarginPx",
];

/** The only values math.font may take - see src/shared/mathjax/engine.ts's
 * FONTS map, which has one entry per non-null option here. Validated here
 * (not just left to fail confusingly deep inside engine.ts at runtime) so a
 * typo in the YAML is a loud build-time error, matching this script's own
 * stated policy for every other key. */
const VALID_MATH_FONTS = ["mathjax-newcm", "mathjax-stix2", "mathjax-fira"];

/**
 * @param {unknown} obj parsed YAML
 * @param {string} path dotted key path
 * @returns {any}
 */
function getPath(obj, path) {
  return path
    .split(".")
    .reduce((/** @type {any} */ o, k) => (o == null ? undefined : o[k]), obj);
}

function main() {
  const raw = readFileSync(CONFIG_PATH, "utf8");
  const config = loadYaml(raw);

  // Generate CSS
  const cssLines = [];
  const cssMissing = [];

  for (const [path, cssVar, required, site] of CSS_TOKEN_MAP) {
    const value = getPath(config, path);
    if (value === undefined || value === null) {
      if (required) cssMissing.push(path);
      continue;
    }
    cssLines.push(`  ${cssVar}: ${site ? `var(${site}, ${value})` : value};`);
  }

  if (cssMissing.length > 0) {
    console.error(
      `\ngenerate-design-tokens: build.config.yaml is missing required key(s):\n` +
        cssMissing.map((m) => `  - ${m}`).join("\n") +
        `\n\nSee CSS_TOKEN_MAP in scripts/generate-design-tokens.mjs for the full list of keys this project expects.\n`,
    );
    process.exit(1);
  }

  const cssOutput = `/* AUTO-GENERATED by scripts/generate-design-tokens.mjs from build.config.yaml.
   Do not hand-edit - edit build.config.yaml and re-run the build instead;
   this file is regenerated (and any hand edits silently overwritten) every
   time. Checked into git anyway, deliberately, so the actual CSS values
   are visible/diffable without needing to run anything. */
:host {
${cssLines.join("\n")}
}
`;

  emit(CSS_OUTPUT, cssOutput);

  // The same tokens for the light-DOM components' page stylesheets
  // (inc/*.css), which no `:host` rule ever reaches. Declared once on the
  // root, at zero specificity (`:where`), and inherited from there - never
  // on the components themselves, which would shadow a value an author
  // set on any ancestor (a page, a section, a project) and break
  // inheritance-based theming. Any author or site `:root` rule wins.
  const lightOutput = `/* AUTO-GENERATED by scripts/generate-design-tokens.mjs from build.config.yaml.
   Do not hand-edit. The design tokens of src/shared/generated-tokens.css
   for the light-DOM components (their styles live outside any shadow
   root, where \`:host\` never applies). Each value defers to the host
   site's own token where one exists. First in inc/stylesheets.json. */
:where(:root) {
${cssLines.join("\n")}
}
`;
  emit(LIGHT_CSS_OUTPUT, lightOutput);
  if (!CHECK) {
    console.log(
      `generate-design-tokens: wrote ${cssLines.length} CSS token(s) to src/shared/generated-tokens.css`,
    );
  }

  // Generate JSON config for non-CSS settings
  /** @type {Record<string, any>} */
  const jsonConfig = {};
  for (const [path, jsonKey] of JSON_CONFIG_MAP) {
    const value = getPath(config, path);
    if (value !== undefined && value !== null) {
      jsonConfig[jsonKey] = value;
    }
  }

  // The exact same values CSS_TOKEN_MAP already validated as present
  // above (cssMissing already exited the process if any were absent),
  // reshaped into RuntimeTheme's own nested shape
  // (src/config/config.types.ts) rather than CSS_TOKEN_MAP's flat
  // dotted-path list - builtInConfig.ts's `builtInTheme` wants this
  // exact object, not a set of individual keys to reassemble by hand.
  jsonConfig.theme = {
    colors: {
      accent: getPath(config, "colors.accent"),
      text: getPath(config, "colors.text"),
      textMuted: getPath(config, "colors.text-muted"),
      surface: getPath(config, "colors.surface"),
      surfaceElevated: getPath(config, "colors.surface-elevated"),
    },
    radius: {
      sm: getPath(config, "radius.sm"),
      md: getPath(config, "radius.md"),
      lg: getPath(config, "radius.lg"),
    },
    motion: {
      duration: {
        instant: getPath(config, "duration.instant"),
        fast: getPath(config, "duration.fast"),
        normal: getPath(config, "duration.normal"),
      },
      easing: {
        standard: getPath(config, "easing.standard"),
      },
    },
  };

  if (
    jsonConfig.mathFont !== undefined &&
    !VALID_MATH_FONTS.includes(jsonConfig.mathFont)
  ) {
    console.error(
      `\ngenerate-design-tokens: build.config.yaml's math.font is ${JSON.stringify(jsonConfig.mathFont)}, ` +
        `which is not a recognized value.\n\nSet it to null (KaTeX) or one of:\n` +
        VALID_MATH_FONTS.map((f) => `  - ${f}`).join("\n") +
        "\n",
    );
    process.exit(1);
  }

  // math.macros: author-defined control sequences (`name: definition`),
  // handed to MathJax's TeX input. Validated here so a bad entry fails the
  // build rather than reaching a reader: names are plain letters, values
  // are bounded strings (optionally `[definition, argumentCount]`), and
  // nothing may reach for the extensions that can load code, URLs, HTML
  // or CSS (\require, \href, \url, \class, \style, \cssId, \unicode).
  if (jsonConfig.mathMacros !== undefined) {
    const macros = jsonConfig.mathMacros;
    const macroErrors = [];
    const FORBIDDEN =
      /\\(require|href|url|class|style|cssId|unicode|input|include)\b/;
    if (typeof macros !== "object" || Array.isArray(macros)) {
      macroErrors.push("  - math.macros must be a map of name: definition");
    } else {
      const entries = Object.entries(macros);
      if (entries.length > 100) {
        macroErrors.push(`  - ${entries.length} macros (at most 100)`);
      }
      for (const [name, def] of entries) {
        const text = Array.isArray(def) ? def[0] : def;
        const args = Array.isArray(def) ? def[1] : 0;
        if (!/^[A-Za-z]+$/.test(name)) {
          macroErrors.push(
            `  - ${JSON.stringify(name)}: names are plain letters`,
          );
        } else if (
          typeof text !== "string" ||
          text.length === 0 ||
          text.length > 500
        ) {
          macroErrors.push(
            `  - ${name}: definition must be a string of 1-500 characters`,
          );
        } else if (FORBIDDEN.test(text)) {
          macroErrors.push(
            `  - ${name}: definition uses a forbidden control sequence`,
          );
        } else if (!Number.isInteger(args) || args < 0 || args > 9) {
          macroErrors.push(`  - ${name}: argument count must be 0-9`);
        }
      }
    }
    if (macroErrors.length > 0) {
      console.error(
        `\ngenerate-design-tokens: invalid build.config.yaml math.macros:\n${macroErrors.join("\n")}\n`,
      );
      process.exit(1);
    }
  }

  // math.packages: which optional TeX packages pages may use (each still
  // loads only on a page whose math uses it), and math.numbering. MathJax
  // only - KaTeX has neither \\label/\\eqref nor physics.
  {
    const mathErrors = [];
    const usingKatex = jsonConfig.mathFont === undefined;
    const packages = jsonConfig.mathPackages ?? {};
    if (
      packages === null ||
      typeof packages !== "object" ||
      Array.isArray(packages)
    ) {
      mathErrors.push("  - math.packages must be a map of package: true|false");
    } else {
      for (const [name, on] of Object.entries(packages)) {
        if (!(name in OPTIONAL_PACKAGES)) {
          mathErrors.push(
            `  - math.packages.${name}: unknown package (one of ${Object.keys(OPTIONAL_PACKAGES).join(", ")})`,
          );
        } else if (typeof on !== "boolean") {
          mathErrors.push(`  - math.packages.${name}: must be true or false`);
        }
      }
      const resolved = { ...DEFAULT_PACKAGES, ...packages };
      if (usingKatex && packages.physics === true) {
        mathErrors.push(
          "  - math.packages.physics needs MathJax (math.font is null = KaTeX)",
        );
      }
      if (resolved.physics === true) {
        const physicsNames = new Set(OPTIONAL_PACKAGES.physics.macros);
        for (const name of Object.keys(jsonConfig.mathMacros ?? {})) {
          if (physicsNames.has(name)) {
            mathErrors.push(
              `  - math.macros.${name} clashes with the physics package's \\${name}; rename it or turn physics off`,
            );
          }
        }
      }
      jsonConfig.mathPackages = usingKatex
        ? { ...resolved, physics: false }
        : resolved;
    }
    const numbering = jsonConfig.mathNumbering;
    if (
      numbering !== undefined &&
      !["none", "ams", "all"].includes(numbering)
    ) {
      mathErrors.push(
        `  - math.numbering is ${JSON.stringify(numbering)} (one of none, ams, all)`,
      );
    } else if (usingKatex && numbering !== undefined && numbering !== "none") {
      mathErrors.push(
        "  - math.numbering needs MathJax (KaTeX has no \\label/\\eqref); set it to none",
      );
    }
    jsonConfig.mathNumbering = usingKatex ? "none" : (numbering ?? "ams");
    if (mathErrors.length > 0) {
      console.error(
        `\ngenerate-design-tokens: invalid build.config.yaml math settings:\n${mathErrors.join("\n")}\n`,
      );
      process.exit(1);
    }
  }

  const numericErrors = [];
  for (const key of NUMERIC_JSON_CONFIG_KEYS) {
    const value = jsonConfig[key];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      numericErrors.push(
        `  - ${key}: ${JSON.stringify(value)} (must be a plain positive number)`,
      );
    }
  }
  if (
    jsonConfig.lightboxCaptionMaxShareOfAvailable !== undefined &&
    (jsonConfig.lightboxCaptionMaxShareOfAvailable <= 0 ||
      jsonConfig.lightboxCaptionMaxShareOfAvailable >= 1)
  ) {
    numericErrors.push(
      `  - lightboxCaptionMaxShareOfAvailable: ${JSON.stringify(jsonConfig.lightboxCaptionMaxShareOfAvailable)} (must be between 0 and 1, exclusive - it's a share of the total)`,
    );
  }
  if (numericErrors.length > 0) {
    console.error(
      `\ngenerate-design-tokens: build.config.yaml has invalid lightbox.caption value(s):\n` +
        numericErrors.join("\n") +
        "\n",
    );
    process.exit(1);
  }

  const jsonOutput = JSON.stringify(jsonConfig, null, 2);
  emit(JSON_OUTPUT, `${jsonOutput}\n`);
  if (CHECK) {
    for (const path of stale) {
      console.error(
        `stale: ${path} - run \`pnpm run tokens:generate\` and commit it`,
      );
    }
    if (stale.length) process.exit(1);
    console.log("generate-design-tokens: generated files are current");
  } else {
    console.log(
      `generate-design-tokens: wrote config to src/shared/generated-config.json`,
    );
  }
}

main();
