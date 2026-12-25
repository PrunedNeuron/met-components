import type {
  ComponentContract,
  DokuWikiContentModel,
  DokuWikiParagraphType,
  PropContractEntry,
  PropSecurityCategory,
} from "../../../contracts/componentContract";
import { hasBrowserElement } from "../../../contracts/componentContract";
import { componentContracts } from "../../../contracts/registry";

/**
 * Read-only lookups over the canonical contract registry
 * (`src/contracts/registry.ts`) - everything the docs model, parser,
 * compiler and builder need to know about a component, derived from its
 * `ComponentContract` instead of a second, hand-maintained schema (this
 * covers every registered component).
 */

type AnyContract = ComponentContract<Record<string, unknown>>;

export type PropInfo = {
  /** camelCase prop name (React/JS property). */
  prop: string;
  /** kebab-case attribute name. */
  attribute: string;
  entry: PropContractEntry;
};

export type ComponentInfo = {
  name: string;
  tag: string;
  contract: AnyContract;
  content: DokuWikiContentModel;
  paragraph: DokuWikiParagraphType;
  /** Props that have an HTML attribute, in contract order. */
  props: PropInfo[];
  byAttribute: Map<string, PropInfo>;
  byProp: Map<string, PropInfo>;
  /** Structural part (e.g. `table-row`) with no element of its own. */
  partOf?: string;
  /** Native element a part compiles to (`thead`, `tr`, ...). */
  element?: string;
  allowedChildren?: readonly string[];
  allowedParents?: readonly string[];
  requiredChildren?: readonly string[];
  composedWhenFirstChild?: readonly string[];
  legacyLeafDiscriminators: readonly string[];
  onInvalid: "unwrap" | "suppress";
};

function buildInfo(contract: AnyContract): ComponentInfo {
  const dw = contract.dokuwiki;
  if (!dw) {
    throw new Error(`contract "${contract.name}" has no dokuwiki block`);
  }
  const props: PropInfo[] = [];
  for (const [prop, raw] of Object.entries(contract.props)) {
    const entry = raw as PropContractEntry;
    if (entry.attribute === false) continue;
    props.push({ prop, attribute: entry.attribute, entry });
  }
  return {
    name: contract.name,
    tag: contract.tag,
    contract,
    content: dw.content,
    paragraph: dw.paragraph,
    props,
    byAttribute: new Map(props.map((p) => [p.attribute, p])),
    byProp: new Map(props.map((p) => [p.prop, p])),
    partOf: dw.partOf,
    element: dw.element,
    allowedChildren: dw.allowedChildren,
    allowedParents: dw.allowedParents,
    requiredChildren: dw.requiredChildren,
    composedWhenFirstChild: dw.composedWhenFirstChild,
    legacyLeafDiscriminators: dw.legacyLeafDiscriminators ?? [],
    onInvalid: dw.onInvalid ?? "unwrap",
  };
}

const INFOS = new Map(
  componentContracts.map((contract) => [contract.name, buildInfo(contract)]),
);

/** Every registered component name, in registry order. */
export const COMPONENT_NAMES: readonly string[] = componentContracts.map(
  (c) => c.name,
);

export function componentInfo(name: string): ComponentInfo | undefined {
  return INFOS.get(name);
}

export function requireInfo(name: string): ComponentInfo {
  const info = INFOS.get(name);
  if (!info) throw new Error(`Unknown component "${name}"`);
  return info;
}

/** Components that have a real browser custom element (see hasBrowserElement()). */
export function hasCustomElement(name: string): boolean {
  const info = INFOS.get(name);
  return info !== undefined && hasBrowserElement(info.contract);
}

/** Tag names (canonical + aliases) of every browser custom element. */
export function customElementTags(): string[] {
  const tags: string[] = [];
  for (const contract of componentContracts) {
    if (!hasBrowserElement(contract)) continue;
    tags.push(contract.tag, ...(contract.aliases ?? []));
  }
  return tags;
}

const NAME_BY_TAG = new Map<string, string>(
  componentContracts.flatMap((contract) =>
    [contract.tag, ...(contract.aliases ?? [])].map(
      (tag) => [tag, contract.name] as [string, string],
    ),
  ),
);

/** contract name for a `met-*` or alias tag, if any. Called for every
 * element node the printers and the preview mount walk. */
export function nameForTag(tag: string): string | undefined {
  return NAME_BY_TAG.get(tag.toLowerCase());
}

export function securityOf(
  name: string,
  attribute: string,
): PropSecurityCategory {
  return INFOS.get(name)?.byAttribute.get(attribute)?.entry.security ?? "none";
}

/**
 * An accepted alternative spelling of an enum value as its canonical value
 * (component.php canonicalValue()); anything else unchanged.
 */
export function canonicalValue(
  name: string,
  attribute: string,
  value: string,
): string {
  const aliases = INFOS.get(name)?.byAttribute.get(attribute)?.entry.aliases;
  const key = value.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "");
  // Spellings of a boolean stay with the component (see the manifest).
  if (!aliases || ["", "true", "false"].includes(key)) return value;
  return Object.hasOwn(aliases, key) ? String(aliases[key]) : value;
}

/**
 * The DokuWiki syntax mode a component's authoring shape compiles
 * through - mirrors `modeNameForAuthoring()` in
 * `dokuwiki-plugin/metcomponents/inc/component.php`.
 */
export type SyntaxMode =
  | "leaf"
  | "inline"
  | "container"
  | "rich"
  | "flow"
  | "cell";

export function syntaxModeOf(info: ComponentInfo): SyntaxMode | null {
  const { content, paragraph } = info;
  if (content === "leaf" && paragraph === "block") return "leaf";
  if (content === "leaf" && paragraph === "normal") return "inline";
  if (content === "components" && paragraph === "block") return "container";
  if (content === "rich" && paragraph === "block") return "rich";
  if (content === "flow" && paragraph === "stack") return "flow";
  if (content === "phrasing" && paragraph === "block") return "cell";
  return null;
}

/**
 * Syntax modes a `components` container accepts nested inside it - the
 * union over every container's `allowedChildren`, mapped to modes, plus
 * the container mode itself (`nestableModes()` in `syntax/container.php`).
 * A component whose mode is in this set is *parsed* inside any container
 * even when that specific container does not allow it; validity is a
 * separate, later check (see compile.ts).
 */
export const CONTAINER_NESTABLE_MODES: ReadonlySet<SyntaxMode> = (() => {
  const modes = new Set<SyntaxMode>(["container"]);
  for (const info of INFOS.values()) {
    if (syntaxModeOf(info) !== "container") continue;
    for (const child of info.allowedChildren ?? []) {
      const childInfo = INFOS.get(child);
      const mode = childInfo ? syntaxModeOf(childInfo) : null;
      if (mode) modes.add(mode);
    }
  }
  return modes;
})();

/** Names of inline (`leaf`/`normal`) components - math, cite, xref. */
export const INLINE_COMPONENT_NAMES: readonly string[] = [...INFOS.values()]
  .filter((info) => syntaxModeOf(info) === "inline")
  .map((info) => info.name);

/** Whether this container is "strict" - stray text in it is reported (`isStrictContainer()`). */
export function isStrictContainer(info: ComponentInfo): boolean {
  return (
    info.onInvalid === "suppress" ||
    (info.composedWhenFirstChild?.length ?? 0) > 0
  );
}
