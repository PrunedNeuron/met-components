import "./referenceLab.css";
import type { ReactNode } from "react";

/**
 * Diagrams for the Bibliography system guide, drawn in HTML so they follow
 * the docs theme, scale to any width and stay readable by screen readers
 * (each is an ordered list of steps, laid out as a flow).
 */

function Flow({
  label,
  steps,
}: {
  label: string;
  steps: { title: string; detail: ReactNode }[];
}) {
  return (
    <ol className="mbd-flow" aria-label={label}>
      {steps.map((step) => (
        <li key={step.title} className="mbd-step">
          <strong>{step.title}</strong>
          <span>{step.detail}</span>
        </li>
      ))}
    </ol>
  );
}

/** What happens to one <met reference>, from markup to page. */
export function ReferencePipelineDiagram() {
  return (
    <Flow
      label="How a reference becomes an entry"
      steps={[
        {
          title: "1. Authored",
          detail: (
            <>
              attributes (<code>authors</code>, <code>year</code>, ...) and/or a
              text body
            </>
          ),
        },
        {
          title: "2. Read",
          detail: (
            <>
              with <code>extract</code> on, fields are read from the text;
              nothing is guessed
            </>
          ),
        },
        {
          title: "3. Resolved",
          detail:
            "attributes win, the text fills the gaps; conflicts are recorded",
        },
        {
          title: "4. Decided",
          detail: (
            <>
              <code>content-source</code>: generate only if nothing authored
              would be lost
            </>
          ),
        },
        {
          title: "5. Shown",
          detail: "a formatted entry or the authored text, in the server HTML",
        },
        {
          title: "6. Used",
          detail: "citation labels, previews, exports, schema.org data",
        },
      ]}
    />
  );
}

/** The content decision as a question chain. */
export function ContentDecisionDiagram() {
  const rows: { question: ReactNode; yes: ReactNode; no: ReactNode }[] = [
    {
      question: "Does the reference have a body?",
      yes: "next question",
      no: "the entry is written from the attributes",
    },
    {
      question: (
        <>
          Is <code>content-source="manual"</code>?
        </>
      ),
      yes: "the authored body",
      no: "next question",
    },
    {
      question: (
        <>
          Is extraction on (<code>extract="auto"</code> or <code>strict</code>)?
        </>
      ),
      yes: "next question",
      no: (
        <>
          <code>generated</code>: formatted if the attributes complete the entry
          type, else the body. <code>auto</code>: the body.
        </>
      ),
    },
    {
      question:
        "Do the fields - attributes first, the rest read from the text - include everything the entry type requires, with nothing ambiguous and nothing the entry could not carry?",
      yes: "the entry constructed from the fields, with every presentation prop; text no field holds, links and markup carried into it",
      no: "the authored body, with the reasons in diagnostics",
    },
  ];
  return (
    <table
      className="mbd-decision"
      aria-label="Which content a reference shows"
    >
      <thead>
        <tr>
          <th scope="col">Question</th>
          <th scope="col">Yes</th>
          <th scope="col">No</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed table
          <tr key={i}>
            <th scope="row">{row.question}</th>
            <td>{row.yes}</td>
            <td>{row.no}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Where a presentation setting comes from. */
export function PrecedenceDiagram() {
  return (
    <Flow
      label="Where a setting comes from, first match wins"
      steps={[
        {
          title: "1. Reference",
          detail: <code>{'<met reference doi-style="doi">'}</code>,
        },
        {
          title: "2. Bibliography",
          detail: <code>{'<met bibliography doi-style="label">'}</code>,
        },
        {
          title: "3. Site configuration",
          detail: <code>components.bibliography.doiStyle</code>,
        },
        { title: "4. Default", detail: "the contract default" },
      ]}
    />
  );
}
