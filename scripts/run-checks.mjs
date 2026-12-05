#!/usr/bin/env node
// @ts-check
/**
 * Runs package.json scripts in parallel, one buffered block of output per
 * script (so logs never interleave), then a one-line summary per script.
 * Exits non-zero if any failed; every script still runs to the end, so one
 * run reports every problem.
 *
 *   node scripts/run-checks.mjs lint test typecheck
 *
 * Arguments are package.json script names, or `a+b` for scripts that must
 * run in that order (e.g. `build:bundle+check:bundle-size`).
 */
import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";

/** @param {string} script @returns {Promise<{ code: number, out: string }>} */
function run(script) {
  return new Promise((resolve) => {
    const child = spawn("pnpm", ["run", "--silent", script], {
      env: { ...process.env, FORCE_COLOR: process.env.FORCE_COLOR ?? "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => {
      out += d;
    });
    child.stderr.on("data", (d) => {
      out += d;
    });
    child.on("close", (code) => resolve({ code: code ?? 1, out }));
    child.on("error", (error) => resolve({ code: 1, out: String(error) }));
  });
}

/** @param {string} task */
async function runTask(task) {
  const start = performance.now();
  let out = "";
  for (const script of task.split("+")) {
    const result = await run(script);
    out += result.out;
    if (result.code !== 0) {
      return { task, ok: false, out, ms: performance.now() - start };
    }
  }
  return { task, ok: true, out, ms: performance.now() - start };
}

const tasks = process.argv.slice(2);
if (!tasks.length) {
  console.error("usage: run-checks.mjs <script>[+<script>...] ...");
  process.exit(2);
}

const results = await Promise.all(
  tasks.map(async (task) => {
    const result = await runTask(task);
    const status = result.ok ? "ok" : "FAILED";
    process.stdout.write(
      `\n── ${task} (${status}, ${(result.ms / 1000).toFixed(1)}s) ──\n${result.out}`,
    );
    return result;
  }),
);

console.log("\nSummary:");
for (const r of results) {
  console.log(
    `  ${r.ok ? "✓" : "✗"} ${r.task.padEnd(36)} ${(r.ms / 1000).toFixed(1)}s`,
  );
}
process.exit(results.every((r) => r.ok) ? 0 : 1);
