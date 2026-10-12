/**
 * The test-facing API of the React harness page (main.tsx), shared with the
 * Playwright specs that drive it through `page.evaluate`.
 */
export type HarnessOrder = "before" | "after";

export type HarnessApi = {
  /** Renders one element with React; returns per-prop property/attribute after upgrade. */
  render(
    order: HarnessOrder,
    tag: string,
    props: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  /** Renders a generated docs snippet and its HTML twin; returns comparable summaries. */
  compareSnippet(
    order: HarnessOrder,
    id: string,
  ): Promise<{ react: unknown[]; html: unknown[] }>;
};

declare global {
  interface Window {
    harness: HarnessApi;
  }
}
