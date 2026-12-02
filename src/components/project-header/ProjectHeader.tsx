export type ProjectHeaderProps = {
  /** Visual treatment - `"plain"` (default) leaves the authored content as the site styles it. */
  variant?:
    | "plain"
    | "minimal"
    | "accent"
    | "banner"
    | "card"
    | "hero"
    | "split";
  /** Start-aligned (default) or centered title and metadata. */
  align?: "start" | "center";
  /** A quiet divider line under the header. */
  divider?: boolean;
  /** Small label above the title ("SPP 2115 · Phase 2"), rendered server-side. */
  eyebrow?: string;
  /** How the lines after the title (institutions, people) are set. */
  metaStyle?: "default" | "muted" | "chips";
  /** Fluid title size; unset keeps the site's own heading size. */
  titleSize?: "sm" | "md" | "lg" | "xl";
};

// `<met-project-header>` has deliberately no React component and no Shadow
// DOM - the same reasoning as `<met-text>`/`<met-project>` (see Text.tsx's
// and defineMetLightElement.ts's own header comments): the authored title
// and metadata it wraps ARE the point (search engines, the table of
// contents and assistive technology read them as ordinary page content),
// and its whole visual effect is plain attribute-selector CSS in
// dokuwiki-plugin/metcomponents/inc/project.css, which works before this
// element ever registers. Its `eyebrow` is rendered by the server
// (syntax/flow.php) so it is in the HTML before any script runs.
