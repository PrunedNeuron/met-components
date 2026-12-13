/**
 * The canonical, language-neutral form of a pipeline result that
 * tests/fixtures/bibliography/pipeline.json records and both the Vitest
 * runner and dokuwiki-plugin/metcomponents/test-syntax.php compare:
 * resolved fields, flags, issues and provenance; the content decision;
 * and the entry as ['text', v] | ['i'|'b', v] | ['a', text, href] runs.
 */
import { resolveExtractMode } from "./extractMode";
import type { BodyPiece } from "./referenceBody";
import {
  resolveAuthorConjunction,
  resolveAuthorStyle,
  resolveContainerStyle,
  resolveContentSource,
  resolveDoiStyle,
  resolveTitleStyle,
} from "./referenceMetadata";
import { referencePipeline } from "./referencePipeline";
import { RESOLVED_FIELDS } from "./referenceResolve";

export function canonicalPipeline(
  attrs: Record<string, string>,
  pieces: readonly BodyPiece[],
  presentation: Record<string, string>,
) {
  const result = referencePipeline(attrs, pieces, {
    contentSource: resolveContentSource(presentation.contentSource),
    authorStyle: resolveAuthorStyle(presentation.authorStyle),
    authorConjunction: resolveAuthorConjunction(presentation.authorConjunction),
    containerStyle: resolveContainerStyle(presentation.containerStyle),
    titleStyle: resolveTitleStyle(presentation.titleStyle),
    doiStyle: resolveDoiStyle(presentation.doiStyle),
    extract: resolveExtractMode(presentation.extract) ?? "auto",
    ...(presentation.typeHint ? { typeHint: presentation.typeHint } : {}),
  });
  const record: Record<string, unknown> = {};
  for (const field of [...RESOLVED_FIELDS, "authorShort"] as const) {
    const value = result.record[field];
    if (value) record[field] = value;
  }
  if (result.record.authorsIncomplete) record.authorsIncomplete = true;
  if (result.record.undated) record.undated = true;
  if (result.record.provenance) record.provenance = result.record.provenance;
  if (result.record.issues) record.issues = result.record.issues;
  return {
    record,
    content: result.decision.content,
    blockers: result.decision.blockers,
    ...(result.decision.notes ? { notes: result.decision.notes } : {}),
    segments: result.segments.map((segment) =>
      segment.kind === "text"
        ? ["text", segment.value]
        : segment.kind === "emphasis"
          ? segment.outer
            ? [segment.tag, segment.value, segment.outer]
            : [segment.tag, segment.value]
          : segment.outer
            ? ["a", segment.value, segment.href, segment.outer]
            : ["a", segment.value, segment.href],
    ),
  };
}
