import { getFigureDescriptor } from "../../shared/figureDescriptor";
import { escapeHtml, toPlainText } from "../../shared/plainText";
import { SCHOLAR_LABEL_ATTR } from "../../shared/scholarHostLabel";
import { isSafeUrl } from "../../shared/urlSafety";

/** What a cross-reference's preview shows of the element it points at. */
export type PreviewTarget = {
  kind: "figure" | "table";
  title?: string;
  titleSource?: string;
  caption?: string;
  captionSource?: string | Element;
  /** Every picture of the target, in page order. */
  images: string[];
};

const FIGURES = "met-figure, wiki-figure";

function figureSource(figure: Element): string | undefined {
  const descriptor =
    figure instanceof HTMLElement ? getFigureDescriptor(figure) : undefined;
  return descriptor?.src || figure.getAttribute("src") || undefined;
}

/** The `src`s of a grid's `images` list: the property once it is set, else
 * the JSON attribute. Anything malformed is skipped, as the grid does. */
function listedSources(grid: Element): (string | undefined)[] {
  let list = (grid as Element & { images?: unknown }).images;
  if (!Array.isArray(list)) {
    try {
      list = JSON.parse(grid.getAttribute("images") ?? "[]");
    } catch {
      return [];
    }
  }
  return Array.isArray(list)
    ? list.map((item) =>
        typeof item?.src === "string" ? (item.src as string) : undefined,
      )
    : [];
}

const safeImages = (sources: (string | undefined)[]): string[] =>
  sources.filter((src): src is string => Boolean(src && isSafeUrl(src, true)));

const plain = (value: string | undefined) =>
  value ? toPlainText(value) : undefined;

const EMPTY_LINK = /<(met-(?:cite|xref))\b(?:"[^"]*"|'[^']*'|[^>"'])*><\/\1>/g;

/** A caption attribute with the words of its citations and cross-references
 * filled in. Those elements are written empty and show their text in their
 * own shadow root, so it is taken from the caption the target rendered. */
function withLinkLabels(
  target: HTMLElement,
  caption: string | undefined,
): string | undefined {
  if (!caption?.includes("<met-")) return caption;
  const links = [
    ...(target.shadowRoot ?? target).querySelectorAll(
      ':is([part="caption"], .met-table__caption) :is(met-cite, met-xref)',
    ),
  ];
  return caption.replace(EMPTY_LINK, (markup) => {
    const index = links.findIndex((link) => {
      const id = link.getAttribute("ref") ?? link.getAttribute("target");
      return markup.includes(`"${id}"`) || markup.includes(`'${id}'`);
    });
    const [link] = index < 0 ? [] : links.splice(index, 1);
    const label = link?.getAttribute(SCHOLAR_LABEL_ATTR);
    return label ? escapeHtml(label) : markup;
  });
}

/** Panels named one by one ("(a) Antenna. (b) Prototype.") stand in for
 * the shared caption a grid does not have. */
function panelCaptions(figures: Element[]): string | undefined {
  const panels = figures.flatMap((figure) => {
    const panel = previewTarget(figure);
    const text = [panel?.title, panel?.caption].filter(Boolean).join(": ");
    return text ? [/[.!?]$/.test(text) ? text : `${text}.`] : [];
  });
  return panels.length > 0 ? panels.join(" ") : undefined;
}

/** The preview of a figure, a figure grid or a table; `undefined` for any
 * other target, which has nothing to show beyond its name. */
export function previewTarget(
  target: Element | null,
): PreviewTarget | undefined {
  if (!(target instanceof HTMLElement)) return undefined;
  const attribute = (name: string) => target.getAttribute(name) || undefined;
  switch (target.localName) {
    case "met-figure":
    case "wiki-figure": {
      const descriptor = getFigureDescriptor(target);
      const titleSource = descriptor?.title || attribute("title");
      const caption = withLinkLabels(
        target,
        descriptor?.caption || attribute("caption"),
      );
      const body = target.querySelector(':scope > [slot="caption"]');
      return {
        kind: "figure",
        title: plain(titleSource),
        titleSource,
        // A body descriptor is already plain text. Parsing it as markup
        // again would discard literal text and decode entities twice.
        caption: body ? caption : plain(caption),
        captionSource: body ?? caption,
        images: safeImages([figureSource(target)]),
      };
    }
    case "met-figure-grid":
    case "wiki-figure-grid":
    case "met-table": {
      const figures = [...target.querySelectorAll(FIGURES)];
      const isTable = target.localName === "met-table";
      const shared = withLinkLabels(target, attribute("caption"));
      return {
        kind: isTable ? "table" : "figure",
        title: plain(attribute("title")),
        titleSource: attribute("title"),
        caption:
          plain(shared) ?? (isTable ? undefined : panelCaptions(figures)),
        captionSource: shared,
        images: isTable
          ? []
          : safeImages(
              figures.length > 0
                ? figures.map(figureSource)
                : listedSources(target),
            ),
      };
    }
    default:
      return undefined;
  }
}
