import { type ReactNode, useState } from "react";
import { RotateCw } from "../../shared/icons/react";

/**
 * Remounts its children (via a changing `key`) on demand - the only way
 * to re-trigger a scroll/mount-triggered effect (Figure's `loadAnimation`
 * plays once, on scroll into view) from a static docs page without the
 * reader having to scroll the demo out of view and back. Purely a
 * documentation affordance; not part of the library's own runtime.
 */
export function Replay({ children }: { children: ReactNode }) {
  const [generation, setGeneration] = useState(0);
  return (
    <div style={{ position: "relative" }}>
      <div key={generation}>{children}</div>
      <button
        type="button"
        onClick={() => setGeneration((g) => g + 1)}
        style={{
          position: "absolute",
          top: 8,
          right: 8,
          zIndex: 1,
          display: "flex",
          alignItems: "center",
          gap: "0.35rem",
          padding: "0.3rem 0.6rem",
          fontSize: "0.78rem",
          fontWeight: 600,
          color: "var(--met-color-accent)",
          background: "rgba(255,255,255,0.92)",
          border: "1px solid rgba(47,111,235,0.25)",
          borderRadius: 999,
          cursor: "pointer",
        }}
      >
        <RotateCw size={13} strokeWidth={2.5} />
        Replay
      </button>
    </div>
  );
}
