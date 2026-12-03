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

/** The responsive measure shared by `hero` and `section`, so the two always line up. */
export const MEASURES = ["reading", "wide", "full"] as const;
export type Measure = (typeof MEASURES)[number];
