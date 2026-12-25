import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ensureElementsRegistered } from "../elementImporters";
import { hasCustomElement } from "../model/contractIndex";
import type { HNode } from "../model/hast";
import { componentNamesIn, type MountHandle, mountHNodes } from "./mountHNodes";

/**
 * Keeps `nodes` mounted in `host` as real DOM, with the real, lazily
 * registered custom elements (via the production entry points in
 * elementImporters.ts - the same modules a DokuWiki page loads).
 */
export function useMountedNodes(
  host: RefObject<HTMLElement | null>,
  nodes: HNode[],
): { error: string | null; remount: () => void } {
  const handleRef = useRef<MountHandle | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A full AST walk - only when the document changes.
  const names = useMemo(
    () => componentNamesIn(nodes).filter(hasCustomElement).sort().join(","),
    [nodes],
  );
  useEffect(() => {
    if (!names) return;
    let cancelled = false;
    ensureElementsRegistered(names.split(",")).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : `${err}`);
    });
    return () => {
      cancelled = true;
    };
  }, [names]);

  const latest = useRef(nodes);
  useLayoutEffect(() => {
    latest.current = nodes;
    if (host.current)
      handleRef.current = mountHNodes(host.current, nodes, handleRef.current);
  }, [host, nodes]);

  /** Replaces every element with a fresh one. */
  const remount = useCallback(() => {
    if (!host.current) return;
    host.current.replaceChildren();
    handleRef.current = mountHNodes(host.current, latest.current, null);
  }, [host]);

  return { error, remount };
}
