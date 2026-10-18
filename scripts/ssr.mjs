/**
 * Loads source modules (contracts, docs fixtures, ...) for a Node script
 * through Vite's SSR loader - the same TypeScript/JSON/`?raw` resolution
 * the build uses - then closes the server.
 *
 * `configFile: false`: these modules need none of vite.config.ts's
 * plugins, and loading it ran the build-only hooks too (the MathJax font
 * copy) each time a script closed its server. `root` is pinned so a
 * script works from any working directory.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * @template T
 * @param {string[]} paths root-relative module paths, e.g. "/src/contracts/registry.ts"
 * @param {(...modules: Record<string, any>[]) => T | Promise<T>} use
 * @returns {Promise<T>}
 */
export async function withSsrModules(paths, use) {
  const server = await createServer({
    root: ROOT,
    configFile: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    const modules = [];
    for (const path of paths) modules.push(await server.ssrLoadModule(path));
    return await use(...modules);
  } finally {
    await server.close();
  }
}
