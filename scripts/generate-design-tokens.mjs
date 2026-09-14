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
//    settings like which math rendering engine/font to use. This is NOT
//    shipped to the browser - it's only read at build time by code that
//    might need to make choices about what to include/exclude.
//
// TOKEN_MAP is deliberately explicit (yaml path -> CSS custom property
// name) rather than auto-deriving property names - a typo in the YAML
// then fails THIS script's validation loudly, not silently.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { load as loadYaml } from "js-yaml";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const CONFIG_PATH = resolve(ROOT, "build.config.yaml");
const CSS_OUTPUT = resolve(ROOT, "src/shared/generated-tokens.css");
const JSON_OUTPUT = resolve(ROOT, "src/shared/generated-config.json");

/** yaml dotted-path -> [CSS custom property name, required] */
const CSS_TOKEN_MAP = [
  ["colors.accent", "--met-color-accent", true],
  ["colors.text", "--met-color-text", true],
  ["colors.text-muted", "--met-color-text-muted", true],
  ["colors.surface", "--met-color-surface", true],
  ["radius.sm", "--met-radius-sm", true],
  ["radius.md", "--met-radius-md", true],
  ["radius.lg", "--met-radius-lg", true],
  ["duration.instant", "--met-duration-instant", true],
  ["duration.fast", "--met-duration-fast", true],
  ["duration.normal", "--met-duration-normal", true],
  ["easing.standard", "--met-easing-standard", true],
  ["math.size", "--met-math-size", true],
];

/** yaml path -> JSON key (not CSS) - these don't go into CSS, only JSON config */
const JSON_CONFIG_MAP = [
  ["math.font", "mathFont", false], // false = optional, not required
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
 * Component prop defaults (build.config.yaml's `defaults.*` section) -
 * see that section's own header comment for the precedence chain
 * (hardcoded literal < this file < a runtime config.yaml). Each entry is
 * [yaml section, JSON key under componentDefaults, validator]. A
 * validator receives the raw YAML value and returns true if it's
 * acceptable - keeping every section's allowed key list AND its accepted
 * values explicit here means a typo in either the key or the value fails
 * the build loudly, exactly like every other section of this file.
 */
const isBoolean = (v) => typeof v === "boolean";
const isPositiveNumber = (v) =>
  typeof v === "number" && Number.isFinite(v) && v > 0;
const oneOf = (values) => (v) => values.includes(v);

const FRAME_DEFAULTS_SCHEMA = {
  captionStyle: oneOf([
    "default",
    "minimal",
    "badge",
    "quote",
    "eyebrow",
    "underline",
    "serif",
    "boxed",
  ]),
  captionAlign: oneOf(["left", "center", "right"]),
  captionMinWidth: isPositiveNumber,
  loadAnimation: oneOf(["none", "fade", "fade-up", "fade-scale", "zoom-in"]),
  lightbox: isBoolean,
  zoomable: isBoolean,
  maxZoom: isPositiveNumber,
};

const FIGURE_DEFAULTS_SCHEMA = {
  fit: oneOf(["cover", "responsive", "original"]),
};

const FIGURE_GRID_DEFAULTS_SCHEMA = {
  layout: oneOf(["grid", "row"]),
  columns: isPositiveNumber,
  // Every grid item is, itself, a Figure (see
  // shared/componentDefaults.ts's FigureGridDefaults) - so it shares
  // Figure's own `fit` default too, overridable here independently if a
  // grid of thumbnails should default differently than a standalone figure.
  fit: FIGURE_DEFAULTS_SCHEMA.fit,
};

/** [yaml path, componentDefaults key, key-schema] */
const COMPONENT_DEFAULTS_SCHEMA = [
  ["defaults.frame", "frame", FRAME_DEFAULTS_SCHEMA],
  ["defaults.figure", "figure", FIGURE_DEFAULTS_SCHEMA],
  ["defaults.figure-grid", "figureGrid", FIGURE_GRID_DEFAULTS_SCHEMA],
];

function getPath(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function main() {
  const raw = readFileSync(CONFIG_PATH, "utf8");
  const config = loadYaml(raw);

  // Generate CSS
  const cssLines = [];
  const cssMissing = [];

  for (const [path, cssVar, required] of CSS_TOKEN_MAP) {
    const value = getPath(config, path);
    if (value === undefined || value === null) {
      if (required) cssMissing.push(path);
      continue;
    }
    cssLines.push(`  ${cssVar}: ${value};`);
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

  writeFileSync(CSS_OUTPUT, cssOutput);
  console.log(
    `generate-design-tokens: wrote ${cssLines.length} CSS token(s) to src/shared/generated-tokens.css`,
  );

  // Generate JSON config for non-CSS settings
  const jsonConfig = {};
  for (const [path, jsonKey] of JSON_CONFIG_MAP) {
    const value = getPath(config, path);
    if (value !== undefined && value !== null) {
      jsonConfig[jsonKey] = value;
    }
  }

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

  // Component prop defaults (build.config.yaml's `defaults.*`) - see
  // COMPONENT_DEFAULTS_SCHEMA above. Unlike the rest of this file, every
  // key is OPTIONAL (no `required` concept here): an absent section or
  // key just means componentDefaults.ts's own hardcoded literal is used
  // instead - this file only ever narrows that fallback, never widens the
  // set of keys a missing/partial build.config.yaml must provide.
  const componentDefaults = {};
  const defaultsErrors = [];
  for (const [path, jsonKey, schema] of COMPONENT_DEFAULTS_SCHEMA) {
    const section = getPath(config, path);
    if (section === undefined || section === null) continue;
    if (typeof section !== "object" || Array.isArray(section)) {
      defaultsErrors.push(`  - ${path}: must be a mapping of prop -> value`);
      continue;
    }
    const resolved = {};
    for (const [key, value] of Object.entries(section)) {
      const validate = schema[key];
      if (!validate) {
        defaultsErrors.push(
          `  - ${path}.${key}: unrecognized key (known keys: ${Object.keys(schema).join(", ")})`,
        );
        continue;
      }
      if (!validate(value)) {
        defaultsErrors.push(
          `  - ${path}.${key}: ${JSON.stringify(value)} is not a valid value`,
        );
        continue;
      }
      resolved[key] = value;
    }
    componentDefaults[jsonKey] = resolved;
  }
  if (defaultsErrors.length > 0) {
    console.error(
      `\ngenerate-design-tokens: build.config.yaml has invalid defaults.* value(s):\n` +
        defaultsErrors.join("\n") +
        "\n\nSee COMPONENT_DEFAULTS_SCHEMA in scripts/generate-design-tokens.mjs for the full list of keys/values each section accepts.\n",
    );
    process.exit(1);
  }
  if (Object.keys(componentDefaults).length > 0) {
    jsonConfig.componentDefaults = componentDefaults;
  }

  const jsonOutput = JSON.stringify(jsonConfig, null, 2);
  writeFileSync(JSON_OUTPUT, `${jsonOutput}\n`);
  console.log(
    `generate-design-tokens: wrote config to src/shared/generated-config.json`,
  );
}

main();
