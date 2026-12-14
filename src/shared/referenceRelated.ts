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
