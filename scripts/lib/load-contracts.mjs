import { createServer } from "vite";

/** Load the canonical TypeScript contract registry through Vite's resolver. */
export async function loadContracts() {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { componentContracts } = await server.ssrLoadModule(
      "/src/contracts/registry.ts",
    );
    return componentContracts;
  } finally {
    await server.close();
  }
}
