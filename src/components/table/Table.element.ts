import { tableContract } from "../../contracts/table.contract";
import {
  defineMetLightElement,
  type LightElementBehavior,
} from "../../custom-elements/defineMetLightElement";
import { buildCaptionHtml } from "../../shared/captionHtml";
import { toLength } from "../../shared/cssLength";
import { toColor } from "../../shared/cssValue";
import { isRtl } from "../../shared/direction";
import {
  ANIMATION_STYLES,
  type AnimationStyle,
  runEntranceAnimation,
} from "../../shared/entranceAnimation";
import { loadRichCore } from "../../shared/lazyRichCore";
import { mightContainMath } from "../../shared/mathDetect";
import { toPlainText } from "../../shared/plainText";
import { SHADOW_PRESETS } from "../../shared/shadowPresets";
import type { TableProps } from "./Table";

/** The rich-text pipeline is loaded only when a table needs it (see `shared/lazyRichCore.ts`). */
type RichCore = import("../../shared/lazyRichCore").RichCore;

export { loadRichCore };

let richCore: RichCore | null = null;
const loadCore = (): Promise<RichCore> =>
  loadRichCore().then((core) => {
    richCore = core;
    return core;
  });

/**
 * Text the rich pipeline might change, used only to decide whether to
 * download it: math delimiters, or anything the URL auto-linker can link -
 * a scheme, `www.`, an email address or a bare domain (`example.org`).
 * Once the pipeline has loaded, every table is enhanced regardless.
 */
const NEEDS_ENHANCEMENT =
  /\$|\\\(|\\\[|\\begin\{|\b[a-z][\w+.-]*:\/\/|\bwww\.|[^\s@]@[^\s@]|\b[\w-]+\.[a-z]{2,}\b/i;

type TableHost = HTMLElement & Partial<TableProps>;

const ALIGNMENTS = ["left", "center", "right"] as const;
const VARIANTS = [
  "modern",
  "academic",
  "matrix",
  "contrast",
  "outline",
  "minimal",
  "quiet",
] as const;
type Variant = (typeof VARIANTS)[number];
const COLUMN_LINES = ["none", "groups", "all"] as const;
type ColumnLines = (typeof COLUMN_LINES)[number];
/** Column lines a variant draws unless `column-lines` says otherwise. */
const DEFAULT_LINES: Record<Variant, ColumnLines> = {
  modern: "groups",
  academic: "none",
  matrix: "all",
  contrast: "groups",
  outline: "groups",
  minimal: "none",
  quiet: "none",
};

const RESPONSIVE_MODES = [
  "scroll",
  "stack",
  "cards",
  "priority",
  "auto",
] as const;
type ResponsiveMode = (typeof RESPONSIVE_MODES)[number];
/** `stack-below` breakpoints, in rem. */
const BREAKPOINTS: Record<string, number> = { sm: 30, md: 40, lg: 48 };
/** Marks the ARIA roles this component set (and so may remove again). */
const ROLE_MARK = "data-met-role";

/**
 * A header cell's text as a short plain label for stacked rows: typeset
 * math is read back from its TeX source (or MathJax's assistive MathML),
 * raw `$..$` TeX is reduced to readable text, whitespace is collapsed.
 */
export function cellLabel(cell: HTMLTableCellElement): string {
  const copy = cell.cloneNode(true) as HTMLElement;
  for (const math of copy.querySelectorAll("[data-tex]")) {
    math.replaceWith(`$${math.getAttribute("data-tex") ?? ""}$`);
  }
  for (const math of copy.querySelectorAll("mjx-container")) {
    math.replaceWith(math.querySelector("math")?.textContent ?? "");
  }
  for (const math of copy.querySelectorAll(".katex")) {
    math.replaceWith(math.querySelector("annotation")?.textContent ?? "");
  }
  return texToText(copy.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

/** `$Q_\mathrm{peak}$ (m^3)` -> `Qpeak (m3)`: enough TeX to read a label. */
export function texToText(text: string): string {
  return text
    .replace(/\$+/g, "")
    .replace(/\\[,;:! ]/g, " ")
    .replace(/\\(?:mathrm|mathit|mathbf|text|textrm|operatorname)\s*/g, "")
    .replace(/\\(?:left|right)\b/g, "")
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .replace(/[{}_^]/g, "");
}

/** `padding` presets: the space between the frame and the content. */
const PADDING_PRESETS: Record<string, string> = {
  none: "0px",
  sm: "10px",
  md: "16px",
  lg: "24px",
};

/** The `padding` prop as a length (a preset or any CSS length), else null. */
function tablePadding(value: string | undefined): string | null {
  const v = value?.trim().toLowerCase();
  if (!v) return null;
  return PADDING_PRESETS[v] ?? toLength(v);
}

/** A value that reads as a number: `12`, `-3.5`, `1,204`, `4.2 %`, `1e-3`, `(7)`. */
const NUMERIC =
  /^[\s(]*[+\-−±~≈<>≤≥]?\s*\d[\d\s.,  ']*(?:e[+\-−]?\d+)?\s*(?:%|‰|°)?\)?\s*$/i;
/** Placeholders that do not count against a numeric column. */
const PLACEHOLDER = /^\s*(?:|-|–|—|n\/a|na|\.\.\.|…)\s*$/i;

let captionCounter = 0;

/**
 * Title + caption as one rich-text string. Unlike Figure's captions, a
 * table title is typically a label that already ends in punctuation
 * ("Table 1."), so it is joined with a plain space rather than `: `.
 */
function tableCaptionHtml(title?: string, caption?: string): string {
  if (!title || !caption) return buildCaptionHtml(title, caption);
  const separator = /[.:!?]\s*$/.test(title) ? " " : ": ";
  return `<strong>${title}</strong>${separator}${caption}`;
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};
const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ESCAPES[c] ?? c);

/** The caption as safe plain text, shown until the rich pipeline loads. */
function plainCaptionHtml(title?: string, caption?: string): string {
  return tableCaptionHtml(
    title ? escapeHtml(toPlainText(title)) : undefined,
    caption ? escapeHtml(toPlainText(caption)) : undefined,
  );
}

/**
 * `grid` and `bands` are the pre-redesign names, kept as documented aliases:
 * `grid` is `matrix`; `bands` is `modern` (its default stripes are applied
 * in `#syncVars`).
 */
function resolveVariant(value: string | undefined): Variant {
  if (value === "grid") return "matrix";
  if (value === "bands") return "modern";
  return (VARIANTS as readonly string[]).includes(value ?? "")
    ? (value as Variant)
    : "modern";
}

/**
 * The wrapper a template already put around the table: an element that
 * holds only the table and sits directly in the host (or in our own
 * wrap, after a swap). Decided by position, not by class name - DokuWiki
 * emits `div.table`, Bootstrap3 rewrites its class to `-responsive`, other
 * templates differ - so the table is never framed twice.
 */
function existingWrapper(
  table: HTMLTableElement,
  host: HTMLElement,
  wrap: HTMLElement | null,
): HTMLElement | null {
  const parent = table.parentElement;
  if (!(parent instanceof HTMLDivElement) || parent.children.length !== 1) {
    return null;
  }
  return parent.parentElement === host || parent.parentElement === wrap
    ? parent
    : null;
}

/** Framework presentation classes: `table`, `table-striped`, `table-responsive`, ... */
const TEMPLATE_TABLE_CLASS = /^table(?:-[a-z]+)?$/;

/**
 * Removes only those presentation classes (never `inline`, `sortable` or
 * anything else), because a framework's `.table` rules - including ones
 * marked `!important` - would otherwise decide striping, padding, borders
 * and header alignment instead of the component's own props.
 */
function dropTemplateTableClasses(el: Element): void {
  const stale = [...el.classList].filter((c) => TEMPLATE_TABLE_CLASS.test(c));
  if (stale.length) el.classList.remove(...stale);
}

/** Writes an attribute only when it changes (or removes it for `null`). */
function setAttr(el: Element, name: string, value: string | null): void {
  if (value === null) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== value) {
    el.setAttribute(name, value);
  }
}

function tokens(value: string | undefined): string[] {
  return value?.trim() ? value.trim().split(/\s+/) : [];
}

type Slot = { cell: HTMLTableCellElement; row: number; col: number };

/**
 * Places every cell on the row/column grid, so `rowspan`/`colspan` cells
 * land on the right columns. This is the one thing CSS cannot derive: a
 * cell's column index (and so which cells end a column group or the table).
 *
 * Follows the HTML table model: a row span never extends past the end of
 * its row group (`<thead>`/`<tbody>`/`<tfoot>`), and `rowspan="0"` spans to
 * that end. Rows still covered by a row-spanning cell are tracked as
 * column intervals rather than a dense cell-by-cell grid, so the cost is
 * proportional to the cells actually authored - never to `rowspan x
 * colspan`, which wiki markup can make enormous for a tiny table.
 */
export function mapGrid(rows: readonly HTMLTableRowElement[]): {
  slots: Slot[];
  columns: number;
} {
  // Columns [start, end) are covered for every row index below `until`.
  type Span = { start: number; end: number; until: number };
  const slots: Slot[] = [];
  let columns = 0;
  let active: Span[] = [];
  let groupEnd = 0;
  rows.forEach((row, r) => {
    if (r >= groupEnd) {
      // A new row group: nothing spans into it. Its rows are contiguous.
      active = [];
      groupEnd = r + 1;
      while (rows[groupEnd]?.parentNode === row.parentNode) groupEnd++;
    }
    active = active
      .filter((s) => s.until > r)
      .sort((a, b) => a.start - b.start);
    const added: Span[] = [];
    let col = 0;
    let next = 0;
    for (const cell of row.cells) {
      // Skip past every interval covering the cursor. Sorted by start, so
      // once one starts beyond the cursor, all later ones do too.
      while (next < active.length && (active[next] as Span).start <= col) {
        col = Math.max(col, (active[next] as Span).end);
        next++;
      }
      slots.push({ cell, row: r, col });
      const rowSpan =
        cell.rowSpan === 0
          ? groupEnd - r
          : Math.min(cell.rowSpan, groupEnd - r);
      if (rowSpan > 1) {
        added.push({ start: col, end: col + cell.colSpan, until: r + rowSpan });
      }
      col += cell.colSpan;
      columns = Math.max(columns, col);
    }
    active.push(...added);
  });
  return { slots, columns };
}

/**
 * Header tiers: a `<thead>`'s rows, else (DokuWiki emits none) the leading
 * rows made only of `<th>` that precede the first row holding a `<td>`.
 */
function headerRows(
  table: HTMLTableElement,
  rows: readonly HTMLTableRowElement[],
): Set<HTMLTableRowElement> {
  if (table.tHead?.rows.length) return new Set(table.tHead.rows);
  const firstData = rows.findIndex((row) =>
    [...row.cells].some((cell) => cell.tagName === "TD"),
  );
  return new Set(firstData > 0 ? rows.slice(0, firstData) : []);
}

/**
 * `<met-table>` enhances the one authored table it wraps, in place:
 * - builds one shell around it (`met-table > .met-table__shell`) holding a
 *   horizontally scrollable region (DokuWiki's own `div.table` wrapper when
 *   present, reused as `.met-table__scroll`) and the generated caption, so
 *   the caption is inside the same surface and only the table scrolls,
 * - marks what CSS cannot derive from the table itself (header tiers,
 *   column groups, the label column, the last column) as `data-met-*`,
 * - applies `column-widths`/`column-align`, typesets math in cells once,
 * - and plays the optional entrance animation.
 * Every step is idempotent so attribute edits and late-arriving children
 * (parser-created elements connect before their content) just re-run it.
 * Authored cell content is never rewritten. Appearance is entirely
 * `inc/table.css`; JS only writes private custom properties for values CSS
 * can't express as attribute selectors.
 */
class TableBehavior implements LightElementBehavior {
  readonly #host: TableHost;
  readonly #children: MutationObserver;
  readonly #resize: ResizeObserver;
  // Coalesced to one update per frame: scroll events can fire far more
  // often than the screen repaints, and each update reads layout
  // (scrollWidth, computed direction) - doing it per event is wasted work
  // on the main thread while the reader is scrolling.
  #scrollFrame = 0;
  readonly #onScroll = (): void => {
    if (this.#scrollFrame) return;
    this.#scrollFrame = requestAnimationFrame(() => {
      this.#scrollFrame = 0;
      this.#syncScrollable();
    });
  };
  #table: HTMLTableElement | null = null;
  #shell: HTMLElement | null = null;
  #wrap: HTMLElement | null = null;
  #scroller: HTMLElement | null = null;
  #caption: HTMLElement | null = null;
  #captionHtml = "";
  #captionRaw = "";
  #captionSanitized = "";
  #typeset = new WeakSet<HTMLTableElement>();
  #animation: { style: AnimationStyle; stop?: () => void } | null = null;
  #revealed = false;
  #description: HTMLElement | null = null;
  #hiddenColumns = 0;
  #inUpdate = false;
  #regrid = false;
  #toggle: HTMLButtonElement | null = null;
  #enhancing = false;

  constructor(host: HTMLElement) {
    this.#host = host;
    this.#children = new MutationObserver((records) =>
      this.#onMutations(records),
    );
    this.#resize = new ResizeObserver(() => {
      this.#syncFitWidth();
      this.#syncNarrow();
      this.#syncScrollable();
    });
  }

  /** Printing shows every column: a PDF must not lose hidden data. */
  readonly #onBeforePrint = (): void => {
    if (this.#host.getAttribute("data-met-responsive") !== "priority") return;
    if (this.#host.hasAttribute("data-met-show-all")) return;
    this.#printExpanded = true;
    this.#host.setAttribute("data-met-show-all", "");
    this.update();
  };
  readonly #onAfterPrint = (): void => {
    if (!this.#printExpanded) return;
    this.#printExpanded = false;
    this.#host.removeAttribute("data-met-show-all");
    this.update();
  };
  #printExpanded = false;

  connected(): void {
    window.addEventListener("beforeprint", this.#onBeforePrint);
    window.addEventListener("afterprint", this.#onAfterPrint);
    this.#observe();
    // disconnected() stops both observers; an already-enhanced table that is
    // re-inserted must be watched again.
    this.#watchScroller();
  }

  #watchScroller(): void {
    this.#resize.observe(this.#host);
    if (this.#scroller) {
      this.#resize.observe(this.#scroller);
      this.#scroller.addEventListener("scroll", this.#onScroll, {
        passive: true,
      });
    }
    if (this.#table) this.#resize.observe(this.#table);
  }

  #observe(): void {
    this.#children.observe(this.#host, { childList: true });
    if (this.#table) {
      this.#children.observe(this.#table, {
        attributeFilter: ["contenteditable", "data-no-math"],
        childList: true,
        subtree: true,
        characterData: true,
      });
      // The table may also be swapped out through its stable wrapper
      // (`scroller.replaceChildren(newTable)`): the old table cannot report
      // its own removal, so watch the scroller's direct children too.
      if (this.#scroller) {
        this.#children.observe(this.#scroller, { childList: true });
      }
    } else {
      // No table yet: it may still arrive inside an existing wrapper
      // (DokuWiki's `div.table`), which a host-only observer would miss.
      for (const child of this.#host.children) {
        this.#children.observe(child, {
          childList: true,
          subtree: true,
          characterData: true,
        });
      }
    }
  }

  /**
   * Re-enhances on host child changes, on rows/cells arriving or leaving
   * inside the table, and on authored text that gains math delimiters
   * (`cell.textContent = "$x$"`). Ignores everything produced inside
   * typeset output: MathJax/KaTeX rewrite cell contents asynchronously
   * (`mjx-container`, split text nodes), and reacting to that would loop.
   */
  #onMutations(records: MutationRecord[]): void {
    const structural = (nodes: NodeList) =>
      [...nodes].some(
        (n) =>
          n instanceof HTMLTableElement ||
          n instanceof HTMLTableCellElement ||
          n instanceof HTMLTableRowElement ||
          n instanceof HTMLTableSectionElement,
      );
    const insideMath = (node: Node) =>
      // `mjx-container` holds all of MathJax's output (its assistive MathML
      // and every other `mjx-*` element are descendants of it).
      (node instanceof Element ? node : node.parentElement)?.closest(
        "mjx-container, .katex",
      ) != null;
    const cells = new Set<HTMLTableCellElement>();
    let tableChanged = false;
    let hostChanged = false;
    for (const r of records) {
      if (r.target === this.#host) hostChanged = true;
      else if (structural(r.addedNodes) || structural(r.removedNodes))
        tableChanged = true;
      else if (
        !insideMath(r.target) &&
        !(
          r.type === "childList" &&
          r.addedNodes.length &&
          [...r.addedNodes].every(insideMath)
        )
      ) {
        // A single edit can complete a delimiter pair across adjacent
        // text nodes or a wbr. Check the enclosing cell once per batch.
        const element =
          r.target instanceof Element ? r.target : r.target.parentElement;
        const cell = element?.closest<HTMLTableCellElement>("td,th");
        if (cell) cells.add(cell);
        else if (r.type === "attributes") tableChanged = true;
      }
    }
    if (!tableChanged && !hostChanged) {
      for (const cell of cells) {
        if (
          !this.#table?.contains(cell) ||
          !mightContainMath(cell.textContent ?? "")
        )
          continue;
        if (richCore) {
          if (richCore.hasMathDelimiter(cell)) richCore.enhanceRichDom(cell);
        } else {
          tableChanged = true;
          break;
        }
      }
    }
    if (!hostChanged && !tableChanged) return;
    if (tableChanged && this.#table) this.#typeset.delete(this.#table);
    this.update();
  }

  disconnected(): void {
    window.removeEventListener("beforeprint", this.#onBeforePrint);
    window.removeEventListener("afterprint", this.#onAfterPrint);
    this.#children.disconnect();
    this.#resize.disconnect();
    this.#scroller?.removeEventListener("scroll", this.#onScroll);
    this.#stopAnimation();
    // Typesetting that was in flight (or done) while attached may have
    // adopted its stylesheet into a root this table no longer belongs to;
    // reattaching must run the (idempotent) typeset again.
    this.#typeset = new WeakSet();
  }

  update(): void {
    // Our own DOM changes below must not re-trigger this.
    this.#children.disconnect();
    this.#inUpdate = true;
    this.#syncVars();
    this.#syncShell();
    this.#syncCaption();
    this.#syncDescription();
    this.#syncGrid();
    this.#syncToggle();
    this.#syncFitWidth();
    this.#syncNarrow();
    this.#syncTypeset();
    this.#syncScrollable();
    this.#syncAnimation();
    if (this.#regrid) {
      this.#regrid = false;
      this.#syncGrid();
      this.#syncToggle();
      this.#syncScrollable();
    }
    this.#inUpdate = false;
    if (this.#host.isConnected) this.#observe();
  }

  #setVar(name: string, value: string | null): void {
    const prop = `--met-table-${name}-attr`;
    if (value === null) this.#host.style.removeProperty(prop);
    else this.#host.style.setProperty(prop, value);
  }

  #syncVars(): void {
    const h = this.#host;
    const variant = resolveVariant(h.variant);
    // Resolved presets, so table.css keys off a closed set of values: the
    // legacy aliases, the parsed boolean (every false spelling) and the
    // variant's own default column lines. `bands` is `modern` + stripes
    // unless `striped` says otherwise.
    const striped = h.striped ?? h.variant === "bands";
    const lines = (COLUMN_LINES as readonly string[]).includes(
      h.columnLines ?? "",
    )
      ? (h.columnLines as ColumnLines)
      : DEFAULT_LINES[variant];
    setAttr(h, "data-met-variant", variant);
    setAttr(h, "data-met-striped", String(striped));
    setAttr(h, "data-met-lines", lines);
    this.#setVar("max-height", toLength(h.maxHeight?.trim()));
    // Shrink-to-content unless `width` is "full" or a usable length; an
    // unusable value falls back to fit too (table.css keys off
    // data-met-fit for that case).
    const width = h.width?.trim();
    const length =
      width && width !== "fit" && width !== "full" ? toLength(width) : null;
    const fit = width !== "full" && !length;
    setAttr(h, "data-met-fit", fit && width ? "" : null);
    // fit-content itself comes from table.css (so a stacked phone table
    // can still take the full width); only an explicit length is written.
    this.#setVar("width", fit ? null : length);
    this.#setVar("inset", tablePadding(h.padding));
    this.#setVar(
      "max-width",
      typeof h.maxWidth === "number" && h.maxWidth > 0
        ? `${h.maxWidth}px`
        : null,
    );
    this.#setVar("border-color", toColor(h.borderColor));
    this.#setVar("background", toColor(h.background));
    this.#setVar("header-background", toColor(h.headerBackground));
    this.#setVar("text-color", toColor(h.textColor));
    this.#setVar(
      "border-width",
      typeof h.borderWidth === "number" && h.borderWidth >= 0
        ? `${h.borderWidth}px`
        : null,
    );
    this.#setVar(
      "radius",
      typeof h.radius === "number" && h.radius >= 0 ? `${h.radius}px` : null,
    );
    this.#setVar(
      "shadow",
      h.shadow ? (SHADOW_PRESETS[h.shadow] ?? null) : null,
    );
  }

  /**
   * Builds (once) `.met-table__shell > .met-table__scroll-wrap >
   * .met-table__scroll > table`. DokuWiki's own `div.table` is reused as the
   * scroller; otherwise one is generated. Moves nodes, never rewrites them.
   */
  #syncShell(): void {
    const host = this.#host;
    // `host.replaceChildren(...)` / `innerHTML` detached the whole shell.
    if (this.#shell && this.#shell.parentElement !== host) {
      this.#dropShell();
    }
    const table = host.querySelector("table");
    if (table !== this.#table) {
      this.#resize.disconnect();
      this.#table = table;
    }
    if (!table) {
      this.#releaseShell();
      return;
    }

    if (!this.#scroller?.contains(table)) {
      const existing = existingWrapper(table, host, this.#wrap);
      let scroller: HTMLElement;
      if (existing) {
        scroller = existing;
      } else {
        scroller = document.createElement("div");
        scroller.setAttribute("data-met-generated", "");
        table.before(scroller);
        scroller.append(table);
      }
      this.#bindScroller(scroller);
    }
    const scroller = this.#scroller as HTMLElement;
    // Templates add their own table presentation classes to the native
    // table and its wrapper (Bootstrap3: `table table-striped
    // table-condensed`, `table-responsive`). Their rules would fight the
    // component's own, so those classes are dropped here; see
    // `dropTemplateTableClasses`.
    dropTemplateTableClasses(table);
    if (!scroller.hasAttribute("data-met-generated")) {
      dropTemplateTableClasses(scroller);
    }
    table.classList.add("met-table__data");

    if (!this.#shell) {
      // A real <figure> with a <figcaption>: the native, crawler-readable
      // way to say "this caption describes this table" - the table keeps
      // its own aria-labelledby as well.
      this.#shell = document.createElement("figure");
      this.#shell.className = "met-table__shell";
      this.#wrap = document.createElement("div");
      this.#wrap.className = "met-table__scroll-wrap";
      this.#shell.append(this.#wrap);
      scroller.before(this.#shell);
    }
    if (scroller.parentElement !== this.#wrap) {
      (this.#wrap as HTMLElement).append(scroller);
    }
    this.#watchScroller();
  }

  /** Makes `scroller` the scroll region, retiring the previous one. */
  #bindScroller(scroller: HTMLElement): void {
    const previous = this.#scroller;
    if (previous && previous !== scroller) {
      this.#retireScroller(previous);
      // An authored wrapper that is not ours stays where it was.
      if (!previous.hasAttribute("data-met-generated")) {
        this.#shell?.before(previous);
      } else if (previous.parentElement) {
        previous.remove();
      }
    }
    scroller.classList.add("met-table__scroll");
    this.#scroller = scroller;
  }

  #retireScroller(scroller: HTMLElement): void {
    scroller.removeEventListener("scroll", this.#onScroll);
    scroller.classList.remove("met-table__scroll");
    for (const attr of ["tabindex", "role", "aria-label", "aria-labelledby"]) {
      scroller.removeAttribute(attr);
    }
  }

  #dropShell(): void {
    this.#shell = null;
    this.#wrap = null;
    this.#caption?.remove();
    this.#captionHtml = "";
    if (this.#scroller) this.#retireScroller(this.#scroller);
    this.#scroller = null;
  }

  /** The table is gone: undo the shell without leaving a focusable remnant. */
  #releaseShell(): void {
    const shell = this.#shell;
    const scroller = this.#scroller;
    this.#caption?.remove();
    this.#caption = null;
    this.#captionHtml = "";
    if (scroller) this.#retireScroller(scroller);
    if (shell?.parentElement === this.#host) {
      // Only a wrapper this component created is removed; DokuWiki's own
      // `div.table` stays (and is reused if a table comes back).
      const kept = !scroller
        ? []
        : scroller.hasAttribute("data-met-generated")
          ? [...scroller.childNodes]
          : [scroller];
      shell.replaceWith(...kept);
    }
    this.#shell = null;
    this.#wrap = null;
    this.#scroller = null;
  }

  #syncCaption(): void {
    const h = this.#host;
    const shell = this.#shell;
    const wrap = this.#wrap;
    // DOMPurify runs only when the authored title/caption text changed,
    // not on every update (any table prop change lands here).
    const raw = shell && wrap ? tableCaptionHtml(h.title, h.caption) : "";
    const core = richCore;
    if (raw && !core) {
      // Shown at once as plain text (same words, so no layout shift when
      // the rich version replaces it), then upgraded once the pipeline
      // has loaded.
      void loadCore().then(() => {
        if (this.#host.isConnected) this.update();
      });
    }
    const key = core ? raw : `plain:${raw}`;
    if (key !== this.#captionRaw) {
      this.#captionRaw = key;
      this.#captionSanitized = !raw
        ? ""
        : core
          ? core.sanitizeRichText(raw)
          : plainCaptionHtml(h.title, h.caption);
    }
    const html = this.#captionSanitized;

    if (!html || !shell || !wrap) {
      this.#caption?.remove();
      this.#caption = null;
      this.#captionHtml = "";
      this.#unlabelTable();
      return;
    }

    if (!this.#caption) {
      this.#caption = document.createElement("figcaption");
      this.#caption.className = "met-table__caption";
      this.#caption.id = `met-table-caption-${++captionCounter}`;
    }
    const caption = this.#caption;
    // Keyed on the source and on whether the rich pipeline has run, not
    // on the HTML alone: the plain-text placeholder and the sanitized
    // caption are often the same string, and the rich pass must still run
    // (it typesets math and links URLs in place).
    if (key !== this.#captionHtml) {
      this.#captionHtml = key;
      caption.innerHTML = html;
      core?.postProcess(caption, html);
    }
    if (h.captionPosition === "top") {
      if (caption.nextElementSibling !== wrap) wrap.before(caption);
    } else if (caption.previousElementSibling !== wrap) {
      wrap.after(caption);
    }
    if (this.#table && !this.#table.hasAttribute("aria-labelledby")) {
      this.#table.setAttribute("aria-labelledby", caption.id);
    }
  }

  #unlabelTable(): void {
    const t = this.#table;
    if (t?.getAttribute("aria-labelledby")?.startsWith("met-table-caption-")) {
      t.removeAttribute("aria-labelledby");
    }
  }

  /**
   * One walk over the row/column grid for everything that depends on a
   * cell's column: `column-widths`, `column-align`, and the markers
   * table.css needs and cannot derive (`data-met-*`, see its header).
   */
  #syncGrid(): void {
    const table = this.#table;
    if (!table) return;

    table.querySelector(":scope > colgroup[data-met-generated]")?.remove();
    const widths = tokens(this.#host.columnWidths).map(toLength);
    if (widths.some(Boolean)) {
      const colgroup = document.createElement("colgroup");
      colgroup.setAttribute("data-met-generated", "");
      for (const width of widths) {
        const col = document.createElement("col");
        if (width) col.style.width = width;
        colgroup.append(col);
      }
      table.prepend(colgroup);
    }

    // Spans narrowed for `responsive="priority"` (below) are restored
    // first, so the grid is always mapped from what the author wrote.
    for (const cell of table.querySelectorAll<HTMLTableCellElement>(
      "[data-met-colspan]",
    )) {
      cell.colSpan = Number(cell.getAttribute("data-met-colspan")) || 1;
      cell.removeAttribute("data-met-colspan");
    }
    const rows = [...table.rows];
    const { slots, columns } = mapGrid(rows);
    const head = headerRows(table, rows);
    const headRows = rows.filter((row) => head.has(row));
    const aligns = tokens(this.#host.columnAlign).map((t) =>
      (ALIGNMENTS as readonly string[]).includes(t) ? t : null,
    );

    // A row-header column: every column-0 cell is then a label.
    const labelled = slots.some(
      (s) =>
        s.col === 0 &&
        s.cell.tagName === "TH" &&
        !head.has(rows[s.row] as HTMLTableRowElement),
    );
    // Group headers: spanning `<th>` in a header tier that has another tier
    // below it. Alternating tone is what makes adjacent groups legible.
    const groupTone = new Map<HTMLTableCellElement, "a" | "b">();
    const boundaries = new Set<number>();
    if (labelled) boundaries.add(0);
    for (const slot of slots) {
      const tier = headRows.indexOf(rows[slot.row] as HTMLTableRowElement);
      if (
        tier >= 0 &&
        tier < headRows.length - 1 &&
        slot.cell.tagName === "TH" &&
        slot.cell.colSpan > 1
      ) {
        groupTone.set(slot.cell, groupTone.size % 2 === 0 ? "a" : "b");
        boundaries.add(slot.col + slot.cell.colSpan - 1);
      }
    }
    boundaries.delete(columns - 1);

    rows.forEach((row) => {
      const tier = headRows.indexOf(row);
      setAttr(
        row,
        "data-met-head",
        tier < 0
          ? null
          : [
              tier === 0 ? "first" : "",
              tier === headRows.length - 1 ? "last" : "",
              headRows.length === 1 ? "single" : "",
            ]
              .filter(Boolean)
              .join(" "),
      );
    });

    const host = this.#host;
    const bodySlots = slots.filter(
      (s) => !head.has(rows[s.row] as HTMLTableRowElement),
    );

    // Responsive mode. `auto` stacks a simple one-tier table and keeps a
    // grouped (multi-tier or spanning) one scrolling, where stacking would
    // lose the column structure.
    const requested = (RESPONSIVE_MODES as readonly string[]).includes(
      host.responsive ?? "",
    )
      ? (host.responsive as ResponsiveMode)
      : "auto";
    // Simple: exactly one header tier to label the values with, and no
    // spanning cells whose structure stacking would lose.
    const simple =
      headRows.length === 1 &&
      !slots.some((s) => s.cell.colSpan > 1 || s.cell.rowSpan !== 1);
    const mode: ResponsiveMode =
      requested === "auto" ? (simple ? "stack" : "scroll") : requested;
    // Stacked-row markup (labels, ARIA roles) only while the table is
    // actually narrow: a wide table stays plain, unannotated HTML.
    const stacking =
      (mode === "stack" || mode === "cards") &&
      host.hasAttribute("data-met-narrow");
    setAttr(host, "data-met-responsive", mode);

    // One plain label per column from every header tier above it
    // ("Relative error (%) / (a)"), for stacked rows.
    const labels: string[] = [];
    if (stacking) {
      for (const slot of slots) {
        if (!head.has(rows[slot.row] as HTMLTableRowElement)) continue;
        const text = cellLabel(slot.cell);
        if (!text) continue;
        for (let c = slot.col; c < slot.col + slot.cell.colSpan; c++) {
          labels[c] =
            labels[c] && labels[c] !== text ? `${labels[c]} / ${text}` : text;
        }
      }
    }

    // `numeric-align` (on by default): a column whose every body value is
    // a number is right-aligned, so digits line up by place value. An
    // explicit `column-align` token or a DokuWiki alignment wins.
    const numeric = new Set<number>();
    if (host.numericAlign !== false) {
      const seen = new Map<number, boolean>();
      for (const { cell, col } of bodySlots) {
        if (cell.colSpan !== 1 || cell.tagName !== "TD") continue;
        const text = cell.textContent ?? "";
        if (PLACEHOLDER.test(text)) continue;
        seen.set(col, (seen.get(col) ?? true) && NUMERIC.test(text));
      }
      for (const [col, isNumber] of seen) if (isNumber) numeric.add(col);
    }

    // `responsive="priority"`: per-column ranks (`1` always shown), else
    // the label column and the next two stay and the rest may hide.
    const authored = tokens(host.columnPriority).map((t) => {
      const n = Number.parseInt(t, 10);
      return Number.isFinite(n) && n > 0 ? n : 1;
    });
    const priorities = Array.from({ length: columns }, (_, c) =>
      authored.length ? (authored[c] ?? 1) : c < 3 ? 1 : 2,
    );
    const hiddenColumns = new Set<number>();

    for (const { cell, col, row } of slots) {
      const end = col + cell.colSpan - 1;
      setAttr(cell, "data-met-group", groupTone.get(cell) ?? null);
      setAttr(
        cell,
        "data-met-label",
        labelled && col === 0 && cell.colSpan === 1 ? "" : null,
      );
      setAttr(cell, "data-met-group-end", boundaries.has(end) ? "" : null);
      setAttr(cell, "data-met-end", end === columns - 1 ? "" : null);
      // Only single-column cells take a column alignment; spanning (group)
      // headers keep their own, and an author's explicit DokuWiki alignment
      // class always wins.
      const align = aligns[col];
      const authoredAlign = cell.matches(
        ".leftalign, .centeralign, .rightalign",
      );
      setAttr(
        cell,
        "data-met-align",
        cell.colSpan !== 1 || authoredAlign
          ? null
          : (align ?? (numeric.has(col) ? "right" : null)),
      );
      setAttr(cell, "data-met-first", col === 0 ? "" : null);
      // Explicit header associations for assistive technology and
      // crawlers, only where the author gave none: a header tier's cells
      // describe their column (or column group), a body row's leading
      // `<th>` its row.
      const inHead = head.has(rows[row] as HTMLTableRowElement);
      if (cell.tagName === "TH") {
        const inferred = inHead
          ? cell.colSpan > 1
            ? "colgroup"
            : "col"
          : "row";
        if (
          !cell.hasAttribute("scope") ||
          cell.hasAttribute("data-met-scope")
        ) {
          setAttr(cell, "scope", inferred);
          setAttr(cell, "data-met-scope", "");
        }
      }
      // Stacked rows: each body cell carries its column's header as a
      // label (CSS shows it via attr(), so the text is never duplicated
      // into the DOM). The row-label column is the row's own title.
      setAttr(
        cell,
        "data-label",
        stacking && !inHead && !(labelled && col === 0) && labels[col]
          ? labels[col]
          : null,
      );
      const rank = priorities[col] ?? 1;
      setAttr(
        cell,
        "data-met-priority",
        mode === "priority" && rank > 1 && cell.colSpan === 1
          ? String(rank)
          : null,
      );
      if (mode === "priority" && rank > 1 && cell.colSpan === 1) {
        hiddenColumns.add(col);
      }
    }
    // A spanning header over hideable columns: hidden with them when all
    // of its columns hide, otherwise narrowed to the ones still shown
    // (while hidden, and restored above on the next pass), so a column
    // group's heading always sits over exactly its visible columns.
    const collapsed =
      mode === "priority" &&
      host.hasAttribute("data-met-narrow") &&
      !host.hasAttribute("data-met-show-all");
    for (const { cell, col } of slots) {
      if (cell.colSpan === 1) continue;
      let hidden = 0;
      for (let c = col; c < col + cell.colSpan; c++) {
        if (hiddenColumns.has(c)) hidden++;
      }
      setAttr(
        cell,
        "data-met-priority",
        hidden > 0 && hidden === cell.colSpan ? "2" : null,
      );
      if (collapsed && hidden > 0 && hidden < cell.colSpan) {
        cell.setAttribute("data-met-colspan", String(cell.colSpan));
        cell.colSpan -= hidden;
      }
    }
    this.#hiddenColumns = hiddenColumns.size;
    this.#syncRoles(table, rows, head, stacking);
  }

  /**
   * `stack`/`cards` turn the table's parts into blocks, which makes some
   * browsers drop the table from the accessibility tree. Explicit ARIA
   * roles keep it a table for screen readers; they are removed again
   * (only the ones this component set) when the mode changes back.
   */
  #syncRoles(
    table: HTMLTableElement,
    rows: readonly HTMLTableRowElement[],
    head: Set<HTMLTableRowElement>,
    stacking: boolean,
  ): void {
    const mark = (el: Element, role: string | null) => {
      if (role && stacking) {
        if (!el.hasAttribute("role") || el.hasAttribute(ROLE_MARK)) {
          setAttr(el, "role", role);
          setAttr(el, ROLE_MARK, "");
        }
      } else if (el.hasAttribute(ROLE_MARK)) {
        el.removeAttribute("role");
        el.removeAttribute(ROLE_MARK);
      }
    };
    mark(table, "table");
    for (const section of [table.tHead, ...table.tBodies, table.tFoot]) {
      if (section) mark(section, "rowgroup");
    }
    for (const row of rows) {
      mark(row, "row");
      for (const cell of row.cells) {
        mark(
          cell,
          head.has(row)
            ? "columnheader"
            : cell.tagName === "TH"
              ? "rowheader"
              : "cell",
        );
      }
    }
  }

  /**
   * `description`: a longer summary for assistive technology (what the
   * table shows, how to read it), kept visually hidden and linked with
   * `aria-describedby`; also part of the page text crawlers read.
   */
  #syncDescription(): void {
    const text = this.#host.description?.trim() ?? "";
    const wrap = this.#wrap;
    const table = this.#table;
    if (!text || !wrap || !table) {
      this.#description?.remove();
      this.#description = null;
      if (
        table
          ?.getAttribute("aria-describedby")
          ?.startsWith("met-table-description-")
      ) {
        table.removeAttribute("aria-describedby");
      }
      return;
    }
    if (!this.#description) {
      this.#description = document.createElement("p");
      this.#description.className = "met-table__description";
      this.#description.id = `met-table-description-${++captionCounter}`;
    }
    const description = this.#description;
    if (description.textContent !== text) description.textContent = text;
    if (description.parentElement !== wrap) wrap.prepend(description);
    if (!table.hasAttribute("aria-describedby")) {
      table.setAttribute("aria-describedby", description.id);
    }
  }

  /**
   * `responsive="priority"`: below the breakpoint low-priority columns
   * are hidden, and this button brings them back (and hides them again).
   * Shown by CSS only while columns are actually hidden.
   */
  #syncToggle(): void {
    const wrap = this.#wrap;
    const host = this.#host;
    if (!wrap || this.#hiddenColumns === 0) {
      this.#toggle?.remove();
      this.#toggle = null;
      host.removeAttribute("data-met-show-all");
      return;
    }
    if (!this.#toggle) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "met-table__toggle";
      button.addEventListener("click", () => {
        const all = !host.hasAttribute("data-met-show-all");
        host.toggleAttribute("data-met-show-all", all);
        this.update();
      });
      this.#toggle = button;
    }
    const button = this.#toggle;
    const all = host.hasAttribute("data-met-show-all");
    const n = this.#hiddenColumns;
    button.textContent = all
      ? "Show fewer columns"
      : `Show all columns (${n} more)`;
    if (this.#table?.id) setAttr(button, "aria-controls", this.#table.id);
    if (button.parentElement !== wrap) wrap.append(button);
  }

  #syncTypeset(): void {
    const table = this.#table;
    const scroller = this.#scroller;
    // Not while detached: the math stylesheet is adopted into the root the
    // table lives in, which a detached table does not have yet.
    if (
      !table ||
      !scroller ||
      !this.#host.isConnected ||
      this.#typeset.has(table)
    ) {
      return;
    }
    if (richCore) {
      this.#typeset.add(table);
      richCore.enhanceRichDom(scroller);
      return;
    }
    if (!NEEDS_ENHANCEMENT.test(table.textContent ?? "")) {
      this.#typeset.add(table);
      return;
    }
    // Not marked done until it is: a table swapped in while the pipeline
    // loads is enhanced by the update that runs once it has.
    if (this.#enhancing) return;
    this.#enhancing = true;
    void loadCore().then(() => {
      this.#enhancing = false;
      if (this.#host.isConnected) this.#syncTypeset();
    });
  }

  /**
   * A scrolling region (sideways, or down inside `max-height`) must be
   * keyboard-reachable and named, and the wrapper shows a fade only on the
   * side that has more to reveal.
   */
  #syncScrollable(): void {
    const scroller = this.#scroller;
    if (!scroller) return;
    const max = scroller.scrollWidth - scroller.clientWidth;
    const overflow = max > 1;
    const scrollsDown =
      Boolean(this.#host.maxHeight?.trim()) &&
      scroller.scrollHeight - scroller.clientHeight > 1;
    if (overflow || scrollsDown) {
      setAttr(scroller, "tabindex", "0");
      setAttr(scroller, "role", "region");
      if (this.#caption) {
        setAttr(scroller, "aria-labelledby", this.#caption.id);
        setAttr(scroller, "aria-label", null);
      } else {
        setAttr(
          scroller,
          "aria-label",
          this.#host.scrollLabel?.trim() || "Scrollable table",
        );
        // A caption removed since the region was last named must not leave
        // a dangling reference to its (deleted) id.
        setAttr(scroller, "aria-labelledby", null);
      }
    } else {
      for (const attr of [
        "tabindex",
        "role",
        "aria-label",
        "aria-labelledby",
      ]) {
        setAttr(scroller, attr, null);
      }
    }
    const wrap = this.#wrap;
    if (!wrap) return;
    // `scrollLeft` is 0 at the start edge and negative toward the end in RTL.
    const x = scroller.scrollLeft;
    const rtl = isRtl(scroller);
    const hiddenLeft = rtl ? max + x : x;
    const hiddenRight = rtl ? -x : max - x;
    setAttr(wrap, "data-left", String(overflow && hiddenLeft > 1));
    setAttr(wrap, "data-right", String(overflow && hiddenRight > 1));
    this.#syncStickyOffsets();
  }

  /**
   * `data-met-narrow`: the table's room is below `stack-below`, so the
   * `responsive` mode applies (table.css). The room is the host's own
   * width, or its container's for a shrink-to-fit table, whose own width
   * follows its content. Only measured when a mode needs it.
   */
  /**
   * `data-met-wide`: a shrink-to-content table whose content reaches the
   * container's width anyway. It is then laid out as a full-width table -
   * the same width - which lets it compact type and padding to the
   * container (table.css) instead of scrolling. Measured at the fit width
   * each time, so the result is deterministic and never oscillates.
   */
  #syncFitWidth(): void {
    const host = this.#host;
    const parent = host.parentElement;
    const fitMode =
      host.width?.trim() !== "full" && !toLength(host.width?.trim());
    if (!fitMode || !parent || !host.isConnected) {
      setAttr(host, "data-met-wide", null);
      return;
    }
    const was = host.hasAttribute("data-met-wide");
    if (was) host.removeAttribute("data-met-wide");
    const style = getComputedStyle(parent);
    const room =
      parent.clientWidth -
      (Number.parseFloat(style.paddingLeft) || 0) -
      (Number.parseFloat(style.paddingRight) || 0);
    const wide = room > 0 && host.getBoundingClientRect().width >= room - 1;
    if (wide) host.setAttribute("data-met-wide", "");
  }

  #syncNarrow(): void {
    const host = this.#host;
    const mode = host.getAttribute("data-met-responsive");
    if (!mode || mode === "scroll" || !host.isConnected) {
      setAttr(host, "data-met-narrow", null);
      return;
    }
    const rem =
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ||
      16;
    const limit = (BREAKPOINTS[host.stackBelow ?? ""] ?? 40) * rem;
    const box =
      host.width?.trim() !== "full" && !toLength(host.width?.trim())
        ? (host.parentElement ?? host)
        : host;
    const room = box.getBoundingClientRect().width;
    const narrow = room > 0 && room < limit;
    if (narrow === host.hasAttribute("data-met-narrow")) return;
    setAttr(host, "data-met-narrow", narrow ? "" : null);
    // Priority spans and stacked-row markup depend on the narrow state:
    // re-run the grid pass,
    // at the end of the current update or as an update of its own.
    if (mode !== "priority" && mode !== "stack" && mode !== "cards") return;
    if (this.#inUpdate) this.#regrid = true;
    else this.update();
  }

  /**
   * `sticky-header` with several header tiers: each tier sticks below the
   * ones above it, so it needs their combined height as its `top`.
   */
  #syncStickyOffsets(): void {
    const table = this.#table;
    if (!table) return;
    const sticky = this.#host.stickyHeader === true;
    let top = 0;
    for (const row of table.querySelectorAll<HTMLTableRowElement>(
      "tr[data-met-head]",
    )) {
      if (sticky) {
        row.style.setProperty("--met-table-head-top", `${top}px`);
        top += row.getBoundingClientRect().height;
      } else {
        row.style.removeProperty("--met-table-head-top");
      }
    }
  }

  #syncAnimation(): void {
    const requested = this.#host.loadAnimation as AnimationStyle | undefined;
    const style =
      requested && ANIMATION_STYLES.includes(requested) ? requested : "none";
    if (this.#revealed || this.#animation?.style === style) return;
    this.#stopAnimation();
    if (style === "none") return;
    this.#animation = { style };
    this.#animation.stop = runEntranceAnimation(
      this.#host,
      style,
      () => 0,
      () => {
        this.#revealed = true;
      },
    );
  }

  #stopAnimation(): void {
    this.#animation?.stop?.();
    if (!this.#revealed && this.#animation) {
      this.#host.style.removeProperty("opacity");
      this.#host.style.removeProperty("transform");
    }
    this.#animation = null;
  }
}

defineMetLightElement(tableContract, (host) => new TableBehavior(host));
