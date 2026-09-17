#!/usr/bin/env node

import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import {
  failure,
  formatDuration,
  heading,
  printRows,
  success,
  symbols,
} from "./lib/terminal.mjs";

const [title, ...tasks] = process.argv.slice(2);

if (!title || tasks.length === 0) {
  console.error("usage: run-workflow.mjs TITLE TASK [TASK ...]");
  process.exit(2);
}

const labels = {
  "generate:tokens": "Design tokens",
  "generate:manifest": "Manifest",
  "generate:editor-metadata": "Editor metadata",
  "generate:dev": "Development artifacts",
  "generate:dist": "Distribution artifacts",
  typecheck: "TypeScript",
  "typecheck:source": "Source types",
  "typecheck:node": "Node tooling types",
  "typecheck:browser": "Browser test types",
  "build:bundle": "Vite bundle",
  "build:optimize": "Optimization",
  "check:plugin-info": "Plugin metadata",
  "check:generated": "Generated files",
  "check:bundle-size": "Bundle budgets",
  "check:static": "Static checks",
  lint: "Biome",
  "lint:md": "Markdown",
  spellcheck: "Spelling",
  test: "Unit tests",
  build: "Production build",
  check: "Repository checks",
  "test:browser": "Browser tests",
  "storybook:build": "Storybook",
};

const { scripts } = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);

function nestedWorkflow(command) {
  const match = command.match(
    /^node scripts\/run-workflow\.mjs (\S+) (\S+(?: \S+)*)$/,
  );
  return match ? { title: match[1], tasks: match[2].split(" ") } : null;
}

function runCommand(command, task, rootTitle) {
  const env = { ...process.env };

  // `check` has already produced and validated a fresh build. Standalone
  // `test:browser` still rebuilds, so stale output can never be tested by
  // accident; only the composed Verification workflow reuses that build.
  if (rootTitle === "Verification" && task === "test:browser") {
    env.BROWSER_TEST_SKIP_BUILD = "1";
  }

  return new Promise((resolve) => {
    const child = spawn(command, {
      env,
      shell: true,
      stdio: "inherit",
    });
    child.on("error", (error) => resolve({ code: 1, error }));
    child.on("exit", (code, signal) => resolve({ code: code ?? 1, signal }));
  });
}

async function runWorkflow(workflowTitle, workflowTasks, rootTitle) {
  heading(workflowTitle);
  const workflowStarted = performance.now();
  const results = [];

  for (const task of workflowTasks) {
    const command = scripts[task];
    if (!command) {
      failure(`Unknown package script: ${task}`);
      return 2;
    }

    const started = performance.now();
    const nested = nestedWorkflow(command);
    const result = nested
      ? { code: await runWorkflow(nested.title, nested.tasks, rootTitle) }
      : await runCommand(command, task, rootTitle);
    const duration = performance.now() - started;
    results.push([
      labels[task] ?? task,
      `${symbols.success}  ${formatDuration(duration)}`,
    ]);

    if (result.code !== 0) {
      if (result.error) console.error(result.error);
      if (result.signal)
        console.error(`Process terminated by ${result.signal}.`);
      failure(
        `${labels[task] ?? task} failed after ${formatDuration(duration)}`,
      );
      return result.code;
    }
  }

  console.log();
  printRows(results);
  success(
    `${workflowTitle} completed in ${formatDuration(performance.now() - workflowStarted)}`,
  );
  return 0;
}

process.exitCode = await runWorkflow(title, tasks, title);
