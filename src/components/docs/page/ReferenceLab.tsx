import "../builder/builder.css";
import "./referenceLab.css";
import { useMemo, useState } from "react";
import { referenceContract } from "../../../contracts/reference.contract";
import {
  defaultReferencePresentation,
  presentationFromAttributes,
} from "../../../shared/bibliographySettings";
import { resolveExtractMode } from "../../../shared/extractMode";
import { blockerDoc } from "../../../shared/referenceBlockers";
import { exportReference } from "../../../shared/referenceExport";
import {
  type CitationMode,
  formatCitation,
} from "../../../shared/referenceMetadata";
import { referencePipeline } from "../../../shared/referencePipeline";
import { RESOLVED_FIELDS } from "../../../shared/referenceResolve";
import { Preview } from "../builder/Preview";
import { parseOrThrow } from "../builder/useBuilderState";
import { compile, referenceBodyPieces } from "../model/compile";

/**
 * The Reference lab: type a reference as an author would, and see what the
 * real pipeline (referencePipeline(): extraction, resolution, content
 * decision, entry segments) and the real <met reference> make of it. The
 * same functions run on the server (bibextract.php / bibresolve.php,
 * checked by the shared fixtures), so the lab shows what a wiki page shows.
 */

type Setting =
  | "extract"
  | "profile"
  | "content-source"
  | "author-style"
  | "author-conjunction"
  | "container-style"
  | "title-style"
  | "doi-style"
  | "link-target"
  | "type-hint";

const SETTINGS: readonly Setting[] = [
  "extract",
  "profile",
  "content-source",
  "author-style",
  "author-conjunction",
  "container-style",
  "title-style",
  "doi-style",
  "link-target",
  "type-hint",
];

/** Values of a setting, read from the reference contract. */
function settingValues(attribute: Setting): readonly string[] {
  const entry = Object.values(referenceContract.props).find(
    (prop) => prop.attribute === attribute,
  );
  return entry && "values" in entry ? (entry.values as readonly string[]) : [];
}

/** The lab's settings, each given (a value) or left to inherit (""). */
export type LabSettings = Partial<Record<Setting, string>>;

/** What an unset setting falls back to: the site default, or none. */
function inherited(setting: Setting): string {
  const site = defaultReferencePresentation();
  const byAttribute: Partial<Record<Setting, string>> = {
    extract: "auto",
    "content-source": site.contentSource,
    "author-style": site.authorStyle,
    "author-conjunction": site.authorConjunction,
    "container-style": site.containerStyle,
    "title-style": site.titleStyle,
    "doi-style": site.doiStyle,
    "link-target": site.linkTarget,
  };
  return byAttribute[setting] ?? "none";
}

export type LabPreset = { label: string; text: string; attrs?: string };

export const LAB_PRESETS: readonly LabPreset[] = [
  {
    label: "Department style (generates)",
    text: "Chen, J.-Y., S. Trömel, A. Ryzhkov, and C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network. Journal of Hydrometeorology, 22, 2617–2631, https://doi.org/10.1175/JHM-D-20-0299.1.",
  },
  {
    label: "APA",
    text: "Frech, M., Hagen, M., & Mammen, T. (2017). Monitoring the absolute calibration of a polarimetric weather radar. Journal of Atmospheric and Oceanic Technology, 34(3), 599–615. https://doi.org/10.1175/JTECH-D-16-0076.1",
  },
  {
    label: "Vancouver",
    text: "Grabowski WW, Morrison H. Untangling microphysical impacts on deep convection applying a novel modeling methodology. J Atmos Sci. 2016;73(9):3749-70.",
  },
  {
    label: "Italic journal and a DOI link",
    text: "Grabowski, W. W., 2014: Extracting microphysical impacts in large-eddy simulations of shallow convection. //Journal of the Atmospheric Sciences//, 71, 4493–4499, [[https://doi.org/10.1175/JAS-D-14-0231.1|doi:10.1175/JAS-D-14-0231.1]].",
  },
  {
    label: "Chapter in an edited book",
    text: "Ryzhkov, A., and D. Zrnić, 2019: Polarimetric microphysical retrievals. In: Bringi, V. N., and V. Chandrasekar (Eds.), Radar Polarimetry for Weather Observations, Springer, 383–434.",
  },
  {
    label: "Status: submitted",
    text: "Seifert, A., F. Jakub, C. Siewert, L. von Terzi, and S. Kneifel, 2026: Lagrangian particle simulations of an idealized deep convective squall line, submitted to Tellus.",
  },
  {
    label: "Carried over: extra wording (residual)",
    text: "Kneifel, S., and D. Moisseev, 2020: Long-term statistics of riming in nonconvective clouds derived from ground-based Doppler cloud radar observations. J. Atmos. Sci., 77, 3495–3508. Data available on request from the first author.",
  },
  {
    label: "Printed: a PMID beside a DOI",
    text: "Shima, S., K. Kusano, A. Kawano, T. Sugiyama, and S. Kawahara, 2009: The super-droplet method for the numerical simulation of clouds and precipitation. Q. J. R. Meteorol. Soc., 135, 1307–1320, https://doi.org/10.1002/qj.441, PMID: 19000000.",
  },
  {
    label: "Carried over: a subscript",
    text: "Smith, J., 2020: Measuring H<sub>2</sub>O vapour with radar. Atmos. Meas. Tech., 13, 1–10.",
  },
  {
    label: "Kept: a DOI linked to another page (link-mismatch)",
    text: "Grabowski, W. W., 2014: Extracting microphysical impacts in large-eddy simulations of shallow convection. //Journal of the Atmospheric Sciences//, 71, 4493–4499, [[https://example.org/elsewhere|https://doi.org/10.1175/JAS-D-14-0231.1]].",
  },
  {
    label: "Kept: two readings of the journal (ambiguous)",
    text: "Belleflamme, A., K. Goergen, N. Wagner, and S. Kollet, 2023: Hydrological forecasting at impact scale over Germany. Front. Water, 5, 1183642, https://doi.org/10.3389/frwa.2023.1183642.",
  },
  {
    label: "Conference contribution: event date and place",
    text: "Mühlbauer, K., 2026: Xradar in Practice: Making Interoperable, Standards-Based Radar Data Exchange Work in an Open-Source Ecosystem. 13th European Conference on Radar in Meteorology and Hydrology (ERAD 2026), 24 – 28 August 2026, Belgrade, Serbia, oral presentation.",
  },
  {
    label: "Dissertation: the university is the school",
    text: "Köcher, G., 2023: Convective cloud microphysical parameterizations in a numerical weather prediction model: an evaluation with polarimetric radar observations. Dissertation, Ludwig-Maximilians-University of Munich, Faculty of Physics, https://doi.org/10.5282/edoc.32170.",
  },
  {
    label: "Dataset: version, processing level and its code",
    text: "Maahn, M., V. Ettrichrätz, and I. Steinke, 2024: VISSS raw data from SAIL at Gothic [Data set]. Zenodo. https://doi.org/10.5281/zenodo.1234567",
    attrs:
      'version="1.2" processing-level="L1" related-url="https://github.com/maahn/VISSS" related-role="code" related-label="Processing code"',
  },
  {
    label: "Corrected by an attribute",
    text: "Frech, M., M. Hagen, and T. Mammen, 2017: Monitoring the absolute calibration of a polarimetric weather radar, J. Atmos. Oceanic Technol. 3, 599–615.",
    attrs:
      'volume="34" container-title="Journal of Atmospheric and Oceanic Technology"',
  },
  {
    label: "Explicit year overrides the text",
    text: "Oue, M., A. Tatarevic, P. Kollias, D. Wang, K. Yu, and A. M. Vogelmann, 2021: The Cloud-resolving model Radar SIMulator (CR-SIM) Version 3.3. Geosci. Model Dev., 13, 1975–1998.",
    attrs: 'year="2020"',
  },
];

/** `name="value"` pairs, as written on a <met reference>. */
export function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of source.matchAll(/([a-z][\w-]*)\s*=\s*"([^"]*)"/giu))
    attrs[(m[1] as string).toLowerCase()] = m[2] as string;
  return attrs;
}

/**
 * DokuWiki links a bare URL by itself; the docs pipeline only knows the
 * bracketed form, so the lab brackets bare URLs before compiling (the
 * markup it shows keeps the author's text).
 */
const autolink = (text: string): string =>
  text.replace(
    /(\[\[[^\]]*\]\])|(https?:\/\/[^\s<>"\][]+?)(?=[.,;:)]?(?:\s|$))/gu,
    (_match, bracketed: string | undefined, url: string | undefined) =>
      bracketed ?? `[[${url}]]`,
  );

const quote = (value: string) => value.replace(/"/g, "&quot;");

/** The markup an author writes for this state (what the code panel shows). */
export function labMarkup(
  text: string,
  attrs: Record<string, string>,
  settings: LabSettings,
): string {
  const own = Object.entries(attrs)
    .filter(([name]) => name !== "id")
    .map(([name, value]) => ` ${name}="${quote(value)}"`)
    .join("");
  const overrides = SETTINGS.filter((s) => settings[s])
    .map((s) => ` ${s}="${settings[s]}"`)
    .join("");
  return `<met bibliography${overrides}>\n<met reference id="lab"${own}>\n${text.trim()}\n</met>\n</met>`;
}

const CITATION_MODES: readonly CitationMode[] = [
  "parenthetical",
  "narrative",
  "author",
  "year",
];

/** The lab's whole analysis of one state; pure, so it is unit-tested. */
export function analyseLab(
  text: string,
  attrs: Record<string, string>,
  settings: LabSettings,
) {
  const bodyNodes = text.trim()
    ? compile(parseOrThrow(autolink(text))).nodes
    : [];
  const pieces = referenceBodyPieces(bodyNodes);
  // The settings sit on the bibliography and the attributes on the
  // reference: the reference's own presentation attributes win, then its
  // profile, then the bibliography's - the one resolver every consumer uses.
  const presentation = presentationFromAttributes(settings, attrs);
  const result = referencePipeline({ ...attrs, id: "lab" }, pieces, {
    ...presentation,
    extract:
      resolveExtractMode(attrs.extract ?? settings.extract ?? "") ?? "auto",
    typeHint: attrs["type-hint"] ?? (settings["type-hint"] || undefined),
  });
  const record = result.record;
  const fields = RESOLVED_FIELDS.flatMap((field) => {
    const value = record[field];
    if (!value) return [];
    const source = record.provenance?.[field];
    const issues = (record.issues ?? []).filter((i) => i.field === field);
    return [
      {
        field,
        value: String(value),
        source:
          source === "mixed"
            ? "attribute and text"
            : source === "extracted"
              ? "text"
              : "attribute",
        issues: issues.map(
          (i) =>
            `${i.code}${i.resolved ? " (resolved)" : ""}${i.detail ? `: ${i.detail}` : ""}`,
        ),
      },
    ];
  });
  return {
    pieces,
    body: pieces.map((p) => p.text).join(""),
    result,
    fields,
    citations: CITATION_MODES.map((mode) => ({
      mode,
      text: formatCitation([record], mode),
    })),
    exports: (["bibtex", "ris", "csl"] as const).map((format) => ({
      format,
      text: exportReference(record, format),
    })),
  };
}

/** The body with the parts extraction could not place marked. */
function Highlighted({ body, residual }: { body: string; residual: string[] }) {
  const parts: { text: string; residual: boolean }[] = [];
  let rest = body;
  for (const piece of residual) {
    const at = rest.indexOf(piece);
    if (at < 0) continue;
    parts.push({ text: rest.slice(0, at), residual: false });
    parts.push({ text: piece, residual: true });
    rest = rest.slice(at + piece.length);
  }
  parts.push({ text: rest, residual: false });
  return (
    <p className="mrl-body">
      {parts.map((part, i) =>
        part.residual ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static split
          <mark key={i} title="Not placed in any field">
            {part.text}
          </mark>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: static split
          <span key={i}>{part.text}</span>
        ),
      )}
    </p>
  );
}

export function ReferenceLab({ initial = 0 }: { initial?: number }) {
  const start = LAB_PRESETS[initial] ?? (LAB_PRESETS[0] as LabPreset);
  const [text, setText] = useState(start.text);
  const [attrSource, setAttrSource] = useState(start.attrs ?? "");
  const [settings, setSettings] = useState<LabSettings>({});
  const [tab, setTab] = useState<"bibtex" | "ris" | "csl" | "markup">("markup");
  const attrs = useMemo(() => parseAttributes(attrSource), [attrSource]);

  const analysis = useMemo(() => {
    try {
      return { ok: analyseLab(text, attrs, settings) } as const;
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : String(err),
      } as const;
    }
  }, [text, attrs, settings]);
  const markup = labMarkup(text, attrs, settings);
  const nodes = useMemo(() => {
    try {
      return compile(parseOrThrow(autolink(markup))).nodes;
    } catch {
      return [];
    }
  }, [markup]);

  const load = (preset: LabPreset) => {
    setText(preset.text);
    setAttrSource(preset.attrs ?? "");
  };

  return (
    <div className="mcb mrl sb-unstyled">
      <div className="mrl-inputs">
        <label className="mrl-field">
          <span>Example</span>
          <select
            className="mcb-select"
            value=""
            onChange={(e) => {
              const preset = LAB_PRESETS[Number(e.target.value)];
              if (preset) load(preset);
            }}
          >
            <option value="">Load an example...</option>
            {LAB_PRESETS.map((preset, i) => (
              <option key={preset.label} value={i}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
        <label className="mrl-field">
          <span>
            {
              "Reference text (DokuWiki markup: //italic//, **bold**, [[links]])"
            }
          </span>
          <textarea
            className="mrl-text"
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
          />
        </label>
        <label className="mrl-field">
          <span>
            Attributes (optional corrections, e.g. year="2020" volume="34")
          </span>
          <input
            className="mrl-attrs"
            value={attrSource}
            onChange={(e) => setAttrSource(e.target.value)}
            spellCheck={false}
          />
        </label>
        <div className="mrl-settings">
          {SETTINGS.map((setting) => (
            <label key={setting} className="mrl-setting">
              <code>{setting}</code>
              <select
                className="mcb-select"
                value={settings[setting] ?? ""}
                onChange={(e) =>
                  setSettings({ ...settings, [setting]: e.target.value })
                }
              >
                <option value="">{`inherit (${inherited(setting)})`}</option>
                {settingValues(setting).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>

      <section className="mrl-section" aria-label="Rendered entry">
        <h4>On the page</h4>
        <Preview nodes={nodes} controls={false} minHeight={0} />
      </section>

      {"error" in analysis ? (
        <p className="mrl-error" role="alert">
          {analysis.error}
        </p>
      ) : (
        <LabReport
          analysis={analysis.ok}
          tab={tab}
          setTab={setTab}
          markup={markup}
        />
      )}
    </div>
  );
}

function LabReport({
  analysis,
  tab,
  setTab,
  markup,
}: {
  analysis: ReturnType<typeof analyseLab>;
  tab: "bibtex" | "ris" | "csl" | "markup";
  setTab: (tab: "bibtex" | "ris" | "csl" | "markup") => void;
  markup: string;
}) {
  const { result, fields, citations, exports, body } = analysis;
  const decision = result.decision;
  const residual = result.extraction?.residual ?? [];
  const generated = decision.content === "generated";
  const code =
    tab === "markup" ? markup : exports.find((e) => e.format === tab)?.text;
  return (
    <>
      <section className="mrl-section" aria-label="Decision">
        <h4>Decision</h4>
        <p className={generated ? "mrl-ok" : "mrl-kept"}>
          {generated && !decision.notes?.length
            ? "Constructed from the fields: everything in the text was used."
            : generated
              ? "Constructed from the fields. Text no field holds is carried into the entry as written:"
              : decision.content === "manual" && decision.blockers.length === 0
                ? 'Shown as authored (content-source="manual").'
                : decision.content === "enhanced" &&
                    decision.blockers.length === 0
                  ? 'The authored wording is kept, with recognised fields formatted (content-source="enhanced").'
                  : decision.content === "enhanced"
                    ? "The authored wording is kept, with recognised fields formatted (enhanced): an entry built from the fields would misstate or lose part of it, because:"
                    : "The authored text is shown as written: an entry built from the fields would misstate or lose part of it, because:"}
        </p>
        {[...decision.blockers, ...(decision.notes ?? [])].length > 0 && (
          <table className="mrl-table">
            <thead>
              <tr>
                <th>Reason</th>
                <th>Cause</th>
                <th>Fix</th>
              </tr>
            </thead>
            <tbody>
              {[...decision.blockers, ...(decision.notes ?? [])].map(
                (blocker) => {
                  const doc = blockerDoc(blocker);
                  return (
                    <tr key={blocker}>
                      <td>
                        <code>{blocker}</code>
                      </td>
                      <td>{doc?.trigger ?? "-"}</td>
                      <td>{doc?.fix ?? "-"}</td>
                    </tr>
                  );
                },
              )}
            </tbody>
          </table>
        )}
      </section>

      <section className="mrl-section" aria-label="Fields">
        <h4>
          Fields
          {result.extraction?.evidence.convention
            ? ` (read as ${result.extraction.evidence.convention}`
            : ""}
          {result.extraction?.evidence.convention && result.record.type
            ? `, type ${result.record.type})`
            : result.extraction?.evidence.convention
              ? ")"
              : ""}
        </h4>
        {body && <Highlighted body={body} residual={residual} />}
        <table className="mrl-table">
          <thead>
            <tr>
              <th>Field</th>
              <th>Value</th>
              <th>From</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {fields.map((row) => (
              <tr key={row.field}>
                <td>
                  <code>{row.field}</code>
                </td>
                <td>{row.value}</td>
                <td>{row.source}</td>
                <td>{row.issues.join("; ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mrl-section" aria-label="Citations">
        <h4>Citations of it</h4>
        <ul className="mrl-cites">
          {citations.map((c) => (
            <li key={c.mode}>
              <code>mode="{c.mode}"</code> {c.text}
            </li>
          ))}
        </ul>
      </section>

      <section className="mrl-section" aria-label="Markup and exports">
        <div className="mrl-tabs" role="tablist">
          {(["markup", "bibtex", "ris", "csl"] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className="mcb-button mcb-button--quiet"
              onClick={() => setTab(name)}
            >
              {name === "markup"
                ? "Wiki markup"
                : name === "csl"
                  ? "CSL-JSON"
                  : name.toUpperCase()}
            </button>
          ))}
        </div>
        <pre className="mrl-code">
          <code>{code}</code>
        </pre>
      </section>
    </>
  );
}
