export type ProjectBodyProps = {
  /** Justifies the running prose (smart and responsive). */
  justify?: boolean;
  /** With `justify`: running prose only (default), or everything. */
  justifyScope?: "prose" | "all";
  /** With `justify`: the narrowest column that stays justified. */
  justifyMin?: "none" | "sm" | "md" | "lg";
  /** Sets `hyphens` on the body's text. */
  hyphens?: "auto" | "manual" | "none";
  /** Full width (default) or a comfortable reading measure for prose. */
  measure?: "none" | "reading";
};

// `<met-project-body>` has deliberately no React component and no Shadow DOM -
// the same reasoning as `<met-text>`/`<met-project>` (see Text.tsx's and
// defineMetLightElement.ts's own header comments): the authored page
// content it wraps IS the point, and its whole visual effect is plain
// attribute-selector CSS in dokuwiki-plugin/metcomponents/inc/project.css
// (and the shared justification policy in inc/text.css), which works
// before this element ever registers.
