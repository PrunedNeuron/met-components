import { BADGE_VARIANTS } from "../../shared/badge";
import { toPlainText } from "../../shared/plainText";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

const attr = (slide: Element, name: string): string =>
  slide.getAttribute(name)?.trim() ?? "";

/**
 * The markup the DokuWiki plugin writes for a slide, built in the browser
 * for slides authored directly (JS, Storybook, hand-written HTML). A slide
 * that already carries its `figure` is left exactly as it is: on a wiki
 * page the server's markup is the slide.
 *
 * Text goes in with `textContent`; the rich pipeline replaces a caption
 * that has HTML in it once it has loaded (see `richCaptions`).
 */
export function ensureSlideMarkup(slide: HTMLElement, level: number): void {
  if (slide.querySelector(":scope > .met-slide__figure")) return;
  const body = [...slide.childNodes].filter(
    (n) => n.nodeType !== Node.TEXT_NODE || (n.textContent ?? "").trim(),
  );
  slide.replaceChildren();

  const figure = el("figure", "met-slide__figure");
  const media = el("div", "met-slide__media");
  const src = attr(slide, "src");
  if (src) {
    const img = document.createElement("img");
    img.src = src;
    const srcset = attr(slide, "srcset");
    if (srcset) img.srcset = srcset;
    const sizes = attr(slide, "sizes");
    if (sizes) img.sizes = sizes;
    img.alt = attr(slide, "alt") || toPlainText(attr(slide, "title"));
    img.loading = "lazy";
    img.decoding = "async";
    media.append(img);
  }
  const badge = attr(slide, "badge");
  if (badge) {
    const look = attr(slide, "badge-variant");
    const b = el(
      "span",
      (BADGE_VARIANTS as readonly string[]).includes(look)
        ? `met-slide__badge met-slide__badge--${look}`
        : "met-slide__badge",
    );
    b.textContent = badge;
    media.append(b);
  }
  figure.append(media);

  const caption = el("figcaption", "met-slide__caption");
  // The glass caption itself never animates (a backdrop-filter inside an
  // animating-opacity ancestor loses its blur); this inner body does.
  const bodyEl = el("div", "met-slide__body");
  const eyebrow = attr(slide, "eyebrow");
  if (eyebrow) {
    const e = el("div", "met-slide__eyebrow");
    e.textContent = eyebrow;
    bodyEl.append(e);
  }
  const title = attr(slide, "title");
  if (title) {
    const h = el(`h${level}` as "h3", "met-slide__title");
    h.textContent = toPlainText(title);
    bodyEl.append(h);
  }
  if (body.length) {
    const text = el("div", "met-slide__text");
    text.append(...body);
    bodyEl.append(text);
    bodyCaptions.add(slide);
  } else {
    const raw = attr(slide, "caption");
    if (raw) bodyEl.append(captionText(raw));
  }

  const href = attr(slide, "href");
  if (href) {
    const a = el("a", "met-slide__cta");
    a.href = href;
    a.textContent = attr(slide, "action-label") || "More Information";
    if (attr(slide, "target") === "_blank") {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    bodyEl.append(a);
  }
  if (bodyEl.childNodes.length) {
    caption.append(bodyEl);
    figure.append(caption);
  }
  slide.append(figure);
}

const bodyCaptions = new WeakSet<HTMLElement>();
function captionText(raw: string) {
  const text = el("div", "met-slide__text");
  text.textContent = toPlainText(raw);
  if (/[<&]/.test(raw)) text.setAttribute("data-met-rich", raw);
  return text;
}

/** Give a changed attribute its own node so pending work can never
 * overwrite it. Preserve all other SSR nodes, including the action. */
export function replaceSlideCaption(slide: HTMLElement): void {
  if (bodyCaptions.has(slide)) return;
  const figure = slide.querySelector(":scope > .met-slide__figure");
  if (!figure) return;
  const raw = attr(slide, "caption");
  const old = figure.querySelector(".met-slide__text");
  if (!raw) {
    old?.remove();
    return;
  }
  const text = captionText(raw);
  if (old) {
    old.replaceWith(text);
    return;
  }
  let body = figure.querySelector(".met-slide__body");
  if (!body) {
    const caption = el("figcaption", "met-slide__caption");
    body = el("div", "met-slide__body");
    caption.append(body);
    figure.append(caption);
  }
  body.insertBefore(text, body.querySelector(":scope > .met-slide__cta"));
}
