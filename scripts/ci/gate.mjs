#!/usr/bin/env node
// @ts-check
/**
 * The CI gate's decision (the required "CI gate" check). Every suite the
 * planner scheduled must have succeeded in its job; a suite the planner
 * skipped (a pass marker with identical inputs, or a draft) is accepted
 * with its recorded reason. A job that fails, is cancelled, or is skipped
 * without the planner having asked for that fails the gate.
 *
 * Writes `mark_<suite>=<fingerprint>` outputs for the suites that ran and
 * passed, so the workflow records their pass markers.
 */
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { SUITES } from "./plan.mjs";

/**
 * @param {Record<string, { run: boolean, reason: string, fingerprint: string }>} suites
 * @param {Record<string, { result: string }>} needs
 */
export function evaluate(suites, needs) {
  /** @type {string[]} */
  const errors = [];
  /** @type {Record<string, string>} */
  const marks = {};
  /** @type {string[]} */
  const rows = [];

  if (needs.plan?.result !== "success") {
    errors.push(`The plan job result is ${needs.plan?.result ?? "missing"}.`);
  }

  const jobs = new Set(Object.values(SUITES).map((s) => s.job));
  for (const job of jobs) {
    const result = needs[job]?.result ?? "missing";
    const scheduled = Object.entries(suites).some(
      ([name, s]) => s.run && SUITES[name]?.job === job,
    );
    if (scheduled && result !== "success") {
      errors.push(`The ${job} job result is ${result}.`);
    } else if (!scheduled && !["skipped", "success"].includes(result)) {
      errors.push(
        `The ${job} job had nothing to run, yet its result is ${result}.`,
      );
    }
  }
  for (const [name, suite] of Object.entries(SUITES)) {
    const s = suites[name];
    if (!s) {
      errors.push(`The plan has no decision for the ${name} suite.`);
      continue;
    }
    const result = needs[suite.job]?.result ?? "missing";
    if (s.run && result === "success") marks[name] = s.fingerprint;
    rows.push(
      `| ${name} | ${s.run ? (result === "success" ? "passed" : result) : "skipped"} | ${s.reason} |`,
    );
  }
  return { errors, marks, rows };
}

function main() {
  const suites = JSON.parse(process.env.SUITES || "{}");
  const needs = JSON.parse(process.env.NEEDS || "{}");
  const { errors, marks, rows } = evaluate(suites, needs);

  const summary = [
    "## CI gate",
    "",
    "| Suite | Outcome | Why |",
    "| --- | --- | --- |",
    ...rows,
    "",
    ...errors.map((e) => `- **${e}**`),
  ].join("\n");
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  }
  console.log(summary);
  for (const [name, fp] of Object.entries(marks)) {
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `mark_${name}=${fp}\n`);
    }
  }
  for (const e of errors) console.log(`::error title=CI gate::${e}`);
  if (errors.length) process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
