/** Related resources of a reference (data, code, supplement, ...),
 * held one per line as `role\tlabel\turl`. */

type RelatedResource = { role: string; label: string; url: string };

/** Two addresses name the same destination (scheme, host case, trailing
 * slash, fragment and the doi.org mirrors do not matter). */
export function relatedKey(url: string): string {
  return url
    .trim()
    .replace(/#.*$/u, "")
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//iu, "doi:")
    .replace(/^https?:\/\//iu, "")
    .replace(/^([^/]+)/u, (host) => host.toLowerCase())
    .replace(/\/+$/u, "");
}

const serializeRelated = (resources: readonly RelatedResource[]) =>
  resources.length > 0
    ? resources.map((r) => `${r.role}\t${r.label}\t${r.url}`).join("\n")
    : undefined;

/**
 * The related resources of a reference, one by one: every resource the
 * body names and every one given as an attribute is kept. The same
 * destination is one resource (the attribute's label wins; the body's
 * place in the order is kept). Two roles for one destination are a
 * conflict, reported - never settled by dropping one.
 * MIRRORED by bibresolve.php mergeRelated().
 */
export function mergeRelated(
  explicit: string | undefined,
  extracted: string | undefined,
): { related?: string; conflicts: string[] } {
  const authored = relatedLinks({ related: explicit });
  const read = relatedLinks({ related: extracted });
  const conflicts: string[] = [];
  const out: RelatedResource[] = [];
  const at = new Map<string, number>();
  const add = (resource: RelatedResource) => {
    const key = relatedKey(resource.url);
    const index = at.get(key);
    if (index === undefined) {
      at.set(key, out.length);
      out.push(resource);
      return;
    }
    const kept = out[index] as RelatedResource;
    if (
      kept.role !== resource.role &&
      kept.role !== "related" &&
      resource.role !== "related"
    )
      conflicts.push(resource.url);
    out[index] = {
      role: resource.role === "related" ? kept.role : resource.role,
      label: resource.label,
      url: kept.url,
    };
  };
  for (const resource of read) add(resource);
  for (const resource of authored) add(resource);
  return { related: serializeRelated(out), conflicts };
}

/** A record's related addresses: what each holds, its label, where. */
export function relatedLinks(metadata: {
  related?: string;
}): { role: string; label: string; url: string }[] {
  return (metadata.related ?? "").split("\n").flatMap((line) => {
    const [role, label, url] = line.split("\t");
    return role && label && url ? [{ role, label, url }] : [];
  });
}
