export function cacheKey(tex: string, display: boolean): string;
export function extractMath(
  source: string,
): { tex: string; display: boolean; tag: boolean }[];
export function configFingerprint(config?: Record<string, unknown>): string;
export function prerender(files: string[]): Promise<{
  cache: Record<string, string>;
  failed: number;
  numbered: number;
}>;
