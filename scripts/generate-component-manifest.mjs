#!/usr/bin/env node
// Generates dokuwiki-plugin/metcomponents/dist/component-manifest.json from
// the project's canonical TypeScript component contracts
// (src/contracts/*.contract.ts) - the single source of truth the PHP
// syntax plugin reads at request time (see
// dokuwiki-plugin/metcomponents/inc/component.php) to know which
// components exist, their authoring content/paragraph model, FigureGrid's
// legacy-leaf discriminator, and per-attribute security categories -
// without ANY of that ever being hand-duplicated into PHP. Adding a new
// component means adding its *.contract.ts (as already established in
// architecture overhaul phase 1) and nothing else on the PHP side - see
// design.md §50's "adding a future component normally requires no PHP
// code change" invariant.
//
// Runs at BUILD TIME ONLY (see package.json's "predev"/"prebuild"
// scripts, same as generate-design-tokens.mjs) - the manifest is a
// checked-in-at-deploy-time build artifact, not something computed at
// request time by the PHP layer itself (component.php just reads and
// caches this file).
//
// Loads the contract modules via Vite's own SSR module runner
// (`createServer({ server: { middlewareMode: true } }).ssrLoadModule`)
// rather than plain `node scripts/x.mjs` (generate-design-tokens.mjs's
// own pattern) or a new `tsx`/`ts-node` dependency: the contract files
// use extensionless relative imports (`from "./componentContract"`,
// valid under this project's bundler-mode tsconfig), which Node's own
// native TypeScript support resolves fine for type-stripping but NOT for
// module resolution (Node's ESM resolver requires explicit extensions) -
// confirmed directly, not assumed. Vite's SSR loader already implements
// the exact same resolution this project's real build already relies on,
// so this reuses it instead of introducing a second, parallel resolution
// mechanism or a new dependency.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { withSsrModules } from "./ssr.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const OUTPUT_PATH = resolve(
  ROOT,
  "dokuwiki-plugin/metcomponents/dist/component-manifest.json",
);

const SCHEMA_VERSION = 1;

/**
 * Mirrors src/contracts/componentContract.ts's `PropCoercion` union -
 * kept as a plain string literal list here (not imported) since this
 * script's whole point is being a thin, dependency-light consumer of the
 * already-loaded contract *values*, not a second place that imports
 * contract *types* (this file has no TypeScript compiler in its own
 * pipeline to check such an import against anyway - it runs as plain
 * ESM). componentContract.test.ts is what actually guards this union
 * staying in sync structurally.
 */
export const KNOWN_COERCION_KINDS = new Set([
  "string",
  "number",
  "boolean",
  "json",
  "enum",
  "numberOrAuto",
]);

/**
 * The parts of a component contract (src/contracts/componentContract.ts)
 * this script reads, and the manifest shapes it writes.
 * @typedef {{ attribute: string | false, kind: string, security: string, inheritable?: boolean, values?: readonly string[], default?: unknown, aliases?: Readonly<Record<string, unknown>> }} ContractProp
 * @typedef {{ content: string, paragraph: string, legacyLeafDiscriminators?: string[], allowedChildren?: string[], element?: string, metadata?: boolean, partOf?: string, allowedParents?: string[], onInvalid?: string, composedWhenFirstChild?: string[], requiredChildren?: string[] }} ContractDokuwiki
 * @typedef {{ name: string, tag: string, aliases?: string[], props: Record<string, ContractProp>, dokuwiki?: ContractDokuwiki }} Contract
 * @typedef {{ attribute: string, kind: string, security: string, inheritable?: true, values?: readonly string[], default?: string, aliases?: Record<string, unknown> }} ManifestAttribute
 * @typedef {{ content: string, paragraph: string, legacyLeafWhenAttributes?: string[], allowedChildren?: string[], element?: string, metadata?: boolean, partOf?: string, allowedParents?: string[], onInvalid?: string, composedWhenFirstChild?: string[], requiredChildren?: string[] }} ManifestAuthoring
 * @typedef {{ tag: string, aliases: string[], authoring: ManifestAuthoring, attributes: Record<string, ManifestAttribute> }} ManifestEntry
 */

/**
 * Converts one loaded `ComponentContract<Props>` value into its manifest
 * JSON shape. Deliberately narrow: only the fields the PHP layer
 * actually needs (design.md §51) - not events/slots/CSS
 * parts/properties, which are browser/docs-facing concerns with no PHP
 * consumer.
 * @param {Contract} contract
 * @returns {ManifestEntry}
 */
export function contractToManifestEntry(contract) {
  if (!contract.dokuwiki) {
    throw new Error(
      `generate-component-manifest: "${contract.name}" has no dokuwiki authoring metadata - every component the DokuWiki plugin can emit needs a \`dokuwiki\` block in its contract.`,
    );
  }

  /** @type {Record<string, ManifestAttribute>} */
  const attributes = {};
  for (const [propName, entry] of Object.entries(contract.props)) {
    if (!KNOWN_COERCION_KINDS.has(entry.kind)) {
      throw new Error(
        `generate-component-manifest: "${contract.name}.${propName}" has an unrecognized coercion kind "${entry.kind}".`,
      );
    }
    // Property-only props (attribute: false) have no HTML attribute for
    // PHP to ever see in wiki markup - nothing for the manifest to say
    // about them.
    if (entry.attribute === false) continue;
    /** @type {ManifestAttribute} */
    const attribute = {
      attribute: entry.attribute,
      kind: entry.kind,
      security: entry.security,
    };
    if (entry.kind === "enum" && entry.values?.length) {
      attribute.values = entry.values;
    }
    // Value aliases (`shadow="soft"` for `subtle`), resolved on the server
    // too, so the stylesheets only ever match canonical values. Spellings
    // of a boolean (`sticky="true"`) stay with the component.
    const aliases = Object.entries(entry.aliases ?? {}).filter(
      ([alias]) => !["", "true", "false"].includes(alias),
    );
    if (aliases.length > 0) attribute.aliases = Object.fromEntries(aliases);
    // Native-element components (no custom element to fall back on) read
    // their defaults here - component.php nativeElementAttrs().
    if (
      (contract.dokuwiki.element || contract.dokuwiki.metadata) &&
      typeof entry.default === "string"
    ) {
      attribute.default = entry.default;
    }
    if (entry.inheritable) attribute.inheritable = true;
    attributes[propName] = attribute;
  }

  /** @type {ManifestAuthoring} */
  const authoring = {
    content: contract.dokuwiki.content,
    paragraph: contract.dokuwiki.paragraph,
  };
  if (contract.dokuwiki.legacyLeafDiscriminators?.length) {
    authoring.legacyLeafWhenAttributes =
      contract.dokuwiki.legacyLeafDiscriminators;
  }
  if (contract.dokuwiki.allowedChildren?.length) {
    authoring.allowedChildren = contract.dokuwiki.allowedChildren;
  }
  if (contract.dokuwiki.element) {
    authoring.element = contract.dokuwiki.element;
  }
  if (contract.dokuwiki.metadata) {
    authoring.metadata = true;
  }
  if (contract.dokuwiki.partOf) {
    authoring.partOf = contract.dokuwiki.partOf;
  }
  if (contract.dokuwiki.allowedParents?.length) {
    authoring.allowedParents = contract.dokuwiki.allowedParents;
  }
  if (contract.dokuwiki.onInvalid) {
    authoring.onInvalid = contract.dokuwiki.onInvalid;
  }
  if (contract.dokuwiki.composedWhenFirstChild?.length) {
    authoring.composedWhenFirstChild = contract.dokuwiki.composedWhenFirstChild;
  }
  if (contract.dokuwiki.requiredChildren?.length) {
    authoring.requiredChildren = contract.dokuwiki.requiredChildren;
  }

  return {
    tag: contract.tag,
    aliases: contract.aliases ?? [],
    authoring,
    attributes,
  };
}

async function main() {
  // The one canonical contract list (src/contracts/registry.ts) - not
  // a hardcoded per-component import list here, which is exactly what
  // let a past version of this file and
  // generate-editor-metadata.mjs's own loader drift independently (see
  // registry.ts's own header comment).
  const { components, projectPresets } = await withSsrModules(
    ["/src/contracts/registry.ts", "/src/contracts/project.contract.ts"],
    ({ componentContracts }, { PROJECT_PRESETS }) => {
      /** @type {Record<string, ManifestEntry>} */
      const entries = {};
      for (const contract of componentContracts) {
        entries[contract.name] = contractToManifestEntry(contract);
      }
      return { components: entries, projectPresets: PROJECT_PRESETS };
    },
  );

  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    components,
    projectPresets,
  };

  // Fixed property-assignment order (not directory-listing order) keeps
  // the output byte-for-byte deterministic across machines/runs - this
  // file lives under dokuwiki-plugin/metcomponents/dist/ (gitignored,
  // like every other build artifact there - see design.md §50: "the
  // deployment unit that changes when component code changes"), so
  // determinism here is about reproducible builds/easy diffing between
  // deploys, not a git-tracked drift check the way generated-tokens.css/
  // generated-config.json's check:generated is.
  mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(
    `generate-component-manifest: wrote ${Object.keys(components).length} component(s) to dokuwiki-plugin/metcomponents/dist/component-manifest.json`,
  );
}

// Guarded the same way generate-plugin-info.mjs is: only runs the real
// (Vite-server-spinning, file-writing) generation when this file is
// executed directly, not when generate-component-manifest.test.mjs
// imports contractToManifestEntry/KNOWN_COERCION_KINDS for pure
// unit testing.
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
