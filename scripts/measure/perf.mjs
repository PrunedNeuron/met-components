#!/usr/bin/env node
// @ts-nocheck - dev-only measurement tool: untyped JSON/CDP records.
// Runtime measurement harness for the card family and met-math.
//   node scripts/measure/perf.mjs <out.json> [--runs 5]
// Serves the built plugin dist + inc via scripts/serve-browser-test-fixtures.mjs,
// generates synthetic pages in memory and records, per scenario (median of N runs):
// LCP, CLS, long-task total, DOM node count, time until every custom element
// is upgraded, and Chromium's own ScriptDuration/LayoutDuration/RecalcStyleDuration.
// Production-shaped content: the card markup mirrors tests/fixtures/production,
// including the plugin's pre-upgrade `<img slot="met-fallback">` - without it the
// cards are bare tags until upgrade and the one big layout shift measured is an
// artifact of the page, not of the components.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

// --math-network uses real fixtures, cold contexts and gzip body sizes.
const network = process.argv.includes("--math-network");
const dist =
  process.env.BROWSER_TEST_DIST ?? "dokuwiki-plugin/metcomponents/dist";
const assets = network
  ? JSON.parse(readFileSync(`${dist}/asset-map.json`, "utf8")).mathAssets
  : [];
const PORT = 4390;
const out = process.argv[2];
const runs = Number(process.argv[process.argv.indexOf("--runs") + 1]) || 5;

const cards = (n) =>
  Array.from({ length: n }, (_, i) =>
    `<met card image="/samples/radar-${(i % 3) + 1}.svg" alt="Radar ${i}" title="Visitor ${i}" subtitle="Institute ${i}" href="/p${i}" data-start-date="2019-06-${String((i % 28) + 1).padStart(2, "0")}">
<img slot="met-fallback" src="/samples/radar-${(i % 3) + 1}.svg" alt="Radar ${i}" width="400" height="300">
<met card-section variant="metadata" label="Place">Kochi University of Technology, Japan</met>
<met card-section variant="metadata" label="Time Period">16.06.2019 – 28.06.2019</met></met>`
      .replaceAll("<met card-section", "<met-card-section")
      .replaceAll("<met card ", "<met-card ")
      .replaceAll("</met>", "</met-card-section>")
      .replace(/<\/met-card-section>$/, "</met-card-section></met-card>"),
  ).join("\n");

const pageHtml = (
  body,
) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>perf</title>
<link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/fallback.css">
<link rel="stylesheet" href="/card-grid.css"><link rel="stylesheet" href="/card-section.css"></head>
<body><main style="max-width:72rem;margin:auto">${body}</main>
<script type="module" src="/met-components.js"></script></body></html>`;

const scenarios = network
  ? { slider: null, "math-demand": null, "scholar-math": null, math: null }
  : {
      "cards-12": pageHtml(
        `<met-card-grid min-card-width="220" gap="28" card-defaults='{"variant":"flush","imageHeight":200,"hoverEffect":"lift zoom","loadAnimation":"fade-up"}'>${cards(12)}</met-card-grid>`,
      ),
      "cards-60": pageHtml(
        `<met-card-grid min-card-width="220" gap="28">${cards(60)}</met-card-grid>`,
      ),
      "cards-200": pageHtml(
        `<met-card-grid min-card-width="220" gap="28">${cards(200)}</met-card-grid>`,
      ),
      "math-inline-25": pageHtml(
        `<p>${Array.from({ length: 25 }, (_, i) => `<met-math tex="sZ_{\\mathrm{DR_{max}}}+${i}\\,\\mathrm{m}"></met-math>`).join(" and ")}</p>`,
      ),
      "math-display": pageHtml(
        `<met-math display tex="\\begin{aligned} a &= b+c \\\\ d &= \\frac{e}{f} \\end{aligned}"></met-math>`,
      ),
      "no-math-page": pageHtml("<p>No math here.</p>"),
    };

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const server = spawn("node", ["scripts/serve-browser-test-fixtures.mjs"], {
  env: {
    ...process.env,
    BROWSER_TEST_PORT: String(PORT),
    BROWSER_TEST_GZIP: network ? "1" : "",
  },
  stdio: "ignore",
});
await new Promise((r) => setTimeout(r, 1500));
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
    : {},
);
const results = {};
try {
  for (const [name, html] of Object.entries(scenarios)) {
    const samples = [];
    for (let i = 0; i < runs; i++) {
      const ctx = await browser.newContext({
        viewport: { width: 1280, height: 900 },
      });
      const page = await ctx.newPage();
      await page.route("**/perf.html", (route) =>
        route.fulfill({ contentType: "text/html", body: html }),
      );
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Performance.enable");
      await page.addInitScript(() => {
        window.__m = { lcp: 0, cls: 0, longTasks: 0 };
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) window.__m.lcp = e.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((l) => {
          for (const e of l.getEntries())
            if (!e.hadRecentInput) window.__m.cls += e.value;
        }).observe({ type: "layout-shift", buffered: true });
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) window.__m.longTasks += e.duration;
        }).observe({ type: "longtask", buffered: true });
      });
      const t0 = Date.now();
      await page.goto(
        `http://localhost:${PORT}/${network ? name : "perf"}.html`,
        {
          waitUntil: "load",
        },
      );
      if (!network)
        await page.waitForFunction(
          () =>
            [...document.querySelectorAll("*")]
              .filter((e) => e.localName.startsWith("met-"))
              .every((e) => customElements.get(e.localName)),
          null,
          { timeout: 30000 },
        );
      if (network) {
        await page.waitForLoadState("networkidle");
        if (name === "math")
          await page.locator("#inline mjx-container").waitFor();
        if (name === "math-demand")
          await page
            .locator("#slides[data-ready] met-slide[data-active]")
            .first()
            .waitFor({ state: "attached" });
      } else await page.waitForTimeout(800);
      const upgradedMs = Date.now() - t0;
      const m = await page.evaluate(() => ({
        ...window.__m,
        nodes: document.querySelectorAll("*").length,
        shadowNodes: [...document.querySelectorAll("*")].reduce(
          (n, e) =>
            n + (e.shadowRoot ? e.shadowRoot.querySelectorAll("*").length : 0),
          0,
        ),
        docHeight: document.documentElement.scrollHeight,
        overflowX:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      }));
      const metrics = Object.fromEntries(
        (await cdp.send("Performance.getMetrics")).metrics.map((x) => [
          x.name,
          x.value,
        ]),
      );
      if (network)
        Object.assign(
          m,
          await page.evaluate((files) => {
            const resources = [
              ...performance.getEntriesByType("navigation"),
              ...performance.getEntriesByType("resource"),
            ];
            const math = resources.filter(
              (e) =>
                e.name.includes("/mathjax-fonts/") ||
                (files
                  ? files.some((f) => e.name.endsWith(`/${f}`))
                  : /\/chunks\/(engine-|chtml-|FontData-)/.test(e.name)),
            );
            const bytes = (entries, re) =>
              entries.reduce(
                (total, e) => total + (re.test(e.name) ? e.encodedBodySize : 0),
                0,
              );
            return {
              mathRequests: math.length,
              mathJS: bytes(math, /\.js$/),
              mathFonts: bytes(math, /\.woff2$/),
              totalJS: bytes(resources, /\.js$/),
              totalBytes: bytes(resources, /./),
            };
          }, assets),
        );
      samples.push({
        ...m,
        upgradedMs,
        scriptMs: metrics.ScriptDuration * 1000,
        layoutMs: metrics.LayoutDuration * 1000,
        styleMs: metrics.RecalcStyleDuration * 1000,
        heapMB: metrics.JSHeapUsedSize / 1e6,
      });
      await ctx.close();
    }
    results[name] = Object.fromEntries(
      Object.keys(samples[0]).map((k) => [
        k,
        Math.round(median(samples.map((s) => s[k])) * 1000) / 1000,
      ]),
    );
    console.log(name, JSON.stringify(results[name]));
  }
} finally {
  await browser.close();
  server.kill();
}
if (out)
  writeFileSync(
    out,
    `${JSON.stringify({ runs, chromium: browser.version?.(), results }, null, 2)}\n`,
  );
