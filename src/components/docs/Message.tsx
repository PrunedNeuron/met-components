/**
 * A small inline status box - error/warning/info - shared by every docs
 * component that needs to surface a parse problem or transient status
 * next to a live example (Playground.tsx, CodeTabs.tsx). Split out of
 * Playground.tsx (where this originated as a private component) so both
 * consumers use one definition instead of two copies of the same pattern.
 */
export function Message({
  tone,
  text,
}: {
  tone: "error" | "info" | "warn";
  text: string;
}) {
  const palette = {
    error: {
      bg: "rgba(192,57,43,0.08)",
      fg: "#c0392b",
      border: "rgba(192,57,43,0.25)",
    },
    warn: {
      bg: "rgba(184,134,11,0.08)",
      fg: "#8a6d1e",
      border: "rgba(184,134,11,0.25)",
    },
    info: {
      bg: "rgba(47,111,235,0.08)",
      fg: "var(--met-color-accent, #2f6feb)",
      border: "rgba(47,111,235,0.2)",
    },
  }[tone];
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      style={{
        fontSize: "0.82rem",
        lineHeight: 1.5,
        padding: "0.6rem 0.8rem",
        borderRadius: "var(--met-radius-md, 8px)",
        background: palette.bg,
        color: palette.fg,
        border: `1px solid ${palette.border}`,
      }}
    >
      {text}
    </div>
  );
}
