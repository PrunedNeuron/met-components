import { lazy, Suspense } from "react";
import profiles from "../../../shared/bibliographyProfiles.json";
import rules from "../../../shared/bibliographyRules.json";
import { BLOCKER_DOCS } from "../../../shared/referenceBlockers";
import { EXPORT_TYPES } from "../../../shared/referenceExport";
import { SpecTable } from "./DocBlocks";

/**
 * Specification tables for the Bibliography system guide, rendered from
 * the files the extractor and exporters run on (bibliographyRules.json,
 * bibliographyProfiles.json, referenceBlockers.ts, referenceExport.ts), so
 * the documentation cannot drift from the behaviour.
 */

const FIELD_ATTRIBUTES: Record<string, string> = {
  authors: "authors",
  year: "year",
  status: "status",
  title: "publication-title",
  containerTitle: "container-title",
  volume: "volume",
  pages: "pages",
  doi: "doi",
  url: "url",
  publisher: "publisher",
  isbn: "isbn",
  number: "number",
  editor: "editor",
};

const attr = (field: string) =>
  field
    .split("|")
    .map((f) => `\`${FIELD_ATTRIBUTES[f] ?? f}\``)
    .join(" or ");

/** What extraction could not use: every code, its cause and its fix. */
export function BlockerTable() {
  return (
    <SpecTable
      head={["Reason", "Cause", "How to get a generated entry"]}
      rows={Object.values(BLOCKER_DOCS).map((doc) => [
        `\`${doc.label}\``,
        doc.trigger,
        doc.fix,
      ])}
    />
  );
}

/** The fields each entry type needs before it can be generated. */
export function RequiredFieldsTable() {
  const required = profiles.required as Record<
    string,
    { all?: string[]; anyOf?: string[] } | string
  >;
  return (
    <SpecTable
      head={["type", "Needs all of", "And one of"]}
      rows={Object.entries(required)
        .filter(
          ([type, spec]) => type !== "$comment" && typeof spec === "object",
        )
        .map(([type, spec]) => {
          const profile = spec as { all?: string[]; anyOf?: string[] };
          return [
            `\`${type}\``,
            (profile.all ?? []).map(attr).join(", "),
            (profile.anyOf ?? []).map(attr).join(", ") || "-",
          ];
        })}
    />
  );
}

/** Status phrases the extractor recognises and the `status` they set. */
export function StatusTable() {
  const statuses = rules.statuses as Record<string, string>;
  const byStatus = new Map<string, string[]>();
  for (const [phrase, status] of Object.entries(statuses))
    byStatus.set(status, [...(byStatus.get(status) ?? []), phrase]);
  return (
    <SpecTable
      head={["status", "Recognised in the text as"]}
      rows={[...byStatus].map(([status, phrases]) => [
        `\`${status}\``,
        phrases.map((p) => `"${p}"`).join(", "),
      ])}
    />
  );
}

/** How each `type` is exported. */
export function ExportTypeTable() {
  return (
    <SpecTable
      head={["type", "BibTeX", "RIS", "CSL-JSON"]}
      rows={Object.entries(EXPORT_TYPES).map(([type, map]) => [
        `\`${type}\``,
        `\`@${map.bibtex ?? type}\``,
        `\`${map.ris}\``,
        `\`${map.csl}\``,
      ])}
    />
  );
}

/** Site-wide defaults of every presentation setting. */
export function PresentationDefaultsTable() {
  const kebab = (name: string) =>
    name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  return (
    <SpecTable
      head={["Attribute", "Default", "Site configuration key"]}
      rows={Object.entries(profiles.presentationDefaults).map(
        ([key, value]) => [
          `\`${kebab(key)}\``,
          `\`${value}\``,
          `\`components.bibliography.${key}\``,
        ],
      )}
    />
  );
}

const LazyLab = lazy(() =>
  import("./ReferenceLab").then((m) => ({ default: m.ReferenceLab })),
);

/** The Reference lab, loaded only on the pages that show it. */
export function ReferenceLabBlock({ initial }: { initial?: number }) {
  return (
    <Suspense fallback={<p>Loading the Reference lab...</p>}>
      <LazyLab initial={initial} />
    </Suspense>
  );
}
