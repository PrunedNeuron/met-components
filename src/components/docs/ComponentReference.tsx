import type { CSSProperties, ReactNode } from "react";
import type {
  ComponentContract,
  DokuWikiContentModel,
  PropContractEntry,
} from "../../contracts/componentContract";

const MONO_FONT =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const TABLE_STYLE: CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "0.82rem",
};
const TH_STYLE: CSSProperties = {
  textAlign: "left",
  padding: "0.4rem 0.6rem",
  borderBottom: "1px solid rgba(0,0,0,0.12)",
  color: "var(--met-color-text-muted)",
  fontWeight: 600,
  whiteSpace: "nowrap",
};
const TD_STYLE: CSSProperties = {
  padding: "0.4rem 0.6rem",
  borderBottom: "1px solid rgba(0,0,0,0.06)",
  verticalAlign: "top",
};
const CODE_STYLE: CSSProperties = {
  fontFamily: MONO_FONT,
  fontSize: "0.78rem",
};

function Code({ children }: { children: ReactNode }) {
  return <code style={CODE_STYLE}>{children}</code>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ margin: "1.5rem 0" }}>
      <h4 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem" }}>{title}</h4>
      {children}
    </section>
  );
}

function propTypeSummary(entry: PropContractEntry): string {
  switch (entry.kind) {
    case "enum":
      return (
        (entry.values ?? []).map((v) => JSON.stringify(v)).join(" | ") ||
        "string"
      );
    case "numberOrAuto":
      return 'number | "auto"';
    case "json":
      return "unknown (JSON)";
    default:
      return entry.kind;
  }
}

function defaultSummary(entry: PropContractEntry): string {
  if (entry.contextDependent) return "context-dependent (see description)";
  if (entry.default !== undefined) return JSON.stringify(entry.default);
  // A `configurableDefault` prop with no literal `default` still has a
  // real built-in fallback in most cases - it's just not a fixed literal
  // this contract can state exactly (a CSS design token, e.g. `radius`
  // resolving through `--met-radius-md`; a CSS-authored value, e.g.
  // FigureGrid's `columns` defaulting to `--met-grid-columns: 6` in
  // FigureGrid.css) - see componentContract.ts's own comment on why
  // `default` is deliberately omitted for exactly these props. Neutral
  // wording here, rather than asserting "none built in", which would be
  // actively wrong for a prop that resolves through the theme/config
  // system instead of a fixed literal.
  if (entry.configurableDefault) {
    return "built-in (theme/config default, not a fixed literal — see description)";
  }
  return "—";
}

function configurabilitySummary(entry: PropContractEntry): string {
  const parts: string[] = [];
  if (entry.configurableDefault) parts.push("runtime config.yaml default");
  if (entry.inheritable) parts.push("inheritable (collection default)");
  return parts.length > 0 ? parts.join(", ") : "—";
}

const CONTENT_MODEL_LABEL: Record<DokuWikiContentModel, string> = {
  leaf: "Leaf — a single self-closing tag, e.g. <met NAME ...>",
  components:
    "Container — nests other met-components as children, closed by </met>",
  rich: "Rich — captures a text/HTML body between its tags, closed by </met>",
  flow: "Flow — nests ordinary DokuWiki document flow and met-components alike, closed by </met>",
  phrasing:
    "Phrasing — inline text, formatting, links and inline math only, closed by </met>",
};

/**
 * Renders the complete, factual public API of one component straight from
 * its `ComponentContract` - React prop name, DokuWiki/HTML attribute,
 * type, allowed values, default/default semantics, description,
 * constraints, configurability, and deprecation for every prop, plus
 * events/slots/CSS parts/CSS custom properties/aliases/DokuWiki content
 * rules. This is the one place that reference information is rendered -
 * `Reference.mdx` (the Storybook "Reference / API" section) renders one of
 * these per registered component, and individual component pages
 * (Figure.mdx etc.) embed the same component for their own contract, so
 * neither hand-maintains a second copy of this table.
 *
 * Deliberately reads nothing but `contract` - never reaches back into a
 * component's own prop TYPE or docgen output, so it can never drift from
 * what `src/contracts/registry.ts` actually declares as this component's
 * public surface (which is itself statically coupled to the real Props
 * type - see componentContract.ts's own comment).
 */
export function ComponentReference<Props extends object>({
  contract,
}: {
  contract: ComponentContract<Props>;
}) {
  const propEntries = Object.entries(contract.props) as [
    string,
    PropContractEntry,
  ][];

  return (
    <div style={{ margin: "1rem 0" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "0.4rem 1.2rem",
          alignItems: "baseline",
          marginBottom: "0.75rem",
        }}
      >
        <span style={{ fontSize: "0.85rem" }}>
          Tag: <Code>&lt;{contract.tag}&gt;</Code>
        </span>
        {contract.aliases && contract.aliases.length > 0 && (
          <span style={{ fontSize: "0.85rem" }}>
            Aliases:{" "}
            {contract.aliases.map((alias, i) => (
              <span key={alias}>
                {i > 0 && ", "}
                <Code>&lt;{alias}&gt;</Code>
              </span>
            ))}
          </span>
        )}
      </div>

      {contract.dokuwiki && (
        <Section title="DokuWiki content model">
          <p style={{ margin: "0 0 0.4rem", fontSize: "0.86rem" }}>
            {CONTENT_MODEL_LABEL[contract.dokuwiki.content]}
          </p>
          <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.82rem" }}>
            <li>
              Paragraph handling: <Code>{contract.dokuwiki.paragraph}</Code>
            </li>
            {contract.dokuwiki.allowedChildren && (
              <li>
                Allowed children:{" "}
                {contract.dokuwiki.allowedChildren.map((child, i) => (
                  <span key={child}>
                    {i > 0 && ", "}
                    <Code>{child}</Code>
                  </span>
                ))}
              </li>
            )}
            {contract.dokuwiki.legacyLeafDiscriminators &&
              contract.dokuwiki.legacyLeafDiscriminators.length > 0 && (
                <li>
                  Legacy leaf form when present:{" "}
                  {contract.dokuwiki.legacyLeafDiscriminators.map((attr, i) => (
                    <span key={attr}>
                      {i > 0 && ", "}
                      <Code>{attr}</Code>
                    </span>
                  ))}
                </li>
              )}
          </ul>
        </Section>
      )}

      <Section title="Props">
        <div style={{ overflowX: "auto" }}>
          <table style={TABLE_STYLE}>
            <thead>
              <tr>
                <th style={TH_STYLE}>React prop</th>
                <th style={TH_STYLE}>Attribute</th>
                <th style={TH_STYLE}>Type</th>
                <th style={TH_STYLE}>Default</th>
                <th style={TH_STYLE}>Configurable</th>
                <th style={{ ...TH_STYLE, whiteSpace: "normal" }}>
                  Description
                </th>
              </tr>
            </thead>
            <tbody>
              {propEntries.map(([propName, entry]) => (
                <tr key={propName}>
                  <td style={TD_STYLE}>
                    <Code>{propName}</Code>
                    {entry.deprecated && (
                      <div
                        style={{
                          marginTop: "0.2rem",
                          fontSize: "0.72rem",
                          color: "#b8860b",
                        }}
                      >
                        deprecated → <Code>{entry.deprecated}</Code>
                      </div>
                    )}
                  </td>
                  <td style={TD_STYLE}>
                    {entry.attribute === false ? (
                      <span style={{ color: "var(--met-color-text-muted)" }}>
                        JS property only
                      </span>
                    ) : (
                      <Code>{entry.attribute}</Code>
                    )}
                  </td>
                  <td style={TD_STYLE}>
                    <Code>{propTypeSummary(entry)}</Code>
                    {(entry.min !== undefined || entry.max !== undefined) && (
                      <div
                        style={{
                          fontSize: "0.72rem",
                          color: "var(--met-color-text-muted)",
                        }}
                      >
                        {entry.min !== undefined ? `min ${entry.min}` : ""}
                        {entry.min !== undefined && entry.max !== undefined
                          ? ", "
                          : ""}
                        {entry.max !== undefined ? `max ${entry.max}` : ""}
                      </div>
                    )}
                  </td>
                  <td style={TD_STYLE}>
                    <Code>{defaultSummary(entry)}</Code>
                  </td>
                  <td style={{ ...TD_STYLE, fontSize: "0.78rem" }}>
                    {configurabilitySummary(entry)}
                  </td>
                  <td
                    style={{
                      ...TD_STYLE,
                      minWidth: 220,
                      color: "var(--met-color-text-muted)",
                    }}
                  >
                    {entry.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {contract.events && contract.events.length > 0 && (
        <Section title="Events">
          <table style={TABLE_STYLE}>
            <thead>
              <tr>
                <th style={TH_STYLE}>Name</th>
                <th style={TH_STYLE}>Detail</th>
                <th style={TH_STYLE}>Cancelable</th>
                <th style={{ ...TH_STYLE, whiteSpace: "normal" }}>
                  Description
                </th>
              </tr>
            </thead>
            <tbody>
              {contract.events.map((event) => (
                <tr key={event.name}>
                  <td style={TD_STYLE}>
                    <Code>{event.name}</Code>
                  </td>
                  <td style={TD_STYLE}>
                    {event.detail ? <Code>{event.detail}</Code> : "—"}
                  </td>
                  <td style={TD_STYLE}>{event.cancelable ? "Yes" : "No"}</td>
                  <td
                    style={{
                      ...TD_STYLE,
                      color: "var(--met-color-text-muted)",
                    }}
                  >
                    {event.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {contract.slots && contract.slots.length > 0 && (
        <Section title="Slots">
          <table style={TABLE_STYLE}>
            <tbody>
              {contract.slots.map((slot) => (
                <tr key={slot.name || "default"}>
                  <td style={TD_STYLE}>
                    <Code>{slot.name || "(default)"}</Code>
                  </td>
                  <td
                    style={{
                      ...TD_STYLE,
                      color: "var(--met-color-text-muted)",
                    }}
                  >
                    {slot.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {contract.cssParts && contract.cssParts.length > 0 && (
        <Section title="CSS parts">
          <table style={TABLE_STYLE}>
            <tbody>
              {contract.cssParts.map((part) => (
                <tr key={part.name}>
                  <td style={TD_STYLE}>
                    <Code>::part({part.name})</Code>
                  </td>
                  <td
                    style={{
                      ...TD_STYLE,
                      color: "var(--met-color-text-muted)",
                    }}
                  >
                    {part.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {contract.cssProperties && contract.cssProperties.length > 0 && (
        <Section title="CSS custom properties">
          <table style={TABLE_STYLE}>
            <thead>
              <tr>
                <th style={TH_STYLE}>Property</th>
                <th style={TH_STYLE}>Default</th>
                <th style={{ ...TH_STYLE, whiteSpace: "normal" }}>
                  Description
                </th>
              </tr>
            </thead>
            <tbody>
              {contract.cssProperties.map((prop) => (
                <tr key={prop.name}>
                  <td style={TD_STYLE}>
                    <Code>{prop.name}</Code>
                  </td>
                  <td style={TD_STYLE}>
                    {prop.default ? <Code>{prop.default}</Code> : "—"}
                  </td>
                  <td
                    style={{
                      ...TD_STYLE,
                      color: "var(--met-color-text-muted)",
                    }}
                  >
                    {prop.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
    </div>
  );
}
