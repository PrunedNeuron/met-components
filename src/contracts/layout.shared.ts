/**
 * Contract-entry helpers shared by the native-element layout components
 * (`hero`, `section`, `logo-grid`, `logo`). These compile on the server to
 * plain semantic HTML (`<header>`, `<section>`, `<ul>`, `<li>`) with no
 * custom element and no JavaScript; every enum prop becomes a
 * `data-<attribute>` hook resolved to its default (component.php
 * nativeElementAttrs(), mirrored by the docs compiler), which layout.css
 * styles.
 */

/** An enum prop with a fixed default and no runtime-config override. */
export const enumProp = <
  const A extends string,
  const V extends readonly string[],
>(
  attribute: A,
  values: V,
  defaultValue: V[number],
  description: string,
) =>
  ({
    attribute,
    kind: "enum",
    values,
    default: defaultValue,
    configurableDefault: false,
    inheritable: false,
    security: "none",
    description,
  }) as const;

/**
 * An enum prop with NO default: emitted as `data-<attribute>` only when
 * authored, so it can override a `variant`'s own default (explicit prop >
 * variant default - the precedence `<met project>` documents).
 */
const optionalEnumProp = <
  const A extends string,
  const V extends readonly string[],
>(
  attribute: A,
  values: V,
  description: string,
) =>
  ({
    attribute,
    kind: "enum",
    values,
    configurableDefault: false,
    inheritable: false,
    security: "none",
    description,
  }) as const;

/**
 * The page-level container appearance vocabulary, named and valued as on
 * `<met project>` (project.contract.ts) so a section and a project card are
 * styled with the same words and the same design tokens.
 */
export const CONTAINER_VARIANTS = [
  "plain",
  "card",
  "outlined",
  "elevated",
  "tinted",
] as const;
export const CONTAINER_SHADOWS = [
  "none",
  "subtle",
  "medium",
  "strong",
] as const;
export const CONTAINER_PADDINGS = ["none", "sm", "md", "lg"] as const;

/** The responsive measure shared by `hero` and `section`, so the two always line up. */
export const MEASURES = ["reading", "wide", "full"] as const;
export type Measure = (typeof MEASURES)[number];

/**
 * The frame props every section-like element shares - `<met section>` and
 * the project-section family (`project-section`, `project-body`,
 * `project-references`) - with one vocabulary and one look (layout.css
 * `.met-section`, mirrored for the light project elements in project.css).
 * `variantDefault` is `"plain"` for `<met section>`; the project sections
 * leave it unset so their `kind`/`surface` defaults still apply.
 */
export const sectionFrameProps = (options: {
  variantDefault?: (typeof CONTAINER_VARIANTS)[number];
}) =>
  ({
    variant:
      options.variantDefault === undefined
        ? optionalEnumProp(
            "variant",
            CONTAINER_VARIANTS,
            "Container appearance, the same names and looks as `<met section>` and `<met project>`: `plain` (no frame), `card` (an elevated surface with a quiet border, rounded corners and a subtle shadow), `outlined` (a stronger border, no shadow), `elevated` (no border, a medium shadow) or `tinted` (a soft accent-tinted surface). Every framed variant gets the `md` inner padding unless `padding` says otherwise. Unset, `surface` and `kind` decide (the previous behavior).",
          )
        : enumProp(
            "variant",
            CONTAINER_VARIANTS,
            options.variantDefault,
            "Container appearance, with the same names and looks as `<met project>`: `plain` (default - flows in the page with no frame), `card` (an elevated surface with a quiet border, rounded corners and a subtle shadow - one raised block, such as an overview box), `outlined` (a stronger border, no shadow), `elevated` (no border, a medium shadow) or `tinted` (a soft accent-tinted surface). Every framed variant gets the `md` inner padding unless `padding` says otherwise.",
          ),
    shadow: {
      ...optionalEnumProp(
        "shadow",
        CONTAINER_SHADOWS,
        "Overrides the variant's elevation - the `<met project>` scale (`subtle` = the card default).",
      ),
      aliases: { soft: "subtle" },
    },
    padding: optionalEnumProp(
      "padding",
      CONTAINER_PADDINGS,
      "Overrides the variant's inner padding (`md` for framed variants, `none` for `plain`) - the `<met project>` scale, fluid on phones.",
    ),
    align: enumProp(
      "align",
      ["start", "center"],
      "start",
      "Alignment of the heading (and of the content, with `center`).",
    ),
  }) as const;
