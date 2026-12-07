#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

export const POST_BUILD_SCRIPTS = [
  ["scripts/generate-component-manifest.mjs"],
  ["scripts/generate-editor-metadata.mjs"],
  ["scripts/prune-unused-math-engine.mjs"],
  ["scripts/prerender-math.mjs", "--config"],
  ["scripts/build-plugin-css.mjs"],
  ["scripts/generate-asset-map.mjs"],
];

export function runPostBuild({ watch = false } = {}) {
  for (const [script, ...args] of POST_BUILD_SCRIPTS) {
    if (watch && script === "scripts/prerender-math.mjs") continue;
    const result = spawnSync(process.execPath, [script, ...args], {
      cwd: ROOT,
      stdio: "inherit",
      env: process.env,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(
        `${script} exited with status ${result.status ?? "signal"}`,
      );
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    runPostBuild();
  } catch (error) {
    console.error(`Post-build generation failed: ${String(error)}`);
    process.exitCode = 1;
  }
}
