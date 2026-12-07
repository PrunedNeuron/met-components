#!/usr/bin/env node
// @ts-check
import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";
import process from "node:process";

const tasks = process.argv.slice(2);
if (!tasks.length) {
  console.error(
    "Usage: node scripts/run-checks.mjs <script>[+<script>...] ...",
  );
  process.exit(2);
}
const color =
  process.stdout.isTTY &&
  !process.env.NO_COLOR &&
  process.env.FORCE_COLOR !== "0";
/** @param {string} code @param {string} value */
const paint = (code, value) =>
  color ? `\u001b[${code}m${value}\u001b[0m` : value;
/** @param {number} ms */
const duration = (ms) =>
  ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
const limit = Math.max(
  1,
  Math.min(Number(process.env.CHECK_JOBS) || 4, tasks.length),
);
const results = new Array(tasks.length);
let cursor = 0;
let stopped = false;
const children = new Set();
/** @param {NodeJS.Signals} signal */
function stop(signal) {
  stopped = true;
  for (const child of children) child.kill(signal);
}
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
/** @param {string} task */
async function runTask(task) {
  const start = performance.now();
  let out = "";
  for (const script of task.split("+")) {
    if (stopped)
      return {
        task,
        code: 1,
        out: `${out}Cancelled.\n`,
        ms: performance.now() - start,
      };
    const child = spawn("pnpm", ["run", "--silent", script], {
      env: { ...process.env, FORCE_COLOR: color ? "1" : "0" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.add(child);
    child.stdout.on("data", (d) => {
      out += d;
    });
    child.stderr.on("data", (d) => {
      out += d;
    });
    const code = await new Promise((resolve) => {
      child.on("close", (c) => resolve(c ?? 1));
      child.on("error", (e) => {
        out += `${e.message}\n`;
        resolve(1);
      });
    });
    children.delete(child);
    if (code !== 0) return { task, code, out, ms: performance.now() - start };
  }
  return { task, code: 0, out, ms: performance.now() - start };
}
await Promise.all(
  Array.from({ length: limit }, async () => {
    while (cursor < tasks.length) {
      const i = cursor++;
      results[i] = await runTask(tasks[i]);
    }
  }),
);
for (const result of results) {
  const label = result.code === 0 ? paint("32", "PASS") : paint("31", "FAIL");
  process.stdout.write(
    `\n${paint("1", `── ${result.task} · ${label} · ${duration(result.ms)} ──`)}\n`,
  );
  if (result.out.trim()) process.stdout.write(`${result.out.trimEnd()}\n`);
}
const failed = results.filter((r) => r.code !== 0);
const summary = {
  ok: failed.length === 0,
  passed: results.length - failed.length,
  failed: failed.map(({ task, code }) => ({ task, code })),
  durationMs: Math.round(results.reduce((sum, r) => sum + r.ms, 0)),
};
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import("node:fs");
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `## Check summary\n\n${summary.ok ? "✅" : "❌"} ${summary.passed}/${results.length} tasks passed\n\n| Task | Result | Duration |\n|---|---:|---:|\n${results.map((r) => `| ${r.task} | ${r.code === 0 ? "PASS" : "FAIL"} | ${duration(r.ms)} |`).join("\n")}\n`,
  );
}
if (process.env.CHECKS_JSON === "1")
  process.stdout.write(`${JSON.stringify(summary)}\n`);
process.stdout.write(
  `${paint("1", "Summary")}  ${summary.passed}/${results.length} passed; ${failed.length} failed\n`,
);
process.exitCode = failed.length ? 1 : 0;
