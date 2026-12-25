import {
  buildCitationParts,
  type CitationMode,
  parseAuthorName,
  type ReferenceMetadata,
} from "../../../shared/referenceMetadata";
import { fold } from "../../../shared/referenceResolve";
import { el, type HElement, type HNode, txt } from "./hast";

/** A compiled `<met-reference>`, as a citation finds it. */
export type CompiledReference = {
  id: string;
  metadata: ReferenceMetadata;
};

type Entry = CompiledReference & {
  at: number;
  tab: HElement | undefined;
  list: HElement | undefined;
};

type Place = { at: number; tab: HElement | undefined };

const attr = (node: HElement, name: string): string | undefined =>
  node.attrs.find(([key]) => key === name)?.[1] ?? undefined;

const targets = (ref: string) => ref.split(/[\t\n\f\r ,]+/).filter(Boolean);

/** A caption's citation in an attribute, as safeAttrs() compiles it. */
const CAPTION_CITE = /<met-cite\b[^<>]*>/g;

/**
 * Citations over the compiled page - inc/citation.php: an author-year key
 * (`ref="kotsche-2025"`) becomes its reference's id, and a citation without
 * its own `text` gets its label before any script runs.
 */
export function resolveCitations(
  nodes: HNode[],
  ids: ReadonlySet<string>,
  compiled: ReadonlyMap<HElement, CompiledReference>,
  ambiguousNote: () => HNode,
): void {
  const entries: Entry[] = [];
  const cites: { node: HElement; siblings: HNode[]; place: Place }[] = [];
  const captions: { attribute: [string, string | null]; place: Place }[] = [];
  let at = 0;
  const visit = (
    siblings: HNode[],
    tab: HElement | undefined,
    list: HElement | undefined,
  ) => {
    for (const node of siblings) {
      if (node.type !== "element") continue;
      at += 1;
      const place = { at, tab };
      const reference = compiled.get(node);
      if (reference?.id) entries.push({ ...reference, ...place, list });
      if (node.tag === "met-cite") cites.push({ node, siblings, place });
      for (const attribute of node.attrs)
        if (attribute[1]?.includes("<met-cite"))
          captions.push({ attribute, place });
      visit(
        node.children,
        node.tag === "met-tab" ? node : tab,
        node.tag === "met-bibliography" ? node : list,
      );
    }
  };
  visit(nodes, undefined, undefined);

  const byId = new Map<string, ReferenceMetadata>();
  for (const { id, metadata } of entries)
    if (!byId.has(id)) byId.set(id, metadata);

  const withIds = (ref: string, scope: string, place: Place) => {
    let ambiguous = false;
    let changed = false;
    const out = targets(ref).map((target) => {
      if (ids.has(target)) return target;
      const found = find(entries, target, scope, place);
      if (found === "ambiguous") ambiguous = true;
      else if (found !== undefined) {
        changed = true;
        return found;
      }
      return target;
    });
    return { ref: changed ? out.join(" ") : ref, ambiguous };
  };

  for (const { node, siblings, place } of cites) {
    const result = withIds(
      attr(node, "ref") ?? "",
      (attr(node, "scope") ?? "").trim(),
      place,
    );
    node.attrs = node.attrs.map(([name, value]) =>
      name === "ref" ? [name, result.ref] : [name, value],
    );
    // Caption bodies carry no fallback of their own (compileInlineCaptionBody()).
    if (node.children.length > 0)
      node.children = label(node, targets(result.ref), byId) ?? node.children;
    if (result.ambiguous && node.children.length > 0)
      siblings.splice(siblings.indexOf(node) + 1, 0, ambiguousNote());
  }
  for (const { attribute, place } of captions)
    attribute[1] = (attribute[1] ?? "").replace(CAPTION_CITE, (tag) => {
      const scope = / scope="([^"]*)"/.exec(tag)?.[1] ?? "";
      return tag.replace(
        / ref="([^"]*)"/,
        (_match, ref: string) => ` ref="${withIds(ref, scope, place).ref}"`,
      );
    });
}

const link = (id: string, value: string): HNode =>
  el(
    "a",
    [
      ["slot", "met-fallback"],
      ["href", `#${id}`],
    ],
    [txt(value)],
  );

/** The citation's own link (or links) - component.php inlineFallback(). */
function label(
  node: HElement,
  ids: string[],
  byId: ReadonlyMap<string, ReferenceMetadata>,
): HNode[] | undefined {
  const text = (attr(node, "text") ?? "").trim();
  if (text !== "") return ids[0] ? [link(ids[0], text)] : undefined;
  if (!ids.some((id) => byId.has(id))) return undefined;
  const mode = attr(node, "mode");
  return buildCitationParts(
    ids.map((id) => byId.get(id) ?? { id }),
    {
      mode: ["narrative", "bare", "author", "year"].includes(mode ?? "")
        ? (mode as CitationMode)
        : "parenthetical",
      collapse: attr(node, "collapse") !== "none",
      prefix: attr(node, "prenote")?.trim() || undefined,
      suffix: attr(node, "postnote")?.trim() || undefined,
    },
  ).map((part) =>
    part.kind === "link" ? link(part.target, part.value) : txt(part.value),
  );
}

function find(
  entries: readonly Entry[],
  key: string,
  scope: string,
  { at, tab }: Place,
): string | "ambiguous" | undefined {
  const wanted = [slug(key, PLAIN), slug(key, EXPANDED)];
  const matches = entries.filter((entry) => {
    const keys = keysOf(entry.metadata);
    return wanted.some((form) => keys.has(form));
  });
  const next = entries.find((entry) => entry.at > at && entry.tab === tab);
  const levels: ((entry: Entry) => boolean)[] = [
    (entry) =>
      scope !== "" && (entry.list ? attr(entry.list, "id") : "") === scope,
    (entry) => next !== undefined && entry.list === next.list,
    (entry) => entry.tab === tab,
    () => true,
  ];
  for (const level of levels) {
    const here = matches.filter(level);
    const [first] = here;
    if (!first) continue;
    if (here.some((entry) => !sameWork(first.metadata, entry.metadata)))
      return "ambiguous";
    return /[\s,"'<>&]/.test(first.id) ? undefined : first.id;
  }
  return undefined;
}

function sameWork(a: ReferenceMetadata, b: ReferenceMetadata): boolean {
  if (a === b) return true;
  return (["doi", "title"] as const).some((field) => {
    const value = fold(a[field] ?? "");
    return value !== "" && value === fold(b[field] ?? "");
  });
}

/** Letters with two usual spellings: "ö" is typed "o" or "oe". */
const PLAIN: Record<string, string> = {
  ä: "a",
  ö: "o",
  ü: "u",
  å: "a",
  ø: "o",
  æ: "ae",
  œ: "oe",
  ß: "ss",
};
const EXPANDED: Record<string, string> = {
  ...PLAIN,
  ä: "ae",
  ö: "oe",
  ü: "ue",
  å: "aa",
  ø: "oe",
};

function slug(value: string, spelling: Record<string, string>): string {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[äöüåøæœß]/g, (letter) => spelling[letter] ?? letter)
    .replace(/ł/g, "l")
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

/** "kotsche-2025", "kotsche-maahn-2025": the first author, or the first two or three, and the year. */
function keysOf(metadata: ReferenceMetadata): Set<string> {
  const names = (metadata.authors ?? "")
    .split(";")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "" && entry !== "\u2026")
    .map(parseAuthorName)
    .slice(0, 3);
  if (names.length === 0 && metadata.authorShort)
    names.push({ family: metadata.authorShort });
  const { year } = metadata;
  const years = year
    ? [`${year}${metadata.yearSuffix ?? ""}`, year]
    : [metadata.status || "nd"];
  const keys = new Set<string>();
  for (const spelling of [PLAIN, EXPANDED])
    for (const particle of [true, false]) {
      let author = "";
      for (const name of names) {
        const lead = particle && name.particle ? `${name.particle} ` : "";
        author += `${slug(`${lead}${name.family}`, spelling)}-`;
        for (const label of years) keys.add(author + slug(label, spelling));
      }
    }
  return keys;
}
