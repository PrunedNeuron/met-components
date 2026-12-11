/**
 * The whole server-side pipeline for one reference, as a pure function:
 * authored attributes + body pieces + presentation -> resolved record,
 * raw extraction, content decision and entry segments. Used by the docs
 * compiler (a port of syntax/flow.php) and by the shared pipeline
 * fixtures (tests/fixtures/bibliography/pipeline.json), which
 * dokuwiki-plugin/metcomponents/test-syntax.php checks against the PHP
 * implementation. Imports the extractor eagerly: never part of the
 * runtime bundle's main chunk.
 */
import { version as RULES_VERSION } from "./bibliographyProfiles.json";
import type { ExtractMode } from "./extractMode";
import {
  type BodyPiece,
  bodyFingerprint,
  buildBodyModel,
} from "./referenceBody";
import { type ExtractionResult, extractReference } from "./referenceExtract";
import {
  type ContentDecision,
  type ContentSource,
  decideReferenceContent,
  type ReferenceMetadata,
  type ReferencePresentation,
  type ReferenceSegment,
  referenceRecordFromAttributes,
  referenceSegments,
  resolveReferenceRecord,
} from "./referenceMetadata";

export type PipelinePresentation = ReferencePresentation & {
  contentSource: ContentSource;
  extract: ExtractMode;
};

export type PipelineResult = {
  record: ReferenceMetadata;
  extraction?: ExtractionResult;
  fingerprint?: string;
  decision: ContentDecision;
  segments: ReferenceSegment[];
};

export function referencePipeline(
  attrs: Record<string, string | undefined>,
  pieces: readonly BodyPiece[],
  presentation: PipelinePresentation,
): PipelineResult {
  const body = buildBodyModel(pieces);
  let record = referenceRecordFromAttributes(
    (name) => attrs[name],
    (attrs.id ?? "").trim(),
  );
  let extraction: ExtractionResult | undefined;
  if (presentation.extract !== "off" && body.text !== "") {
    extraction = extractReference(body);
    record = resolveReferenceRecord(record, body, extraction);
  }
  const decision = decideReferenceContent(
    record,
    presentation,
    body.text !== "",
  );
  return {
    record,
    ...(extraction
      ? { extraction, fingerprint: bodyFingerprint(body, RULES_VERSION) }
      : {}),
    decision,
    // The entry shown: generated from the fields, or a kept body styled
    // in place.
    segments: decision.segments ?? referenceSegments(record, presentation),
  };
}

/** The `data-met-extracted` payload (component.php extractedAttribute()). */
export function extractedPayload(
  result: PipelineResult,
): Record<string, unknown> | undefined {
  if (!result.extraction) return undefined;
  return {
    v: RULES_VERSION,
    fp: result.fingerprint,
    fields: result.extraction.fields,
    issues: result.extraction.issues,
    residual: result.extraction.residual,
    evidence: result.extraction.evidence,
  };
}
