import type { ReactNode } from "react";

/**
 * One labeled demo card in a variant gallery - a live rendering of the
 * component under one specific prop value, plus the human-readable
 * explanation of exactly what that value does. Used throughout the
 * Storybook docs (Figure.mdx, FigureGrid.mdx, Math.mdx) so every listed
 * prop value gets a real demonstration next to its description, not just
 * a name in a table.
 */
export function Swatch({
  label,
  value,
  description,
  children,
}: {
  label: string;
  value?: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "0.6rem",
        padding: "1rem",
        borderRadius: "var(--met-radius-lg, 12px)",
        border: "1px solid rgba(0,0,0,0.08)",
        background: "#fff",
      }}
    >
      <div>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            gap: "0.4rem",
            flexWrap: "wrap",
          }}
        >
          <strong style={{ fontSize: "0.95rem" }}>{label}</strong>
          {value && (
            <code
              style={{
                fontSize: "0.78rem",
                background: "rgba(47,111,235,0.08)",
                color: "var(--met-color-accent)",
                padding: "0.1rem 0.4rem",
                borderRadius: 5,
              }}
            >
              {value}
            </code>
          )}
        </div>
        <p
          style={{
            margin: "0.3rem 0 0",
            fontSize: "0.86rem",
            color: "var(--met-color-text-muted)",
            lineHeight: 1.45,
          }}
        >
          {description}
        </p>
      </div>
      <div style={{ marginTop: "0.2rem" }}>{children}</div>
    </div>
  );
}

/** Grid layout wrapper for a set of <Swatch> cards. */
export function SwatchGrid({
  children,
  minWidth = 260,
}: {
  children: ReactNode;
  minWidth?: number;
}) {
  return (
    <div
      style={{
        display: "grid",
        gap: "1rem",
        gridTemplateColumns: `repeat(auto-fit, minmax(${minWidth}px, 1fr))`,
        margin: "1.25rem 0 2rem",
      }}
    >
      {children}
    </div>
  );
}
