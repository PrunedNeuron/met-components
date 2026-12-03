export type SeoProps = {
  /** Structured entity type; currently the supported homepage entity. */
  entity?: "ResearchProject";
  name?: string;
  program?: string;
  funder?: string;
  institution?: string;
  startDate?: string;
  endDate?: string;
  keywords?: string;
  identifier?: string;
  sameAs?: string;
  logo?: string;
  image?: string;
  socialImage?: string;
  socialImageAlt?: string;
};
