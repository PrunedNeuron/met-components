import { DESCRIPTORS } from "../descriptors";
import type { ComponentCategory } from "../descriptors/types";

/**
 * The Storybook sidebar order, derived from the documentation descriptors
 * (category and title of every component that has its own page), so a new
 * component appears in the right place without editing preview.tsx.
 *
 *   Guides / Components / <category> / <component> / Tools / Reference
 */
const CATEGORY_ORDER: ComponentCategory[] = [
  "Media",
  "Layout & content",
  "Scientific",
];

const pages = Object.values(DESCRIPTORS).filter(
  // Table parts are documented on the Table page.
  (d) => !(d.contextOf === "table"),
);

export const storySortOrder: (string | string[])[] = [
  "Guides",
  [
    "Introduction",
    "Getting started",
    "Writing a project page",
    "Cards and math: what changed",
    "Foundations",
    "Recipes",
    "Bibliography system",
    "Images and performance",
    "Case Studies",
  ],
  "Components",
  CATEGORY_ORDER.flatMap((category) => [
    category,
    pages.filter((d) => d.category === category).map((d) => d.title),
  ]) as unknown as string[],
  "Tools",
  "Reference",
];
