/**
 * Optional RUNTIME override for component prop defaults (see
 * shared/componentDefaults.ts for the full precedence chain). Build time
 * already bakes a complete, sane set of defaults into every bundle - this
 * is purely an extra, optional layer on top, for a site operator who wants
 * to change a default (e.g. turn `lightbox` back off site-wide, or change
 * the default `columns`) WITHOUT rebuilding or redeploying the JS bundle.
 *
 * How it works: on first use, this module fetches a `config.yaml` sitting
 * NEXT TO the deployed `met-components.js` bundle (same directory, same
 * origin - no CORS concerns) and merges whatever it finds over the
 * build-time defaults. If that file doesn't exist (the common case - most
 * deployments never create one), the fetch 404s and this silently falls
 * back to the build-time defaults, exactly as if this module didn't exist
 * at all. Nothing ever blocks on this: every component renders immediately
 * with whatever the current snapshot is (hardcoded + build-time layers);
 * `componentDefaults.ts`'s `useFigureDefaults`/`useFigureGridDefaults`
 * hooks (via `subscribeRuntimeConfig` below) re-render any already-mounted
 * component automatically if/when the fetch resolves afterward - in
 * practice this almost always resolves well before anything on the page
 * mounts, since it starts the instant bootstrap.ts runs, so there is no
 * visible flicker.
 *
 * `config.yaml` shape: the exact same `frame`/`figure`/`figure-grid`
 * sections as build.config.yaml's `defaults:` block (see that file's own
 * comment), just WITHOUT the `defaults:` wrapper key - a config.yaml is
 * nothing but defaults, so the wrapper would be redundant. Example:
 *
 *   frame:
 *     lightbox: false
 *   figure-grid:
 *     columns: 4
 *
 * Parsing: a tiny bundled parser handles a deliberately small YAML
 * SUBSET - nested mappings and scalar values (strings, numbers, booleans,
 * null) only. No lists, no multiline strings, no anchors/tags/flow
 * collections. This project already depends on js-yaml for the build-time
 * side (scripts/generate-design-tokens.mjs, Node-only, never shipped to
 * the browser) - pulling that same full parser into every page's JS bundle
 * just to parse a handful of flat key/value pairs would cost real bytes
 * for a feature most deployments never use. If a future config.yaml ever
 * needs real YAML (lists, multiline, etc.), upgrade this parser then,
 * deliberately - not preemptively.
 */

type ScalarValue = string | number | boolean | null;
type YamlNode = { [key: string]: ScalarValue | YamlNode };

class RuntimeYamlParseError extends Error {}

function parseScalar(raw: string): ScalarValue {
  const s = raw.trim();
  if (
    (s.startsWith('"') && s.endsWith('"') && s.length >= 2) ||
    (s.startsWith("'") && s.endsWith("'") && s.length >= 2)
  ) {
    return s.slice(1, -1);
  }
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "null" || s === "~" || s === "") return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

/**
 * Parses the deliberately small YAML subset described above. Throws
 * `RuntimeYamlParseError` on anything it doesn't understand (a tab, a
 * list, a malformed line) - the caller treats that as "config.yaml exists
 * but is broken" and warns once, rather than silently applying a
 * half-parsed result.
 */
export function parseRuntimeYaml(text: string): YamlNode {
  const root: YamlNode = {};
  const stack: { indent: number; node: YamlNode }[] = [
    { indent: -1, node: root },
  ];
  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    if (rawLine.includes("\t")) {
      throw new RuntimeYamlParseError("tabs are not supported - use spaces");
    }
    const trimmed = rawLine.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;

    const indent = rawLine.length - rawLine.trimStart().length;
    const match = /^([A-Za-z0-9_-]+):(.*)$/.exec(trimmed);
    if (!match) {
      throw new RuntimeYamlParseError(`unparseable line: "${rawLine}"`);
    }
    const [, key, rest] = match as unknown as [string, string, string];

    while (
      stack.length > 1 &&
      (stack[stack.length - 1] as { indent: number }).indent >= indent
    ) {
      stack.pop();
    }
    // Never empty: the initial root entry (indent -1) is only ever popped
    // when stack.length > 1, so one element always remains, and its
    // indent (-1) is always less than any real line's (>=0) - meaning the
    // loop above always leaves `parent.indent < indent`. This parser is
    // deliberately lenient about exactly how much a line is indented
    // relative to its parent, only enforcing that it's indented at all -
    // see this file's own header comment on why a small, forgiving
    // subset is enough for this project's flat, hand-written config.yaml.
    const parent = stack[stack.length - 1] as {
      indent: number;
      node: YamlNode;
    };

    const valuePart = rest.replace(/\s+#.*$/, "").trim();
    if (valuePart === "") {
      const child: YamlNode = {};
      parent.node[key] = child;
      stack.push({ indent, node: child });
    } else {
      parent.node[key] = parseScalar(valuePart);
    }
  }

  return root;
}

// --- fetch-once, fire-and-forget loader -----------------------------

export type RuntimeComponentDefaults = {
  frame?: Record<string, ScalarValue>;
  figure?: Record<string, ScalarValue>;
  figureGrid?: Record<string, ScalarValue>;
};

let state: RuntimeComponentDefaults = {};
// Bumped once, synchronously with `state` itself, whenever the fetch
// resolves with real overrides - `componentDefaults.ts` uses this (not
// object identity on `state`) to know when its own memoized, merged
// snapshot needs recomputing. useSyncExternalStore requires getSnapshot()
// to return a STABLE reference across calls unless the underlying data
// actually changed; without a version to gate on, a merge recomputed
// fresh on every call would return a new object every render and loop
// forever (confirmed: this was a real infinite-render bug caught by this
// project's own test suite before this comment was written).
let version = 0;
let configBaseUrl: string | undefined;
let loadStarted = false;
const listeners = new Set<() => void>();

function notify(): void {
  version += 1;
  for (const listener of listeners) listener();
}

/** useSyncExternalStore-compatible subscribe function. */
export function subscribeRuntimeConfig(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function getRuntimeComponentDefaults(): RuntimeComponentDefaults {
  return state;
}

export function getRuntimeConfigVersion(): number {
  return version;
}

/**
 * Records where `met-components.js` itself was loaded from, so
 * `config.yaml` can be resolved relative to THAT (the deployed dist/
 * directory) rather than the page's own URL (an arbitrary wiki path that
 * has nothing to do with where the plugin's assets live). Called once by
 * bootstrap.ts, as early as possible.
 */
export function setRuntimeConfigBaseUrl(scriptUrl: string | undefined): void {
  if (scriptUrl) configBaseUrl = scriptUrl;
}

function resolveConfigUrl(): string {
  // Falls back to this module's own chunk URL - correct for Storybook/
  // tests/direct embedding without bootstrap.ts, even though that chunk
  // may not sit at the real dist root (the fetch below just 404s quietly
  // in that case, same as "no config.yaml deployed").
  return new URL("config.yaml", configBaseUrl ?? import.meta.url).href;
}

const KNOWN_SECTIONS = ["frame", "figure", "figure-grid"] as const;
const SECTION_JSON_KEY: Record<
  (typeof KNOWN_SECTIONS)[number],
  keyof RuntimeComponentDefaults
> = {
  frame: "frame",
  figure: "figure",
  "figure-grid": "figureGrid",
};

function extractComponentDefaults(parsed: YamlNode): RuntimeComponentDefaults {
  const result: RuntimeComponentDefaults = {};
  for (const section of KNOWN_SECTIONS) {
    const value = parsed[section];
    if (value === undefined || value === null) continue;
    if (typeof value !== "object") {
      console.warn(
        `met-components: config.yaml's "${section}" must be a mapping - ignored.`,
      );
      continue;
    }
    const plain: Record<string, ScalarValue> = {};
    for (const [key, v] of Object.entries(value)) {
      if (v !== null && typeof v === "object") {
        console.warn(
          `met-components: config.yaml's "${section}.${key}" must be a plain value - ignored.`,
        );
        continue;
      }
      plain[key] = v;
    }
    result[SECTION_JSON_KEY[section]] = plain;
  }
  return result;
}

/**
 * Kicks off the fetch exactly once per page (idempotent across repeated
 * calls/module re-imports). Fire-and-forget - callers never await this;
 * `getRuntimeComponentDefaults`/`subscribeRuntimeConfig` above are how
 * the result actually reaches rendering code.
 */
export function loadRuntimeConfig(): void {
  if (loadStarted) return;
  loadStarted = true;

  fetch(resolveConfigUrl())
    .then((res) => {
      if (!res.ok) return null; // 404 (no config.yaml deployed) - the expected common case, nothing to warn about.
      return res.text();
    })
    .then((text) => {
      if (text === null) return;
      try {
        state = extractComponentDefaults(parseRuntimeYaml(text));
        notify();
      } catch (err) {
        console.warn(
          `met-components: config.yaml was found but could not be parsed (${err instanceof Error ? err.message : String(err)}) - ignoring it, using build-time defaults instead.`,
        );
      }
    })
    .catch(() => {
      // Network error, or fetch unsupported in this environment (very old
      // browser, some test runners) - same graceful fallback as a 404.
    });
}
