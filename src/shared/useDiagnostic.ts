import { useEffect } from "react";

/**
 * Logs an authoring diagnostic once per distinct message for a component
 * instance - not on every render, which (image load, lightbox, hover, a
 * parent sync) would repeat the same warning many times. Pass a falsy
 * message when there is nothing to report.
 */
export function useDiagnostic(
  level: "warn" | "error",
  message: string | false | null | undefined,
): void {
  useEffect(() => {
    if (message) console[level](message);
  }, [level, message]);
}
