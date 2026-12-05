export function cacheKey(tex: string, display: boolean): string;
export function extractMath(
  source: string,
): { tex: string; display: boolean }[];
export function prerender(
  files: string[],
): Promise<{ cache: Record<string, string>; failed: number }>;
