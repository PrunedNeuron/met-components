#!/usr/bin/env node
// Generates two editor-tooling files from the project's canonical
// TypeScript component contracts (src/contracts/*.contract.ts), the same
// source scripts/generate-component-manifest.mjs already reads for the
// PHP-facing manifest (see that script's own header comment for why Vite's
// SSR module loader is what actually loads these files, and why this runs
// at build time only, never at request time):
//
// - dist/custom-elements.json - the "Custom Elements Manifest" (CEM)
//   v1.0.0 format (https://github.com/webcomponents/custom-elements-manifest) -
//   the closest thing to a standard machine-readable description of a
//   custom-element library, consumed by an increasing number of tools
//   (Lit's own analyzer output is this same shape; some editor
//   integrations read it directly).
// - dist/html-custom-data.json - VS Code's own "custom data" format
//   (https://github.com/microsoft/vscode-custom-data), a second, simpler
//   shape VS Code's built-in HTML/CSS language features read directly for
//   hover docs and attribute-value autocomplete when editing raw HTML (or
//   DokuWiki page source with an HTML-aware editor extension) - CEM
//   support varies by extension, but this format is what VS Code itself
//   ships support for out of the box, so both are generated from the same
//   source rather than picking just one.
//
// Deliberately excludes container/runtimeDefaults (custom-elements/defineMetElement.ts's
// own internal injected props - never part of any contract.props, so
// naturally never emitted here) and the DokuWiki authoring-only concerns
// (content/paragraph model, legacyLeafDiscriminators) the PHP-facing
// manifest cares about - this file is for a completely different
// consumer (a browser-tooling/editor author), not the DokuWiki plugin.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { withSsrModules } from "./ssr.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const DIST_DIR = resolve(ROOT, "dokuwiki-plugin/metcomponents/dist");
const CEM_OUTPUT_PATH = resolve(DIST_DIR, "custom-elements.json");
const VSCODE_OUTPUT_PATH = resolve(DIST_DIR, "html-custom-data.json");
const JSX_DTS_OUTPUT_PATH = resolve(DIST_DIR, "met-components.d.ts");
// The committed copy every generated React docs snippet is type-checked
// against (scripts/check-docs-examples.mjs); `--check` (part of
// `pnpm run check:generated`) fails when it is stale.
const JSX_DTS_COMMITTED_PATH = resolve(
  ROOT,
  "src/components/docs/generated/met-components.d.ts",
);

/**
 * The parts of a component contract (src/contracts/componentContract.ts)
 * this script reads, and the Custom Elements Manifest / VS Code custom
 * data shapes it writes.
 * @typedef {{ attribute: string | false, kind: string, description: string, values?: readonly (string | number | boolean)[], presets?: readonly string[], default?: unknown }} ContractProp
 * @typedef {{ name: string, description: string, detail?: string, cancelable?: boolean }} ContractEvent
 * @typedef {{ name: string, description: string, default?: string }} NamedDoc
 * @typedef {{ name: string, tag: string, aliases?: string[], props: Record<string, ContractProp>, events?: ContractEvent[], slots?: NamedDoc[], cssParts?: NamedDoc[], cssProperties?: NamedDoc[], dokuwiki?: { partOf?: string, element?: string, metadata?: boolean } }} Contract
 * @typedef {{ name: string, description: string, type: { text: string } }} CemEvent
 * @typedef {{ kind: string, name: string, description: string, type: { text: string }, default?: string }} CemField
 * @typedef {{ name: string, fieldName: string, description: string, type: { text: string }, default?: string }} CemAttribute
 * @typedef {{ kind: string, description: string, name: string, customElement: boolean, tagName: string, attributes: CemAttribute[], members: CemField[], events?: CemEvent[], slots?: NamedDoc[], cssParts?: NamedDoc[], cssProperties?: NamedDoc[] }} CemDeclaration
 * @typedef {{ name: string, description: string, values?: { name: string }[] }} VscodeAttribute
 */

const CEM_SCHEMA_VERSION = "1.0.0";
const VSCODE_CUSTOM_DATA_VERSION = "1.1";

/**
 * A readable TS-ish type string for one prop, derived from its contract
 * entry - `kind: "enum"` becomes a real union of its `values` (quoted
 * string literals, e.g. `"left" | "center" | "right"`), every other kind
 * maps to its obvious TS counterpart. `"json"` maps to `unknown` (its
 * real shape is component-specific and not otherwise described in the
 * contract - see e.g. FigureGrid's own `images`/`figureSpec.schema.ts`).
 * @param {Pick<ContractProp, "kind" | "values">} entry
 * @returns {string}
 */
function propTypeString(entry) {
  switch (entry.kind) {
    case "enum":
      return (
        (entry.values ?? []).map((v) => JSON.stringify(v)).join(" | ") ||
        "string"
      );
    case "boolean":
      return "boolean";
    case "number":
      return "number";
    case "json":
      return "unknown";
    case "numberOrAuto":
      return 'number | "auto"';
    default:
      return "string";
  }
}

/**
 * The exact literal default value formatted as a type string, e.g. `4` or `"left"` or `false` - `undefined` when the contract has none.
 * @param {Pick<ContractProp, "default">} entry
 * @returns {string | undefined}
 */
function propDefaultString(entry) {
  if (entry.default === undefined) return undefined;
  return JSON.stringify(entry.default);
}

/**
 * One `ComponentEventContract` -> a CEM `Event` entry - preserves as much
 * of the contract's own information as the CEM v1.0.0 schema actually has
 * a field for, rather than reducing every event to a bare `CustomEvent`
 * (what this generator used to do): `detail`, when it reads as a literal
 * TS-ish type/object shape (starts with `{`, or a single identifier like
 * `FigureDescriptor`), is embedded directly into the event's own generic
 * type text (`CustomEvent<{ index: number }>`) - the CEM schema's `Event.type`
 * is itself just free-form type text, so this is a straightforwardly
 * valid use of it, not a schema extension. `cancelable` has no dedicated
 * field in the CEM v1.0.0 `Event` schema at all, so it's folded into the
 * human-readable `description` instead, rather than inventing a
 * non-standard field a strict CEM consumer might reject.
 * @param {ContractEvent} event
 * @returns {CemEvent}
 */
function eventToCemEvent(event) {
  const looksLikeTypeShape =
    typeof event.detail === "string" &&
    (event.detail.startsWith("{") || /^[A-Za-z_$][\w$]*$/.test(event.detail));
  const typeText =
    event.detail && looksLikeTypeShape
      ? `CustomEvent<${event.detail}>`
      : "CustomEvent";
  const description = event.cancelable
    ? `${event.description} Cancelable via event.preventDefault().`
    : event.description;
  return { name: event.name, description, type: { text: typeText } };
}

/**
 * One contract -> a CEM `CustomElementDeclaration`.
 * @param {Contract} contract
 * @returns {CemDeclaration}
 */
function contractToCemDeclaration(contract) {
  /** @type {CemAttribute[]} */
  const attributes = [];
  /** @type {CemField[]} */
  const members = [];
  for (const [propName, entry] of Object.entries(contract.props)) {
    const type = { text: propTypeString(entry) };
    /** @type {CemField} */
    const fieldDoc = {
      kind: "field",
      name: propName,
      description: entry.description,
      type,
    };
    const def = propDefaultString(entry);
    if (def !== undefined) fieldDoc.default = def;
    members.push(fieldDoc);

    if (entry.attribute === false) continue;
    /** @type {CemAttribute} */
    const attrDoc = {
      name: entry.attribute,
      fieldName: propName,
      description: entry.description,
      type,
    };
    if (def !== undefined) attrDoc.default = def;
    attributes.push(attrDoc);
  }

  /** @type {CemDeclaration} */
  const declaration = {
    kind: "class",
    description: `The <${contract.tag}> custom element.`,
    name: pascalCase(contract.name),
    customElement: true,
    tagName: contract.tag,
    attributes,
    members,
  };
  if (contract.events?.length) {
    declaration.events = contract.events.map((e) => eventToCemEvent(e));
  }
  if (contract.slots?.length) {
    declaration.slots = contract.slots.map((s) => ({
      name: s.name,
      description: s.description,
    }));
  }
  if (contract.cssParts?.length) {
    declaration.cssParts = contract.cssParts.map((p) => ({
      name: p.name,
      description: p.description,
    }));
  }
  if (contract.cssProperties?.length) {
    declaration.cssProperties = contract.cssProperties.map((p) => {
      /** @type {NamedDoc} */
      const prop = { name: p.name, description: p.description };
      if (p.default !== undefined) prop.default = p.default;
      return prop;
    });
  }
  return declaration;
}

/** @param {string} kebab */
function pascalCase(kebab) {
  return kebab
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

/**
 * One contract -> every module/declaration/export entries the CEM format
 * needs for it - a declaration is shared by the canonical tag and every
 * alias (they're genuinely the same implementation - see
 * custom-elements/defineMetElement.ts, which registers one constructor
 * factory per tag but identical behavior), so each alias is its own
 * `custom-element-definition` export pointing at the same declaration
 * rather than a duplicated declaration.
 * @param {Contract} contract
 */
function contractToCemModule(contract) {
  const modulePath = `src/components/${contract.name}/${pascalCase(contract.name)}.element.ts`;
  const declaration = contractToCemDeclaration(contract);
  const tags = [contract.tag, ...(contract.aliases ?? [])];
  return {
    kind: "javascript-module",
    path: modulePath,
    declarations: [declaration],
    exports: tags.map((tag) => ({
      kind: "custom-element-definition",
      name: tag,
      declaration: { name: declaration.name, module: modulePath },
    })),
  };
}

/**
 * One contract -> a VS Code custom-data `Tag` entry - one per registered tag name (canonical + every alias), each with the identical attribute set.
 * @param {Contract} contract
 */
function contractToVscodeCustomDataTags(contract) {
  const attributes = Object.entries(contract.props)
    .filter(([, entry]) => entry.attribute !== false)
    .map(([, entry]) => {
      /** @type {VscodeAttribute} */
      const attr = {
        name: /** @type {string} */ (entry.attribute),
        description: entry.description,
      };
      if (entry.kind === "enum" && entry.values?.length) {
        attr.values = entry.values.map((v) => ({ name: String(v) }));
      } else if (entry.presets?.length) {
        attr.values = entry.presets.map((v) => ({ name: String(v) }));
      }
      return attr;
    });

  const tags = [contract.tag, ...(contract.aliases ?? [])];
  return tags.map((tag) => ({
    name: tag,
    description: `The <${contract.tag}> custom element.`,
    attributes,
  }));
}

let jsxDeclaration = "";

async function loadContracts() {
  // The one canonical contract list (src/contracts/registry.ts) - see
  // that file's own header comment for why this replaced a hardcoded
  // per-component import list that used to live here, independently of
  // (and at real risk of drifting from) generate-component-manifest.mjs's
  // own identical list.
  return withSsrModules(
    [
      "/src/contracts/registry.ts",
      "/src/components/docs/model/jsxDeclaration.ts",
    ],
    ({ componentContracts }, { generateJsxDeclaration }) => {
      jsxDeclaration = generateJsxDeclaration(componentContracts);
      return componentContracts;
    },
  );
}

/**
 * Contracts with `dokuwiki.partOf`, `element` or `metadata` are DokuWiki
 * authoring syntax only (componentContract.ts hasBrowserElement())
 * (`<met table-row>` and friends): the plugin compiles them to native HTML,
 * so there is no `<met-table-row>` custom element or module to describe.
 * They stay in the PHP manifest, which reads the registry directly.
 */
/**
 * @param {Contract[]} contracts
 * @returns {Contract[]}
 */
export function browserContracts(contracts) {
  return contracts.filter(
    ({ dokuwiki: dw }) => !dw?.partOf && !dw?.element && !dw?.metadata,
  );
}

async function main() {
  const contracts = browserContracts(await loadContracts());

  if (process.argv.includes("--check")) {
    let committed = "";
    try {
      committed = readFileSync(JSX_DTS_COMMITTED_PATH, "utf8");
    } catch {}
    if (committed !== jsxDeclaration) {
      console.error(
        "src/components/docs/generated/met-components.d.ts is out of date - run `pnpm run editor-metadata:generate`.",
      );
      process.exit(1);
    }
    console.log("generate-editor-metadata: met-components.d.ts is current");
    return;
  }

  const cem = {
    schemaVersion: CEM_SCHEMA_VERSION,
    readme: "",
    modules: contracts.map(contractToCemModule),
  };

  const vscodeCustomData = {
    version: VSCODE_CUSTOM_DATA_VERSION,
    tags: contracts.flatMap(contractToVscodeCustomDataTags),
  };

  mkdirSync(DIST_DIR, { recursive: true });
  writeFileSync(CEM_OUTPUT_PATH, `${JSON.stringify(cem, null, 2)}\n`);
  writeFileSync(
    VSCODE_OUTPUT_PATH,
    `${JSON.stringify(vscodeCustomData, null, 2)}\n`,
  );
  writeFileSync(JSX_DTS_OUTPUT_PATH, jsxDeclaration);
  mkdirSync(dirname(JSX_DTS_COMMITTED_PATH), { recursive: true });
  writeFileSync(JSX_DTS_COMMITTED_PATH, jsxDeclaration);
  console.log(
    `generate-editor-metadata: wrote ${contracts.length} component(s) to dist/custom-elements.json, dist/html-custom-data.json and met-components.d.ts`,
  );
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

export {
  contractToCemDeclaration,
  contractToCemModule,
  contractToVscodeCustomDataTags,
  eventToCemEvent,
  propDefaultString,
  propTypeString,
};
