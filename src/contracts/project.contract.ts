import type { ProjectProps } from "../components/project/Project";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-project>` - the
 * top-level visual/container primitive for project pages (the outer
 * article/card surface from the supplied CORSIPP scholarly prototype).
 * It wraps arbitrary DokuWiki flow content and nested met-components
 * (a project heading, metadata, `<met-tabs>`, prose, figures, citations)
 * without owning any of their own concerns - see Project.mdx for the
 * recommended page structure.
 *
 * `content: "flow"` / `paragraph: "stack"` - identical shape to
 * `tab.contract.ts`/`text.contract.ts` (see either file's own comment
 * for the full mechanism): this needs to admit genuine DokuWiki document
 * flow (a heading, metadata, a `<met-tabs>` block) freely interleaved,
 * and nest every other met-component generally, not a curated per-
 * consumer list.
 *
 * Deliberately small: this component owns only the outer surface
 * (variant/width/background/shadow/border/radius/overflow/padding) - no
 * title semantics, no project metadata, no tabs behavior. A future
 * `<met-project-header>` is an explicitly separate, not-yet-built
 * component.
 */
export const projectContract = defineComponentContract<ProjectProps>()({
  name: "project",
  tag: "met-project",
  dokuwiki: {
    content: "flow",
    paragraph: "stack",
  },
  props: {
    variant: {
      attribute: "variant",
      kind: "enum",
      values: ["card", "plain"],
      default: "card",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        '`"card"` (default) is the polished CORSIPP-prototype surface (elevated background, quiet border, soft shadow, 16px radius, clipped overflow). `"plain"` disables that card appearance (transparent background, no border, no shadow, no radius requirement, visible overflow) while keeping the same semantic container/width behavior. Individual appearance props (`background`/`shadow`/`border`/`radius`/`overflow`) still override whichever this resolves to.',
    },
    width: {
      attribute: "width",
      kind: "enum",
      values: ["reading", "default", "wide", "full"],
      default: "default",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Named project-container width preset - `reading` (930px), `default` (1240px, the prototype width), `wide` (1440px), or `full` (no finite max-width). These are container widths, not prose line lengths; see `maxWidth` for an exact pixel override.",
    },
    maxWidth: {
      attribute: "max-width",
      kind: "number",
      min: 1,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Exact pixel `max-width`, overriding whatever the `width` preset resolves to. A non-positive or unparseable value is ignored (the `width` preset applies instead).",
    },
    background: {
      attribute: "background",
      kind: "enum",
      values: ["elevated", "surface", "transparent", "accent-soft"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Background surface token - `elevated` (`--met-color-surface-elevated`, the prototype default under `variant="card"`), `surface` (`--met-color-surface`), `transparent`, or `accent-soft` (a restrained `--met-color-accent` tint). For arbitrary/manual backgrounds, set the `--met-project-background` CSS custom property instead.',
    },
    shadow: {
      attribute: "shadow",
      kind: "enum",
      values: ["none", "subtle", "medium", "strong"],
      default: "subtle",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Box-shadow elevation preset. `subtle` (default) closely matches the prototype's own `0 10px 28px rgba(16, 24, 40, 0.06)`; `medium`/`strong` increase elevation progressively.",
    },
    border: {
      attribute: "border",
      kind: "enum",
      values: ["none", "subtle", "strong"],
      default: "subtle",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Outer border preset. `subtle` (default) is a quiet, theme-derived 1px neutral border.",
    },
    radius: {
      attribute: "radius",
      kind: "enum",
      values: ["none", "sm", "md", "lg", "xl"],
      default: "xl",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Corner radius preset. `xl` (default, 16px) matches the prototype; `sm`/`md`/`lg` map to the shared `--met-radius-*` design tokens.",
    },
    overflow: {
      attribute: "overflow",
      kind: "enum",
      values: ["clip", "visible"],
      default: "clip",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "`clip` (default) lets nested full-width sections (a tab strip, a hero) respect this container's own rounded corners. `visible` exists for unusual compositions.",
    },
    padding: {
      attribute: "padding",
      kind: "enum",
      values: ["none", "sm", "md", "lg"],
      default: "none",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Optional inner padding convenience for simple card pages. `none` (default) - a structured project page (hero, tabs) should normally leave this at `none` so its own sections own their spacing edge-to-edge.",
    },
  },
  cssProperties: [
    {
      name: "--met-project-max-width",
      description:
        "Exact `max-width` override - takes precedence over both the `maxWidth` prop and the `width` preset.",
    },
    {
      name: "--met-project-background",
      description:
        "Exact `background` override - takes precedence over the `background` prop/`variant` default.",
    },
    {
      name: "--met-project-border",
      description: "Exact `border` shorthand override.",
    },
    {
      name: "--met-project-radius",
      description: "Exact `border-radius` override.",
    },
    {
      name: "--met-project-shadow",
      description: "Exact `box-shadow` override.",
    },
    {
      name: "--met-project-padding",
      description: "Exact `padding` override.",
    },
  ],
});
