export type ProjectHeaderProps = {
  /** Start-aligned (default) or centered title and metadata. */
  align?: "start" | "center";
  /** A quiet divider line under the header. */
  divider?: boolean;
};

// `<met-project-header>` has deliberately no React component and no Shadow DOM -
// the same reasoning as `<met-text>`/`<met-project>` (see Text.tsx's and
// defineMetLightElement.ts's own header comments): the authored page
// content it wraps IS the point, and its whole visual effect is plain
// attribute-selector CSS in dokuwiki-plugin/metcomponents/inc/project.css
// (and the shared justification policy in inc/text.css), which works
// before this element ever registers.
