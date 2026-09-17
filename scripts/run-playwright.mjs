#!/usr/bin/env node

import { spawn } from "node:child_process";

const executable =
  process.platform === "win32" ? "playwright.cmd" : "playwright";
const env = { ...process.env };

// Playwright forces color in its web-server and worker subprocesses. Leaving a
// non-empty NO_COLOR beside that setting makes Node warn once per subprocess.
// Translate the standard request to the explicit controls Playwright honors.
if ("NO_COLOR" in env) {
  env.NO_COLOR = "";
  env.FORCE_COLOR = "0";
  env.DEBUG_COLORS = "0";
}

const child = spawn(executable, ["test", ...process.argv.slice(2)], {
  env,
  stdio: "inherit",
});

child.on("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  if (signal) console.error(`Playwright terminated by ${signal}.`);
  process.exitCode = code ?? 1;
});
