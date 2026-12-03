export type SectionProps = {
  heading?: string;
  headingLevel?: "2" | "3" | "4" | "5" | "6";
  label?: string;
  width?: "reading" | "wide" | "full";
  spacing?: "none" | "sm" | "md" | "lg";
  surface?: "none" | "subtle" | "rule";
};

/** Server-rendered native section wrapper; the DokuWiki renderer emits its heading and landmark. */
export function Section(_props: SectionProps): null {
  return null;
}
