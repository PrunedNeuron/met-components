export type HeroProps = {
  /** Required visible page heading; rendered as the page's heading level 1. */
  title: string;
  /** Optional short introductory line beneath the heading. */
  summary?: string;
  /** Alignment of the heading and summary. */
  align?: "start" | "center";
  /** Width preset that responds to the available page column. */
  width?: "reading" | "wide" | "full";
};

/** Light-DOM wrapper; DokuWiki's flow renderer emits the semantic heading. */
export function Hero(_props: HeroProps): null {
  return null;
}
