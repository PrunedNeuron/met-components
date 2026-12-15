/** Related resources of a reference (data, code, supplement, ...),
 * held one per line as `role\tlabel\turl`. */

type RelatedResource = { role: string; label: string; url: string };

const URL_PARTS =
  /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/u;
const DEFAULT_PORT: Record<string, string> = { http: "80", https: "443" };

/**
 * Two addresses name the same destination only when they are equivalent
 * (RFC 3986): scheme and host case, a default port and an empty path do
 * not matter. Path, query and fragment are kept as written, and http and
 * https stay distinct. doi.org and dx.doi.org name one DOI (DOI names are
 * case-insensitive). MIRRORED by bibresolve.php relatedKey().
 */
export function relatedKey(url: string): string {
  const trimmed = url.trim();
  const parts = URL_PARTS.exec(trimmed);
  if (!parts) return trimmed;
  const scheme = (parts[1] as string).toLowerCase();
  const authority = parts[2] as string;
  const at = authority.lastIndexOf("@");
  const userinfo = at >= 0 ? authority.slice(0, at + 1) : "";
  let host = authority.slice(at + 1).toLowerCase();
  const port = /:(\d*)$/u.exec(host);
  if (port && (port[1] === "" || port[1] === DEFAULT_PORT[scheme]))
    host = host.slice(0, -port[0].length);
  const path = parts[3] || "/";
  const query = parts[4] ?? "";
  const fragment = parts[5] ?? "";
  if (
    (scheme === "http" || scheme === "https") &&
    !userinfo &&
    (host === "doi.org" || host === "dx.doi.org") &&
    !query &&
    !fragment &&
    path.length > 1
  ) {
    let doi = path.slice(1);
    try {
      doi = decodeURIComponent(doi);
    } catch {
      // Malformed escapes: compared as written.
    }
    return `doi:${doi.toLowerCase()}`;
  }
  return `${scheme}://${userinfo}${host}${path}${query}${fragment}`;
}

const serializeRelated = (resources: readonly RelatedResource[]) =>
  resources.length > 0
    ? resources.map((r) => `${r.role}\t${r.label}\t${r.url}`).join("\n")
    : undefined;

/**
 * One entry per destination and role. A generic role can refine or be
 * refined by a specific one. Attributes override inferred labels. Within
 * one source keep the first label and flag a disagreement.
 * MIRRORED by bibresolve.php mergeRelated().
 */
export function mergeRelated(
  explicit: string | undefined,
  extracted: string | undefined,
): { related?: string; conflicts: string[] } {
  // A single serialized link is already canonical. Avoid parsing its URL
  // or allocating indexes on the common path.
  const single = explicit || extracted;
  if (!(explicit && extracted) && single && !single.includes("\n"))
    return { related: single, conflicts: [] };
  const authored = relatedLinks({ related: explicit });
  const read = relatedLinks({ related: extracted });
  const conflicts: string[] = [];
  const out: RelatedResource[] = [];
  const destinations = new Map<string, number[]>();
  const authoredSlots = new Set<number>();
  const add = (resource: RelatedResource, explicit: boolean) => {
    const key = relatedKey(resource.url);
    const slots = destinations.get(key) ?? [];
    const index = slots.find((slot) => {
      const role = out[slot]?.role;
      return (
        role === resource.role ||
        role === "related" ||
        (resource.role === "related" && slots.length === 1)
      );
    });
    if (index === undefined) {
      slots.push(out.length);
      destinations.set(key, slots);
      if (explicit) authoredSlots.add(out.length);
      out.push(resource);
      return;
    }
    const kept = out[index] as RelatedResource;
    const override = explicit && !authoredSlots.has(index);
    if (
      !override &&
      kept.role === resource.role &&
      kept.label !== resource.label
    )
      conflicts.push(resource.url);
    if (override || (kept.role === "related" && resource.role !== "related"))
      kept.label = resource.label;
    if (resource.role !== "related") kept.role = resource.role;
    if (explicit) authoredSlots.add(index);
  };
  for (const resource of read) add(resource, false);
  for (const resource of authored) add(resource, true);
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
