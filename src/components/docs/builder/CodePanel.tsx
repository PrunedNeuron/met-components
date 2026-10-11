import { Source } from "@storybook/addon-docs/blocks";
import { useId, useRef, useState } from "react";
import { type Diagnostic, lineColumn } from "../model/parse";
import { REACT_SETUP_NOTE } from "../model/printJsx";
import { useKeyboardScrollable } from "./useKeyboardScrollable";

export type CodeTabId = "dokuwiki" | "html" | "react";

const TABS: { id: CodeTabId; label: string; language: "html" | "tsx" }[] = [
  { id: "dokuwiki", label: "DokuWiki", language: "html" },
  { id: "html", label: "HTML", language: "html" },
  { id: "react", label: "React", language: "tsx" },
];

/**
 * The three code views of one documentation state, always in the order
 * DokuWiki / HTML / React, each with a copy button. The DokuWiki view can
 * switch to an editor (`onEditSource`): the reader's text is then shown
 * verbatim, parse errors are listed with line/column, and the last valid
 * preview and code stay in place until the text parses again.
 */
export function CodePanel({
  dokuwiki,
  html,
  react,
  unsupportedReason,
  diagnostics = [],
  source,
  sourceDiagnostics = [],
  onEditSource,
}: {
  dokuwiki: string;
  html: string | null;
  react: string | null;
  unsupportedReason?: string | null;
  diagnostics?: Diagnostic[];
  /** Verbatim source while editing (null = show canonical `dokuwiki`). */
  source?: string | null;
  sourceDiagnostics?: Diagnostic[];
  onEditSource?: (text: string) => void;
}) {
  const [active, setActive] = useState<CodeTabId>("dokuwiki");
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState<string>("");
  const baseId = useId();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const panelRef = useRef<HTMLDivElement | null>(null);
  useKeyboardScrollable(
    panelRef,
    `${TABS.find((t) => t.id === active)?.label} code`,
    // Storybook's Source block: its <pre> is what scrolls.
    ".docblock-source pre",
  );

  const code: Record<CodeTabId, string | null> = { dokuwiki, html, react };
  const current = code[active];
  const dokuwikiText = source ?? dokuwiki;

  const copy = async () => {
    const text = active === "dokuwiki" ? dokuwikiText : current;
    if (text === null) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`${TABS.find((t) => t.id === active)?.label} code copied`);
    } catch {
      setCopied("Copy failed - select the code and copy it manually");
    }
    window.setTimeout(() => setCopied(""), 2500);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const index = TABS.findIndex((t) => t.id === active);
    let next = index;
    if (e.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (e.key === "ArrowLeft")
      next = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    else return;
    e.preventDefault();
    const tab = TABS[next];
    if (!tab) return;
    setActive(tab.id);
    tabRefs.current[tab.id]?.focus();
  };

  const errors = sourceDiagnostics.filter((d) => d.severity === "error");
  const relevant = diagnostics.filter(
    (d) => d.severity !== "info" || active !== "dokuwiki",
  );

  return (
    <div className="mcb-code">
      <div className="mcb-tabs">
        <div
          role="tablist"
          aria-label="Code"
          onKeyDown={onKeyDown}
          style={{ display: "flex", gap: "0.25rem" }}
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              className="mcb-tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={active === tab.id}
              aria-controls={`${baseId}-panel`}
              tabIndex={active === tab.id ? 0 : -1}
              onClick={() => setActive(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="mcb-spacer" />
        {active === "dokuwiki" && onEditSource && (
          <button
            type="button"
            className="mcb-button"
            aria-pressed={editing}
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? "Done editing" : "Edit source"}
          </button>
        )}
        <button
          type="button"
          className="mcb-button"
          onClick={copy}
          disabled={active !== "dokuwiki" && current === null}
        >
          Copy
        </button>
        <span className="mcb-copy-status" role="status" aria-live="polite">
          {copied}
        </span>
      </div>
      <div
        ref={panelRef}
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${active}`}
        className="mcb-codebox"
        data-code-tab={active}
      >
        {active === "dokuwiki" && editing && onEditSource ? (
          <textarea
            className="mcb-source-editor"
            aria-label="DokuWiki source"
            spellCheck={false}
            value={dokuwikiText}
            rows={Math.min(
              24,
              Math.max(8, dokuwikiText.split("\n").length + 1),
            )}
            onChange={(e) => onEditSource(e.target.value)}
          />
        ) : current === null && active !== "dokuwiki" ? (
          <p className="mcb-msg mcb-msg--info" style={{ margin: "0.75rem" }}>
            {unsupportedReason ??
              "This content uses DokuWiki syntax the browser-side compiler does not reproduce - render it on a wiki to see the HTML."}
          </p>
        ) : (
          <>
            <Source
              code={active === "dokuwiki" ? dokuwikiText : (current as string)}
              language={TABS.find((t) => t.id === active)?.language ?? "html"}
              dark
            />
            <pre
              className="mcb-visually-hidden"
              aria-hidden="true"
              data-testid={`mcb-code-${active}`}
            >
              {active === "dokuwiki" ? dokuwikiText : current}
            </pre>
          </>
        )}
      </div>
      {(errors.length > 0 || relevant.length > 0 || active === "react") && (
        <div className="mcb-code-notes">
          {errors.map((d) => (
            <p
              key={`${d.start}-${d.message}`}
              className="mcb-msg mcb-msg--error"
            >
              {d.start !== undefined && source
                ? `Line ${lineColumn(source, d.start).line}, column ${lineColumn(source, d.start).column}: `
                : ""}
              {d.message} The preview and code show the last valid version.
            </p>
          ))}
          {relevant.map((d) => (
            <p key={d.message} className={`mcb-msg mcb-msg--${d.severity}`}>
              {d.message}
            </p>
          ))}
          {active === "react" && react !== null && (
            <p className="mcb-msg mcb-msg--info">{REACT_SETUP_NOTE}</p>
          )}
        </div>
      )}
    </div>
  );
}
