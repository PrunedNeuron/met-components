import { createElement, type ReactElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "./harnessApi";

/**
 * Test-only harness. Renders React elements into the page and controls
 * WHEN the real met-components bundle (the DokuWiki plugin's
 * met-components.js lazy loader) is loaded relative to React's first
 * render - the two orders a React application genuinely hits.
 */

type Snippet = { default: () => ReactElement; html: string };
const snippets = import.meta.glob<Snippet>(
  "../../../src/components/docs/generated/snippets/*.tsx",
);

let bundle: Promise<void> | null = null;
function loadBundle(): Promise<void> {
  bundle ??= new Promise((resolveLoad, reject) => {
    const script = document.createElement("script");
    script.type = "module";
    script.src = "../met-components.js";
    script.onload = () => resolveLoad();
    script.onerror = () => reject(new Error("bundle failed to load"));
    document.head.append(script);
  });
  return bundle;
}

function tagsIn(html: string): string[] {
  return [
    ...new Set(
      [...html.matchAll(/<(met-[a-z0-9-]+)/g)].map((m) => m[1] as string),
    ),
  ].filter((n) => !n.startsWith("met-table-"));
}

/**
 * A comparable description of a rendered tree: element names; for
 * met-components the RESOLVED property values (what the component
 * receives - attribute spelling differences such as `lightbox=""` vs
 * `lightbox="true"` do not matter); for native elements their attributes;
 * text with whitespace collapsed.
 */
function summarize(root: Element): unknown[] {
  const out: unknown[] = [];
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.nodeValue ?? "").replace(/\s+/g, " ").trim();
      if (t) out.push(t);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement & Record<string, unknown>;
    if (el.localName.startsWith("met-") && customElements.get(el.localName)) {
      const props: Record<string, unknown> = {};
      // Own enumerable keys are the component's prop accessors - minus the
      // bookkeeping React itself attaches to nodes it renders.
      for (const key of Object.keys(el).sort()) {
        if (key.startsWith("__react")) continue;
        props[key] = el[key];
      }
      out.push({ tag: el.localName, props: JSON.parse(JSON.stringify(props)) });
    } else {
      out.push({
        tag: el.localName,
        // Element-generated ids carry a per-page instance counter
        // (met-table-caption-1, -2, ...); both renderings share the page.
        // Inline styles are compared as parsed declarations: React writes
        // them through the CSSOM, which reserializes the same values.
        attrs: Array.from(el.attributes)
          .map((a) =>
            a.name === "style"
              ? [
                  "style",
                  Array.from(el.style)
                    .sort()
                    .map((p) => `${p}:${el.style.getPropertyValue(p)}`)
                    .join(";"),
                ]
              : [a.name, a.value.replace(/^(met-[a-z-]+-)\d+$/, "$1N")],
          )
          .sort(),
      });
    }
    for (const child of Array.from(el.childNodes)) visit(child);
    out.push(`/${el.localName}`);
  };
  for (const child of Array.from(root.childNodes)) visit(child);
  return out;
}

async function whenUpgraded(root: HTMLElement): Promise<void> {
  const tags = new Set(
    Array.from(root.querySelectorAll("*"))
      .map((el) => el.localName)
      .filter(
        (name) => name.startsWith("met-") && !name.startsWith("met-table-"),
      ),
  );
  await Promise.all([...tags].map((tag) => customElements.whenDefined(tag)));
  await whenRendered(root);
  await whenSettled(root);
}

/**
 * Whether a `<met-tabs>` will enhance into a tablist: the same rules as
 * Tabs.tsx's validateTabs(). A rejected set (fewer than two tabs, a missing
 * id or label, a duplicate id, every tab disabled) deliberately keeps its
 * stacked fallback, so waiting for a tablist would only run into the
 * deadline.
 */
function enhances(tabs: Element): boolean {
  const children = Array.from(tabs.children).filter(
    (child) => child.localName === "met-tab",
  );
  const ids = children.map((tab) => tab.id);
  return (
    children.length > 1 &&
    ids.every(Boolean) &&
    new Set(ids).size === ids.length &&
    children.every((tab) => tab.getAttribute("label")?.trim()) &&
    !children.every((tab) => {
      const disabled = tab.getAttribute("disabled");
      return disabled !== null && disabled !== "false";
    })
  );
}

/**
 * Resolves once every component under `root` has actually rendered: no
 * shadow root still holds its pre-render placeholder slots (removed by
 * React's first commit - defineMetElement.ts), and every `<met-tabs>` has
 * enhanced into its tablist. `whenSettled()`'s quiet window alone could
 * close in the gap between a component being defined and its first
 * commit when that gap had no DOM mutation to reset the timer (seen on a
 * busy CI runner: one copy compared mid-upgrade). At most 5s, like
 * whenSettled().
 */
async function whenRendered(root: HTMLElement): Promise<void> {
  const deadline = performance.now() + 5000;
  const rendered = () =>
    Array.from(root.querySelectorAll("*")).every((el) => {
      const shadow = el.shadowRoot;
      if (!shadow) return true;
      if (shadow.querySelector("[data-met-placeholder]")) return false;
      return (
        el.localName !== "met-tabs" ||
        !enhances(el) ||
        !!shadow.querySelector('[role="tablist"]')
      );
    });
  while (!rendered() && performance.now() < deadline) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

/**
 * Resolves once nothing under `root` has changed for two consecutive
 * animation frames (at most 5s): after whenRendered(), what is left is
 * effects and Tabs' enhancement, each of which mutates the DOM within a
 * frame of the previous step, so two quiet frames mean the upgrade is over.
 */
function whenSettled(root: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    let dirty = false;
    let quietFrames = 0;
    const observer = new MutationObserver(() => {
      dirty = true;
    });
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    const deadline = performance.now() + 5000;
    const tick = () => {
      quietFrames = dirty ? 0 : quietFrames + 1;
      dirty = false;
      if (quietFrames >= 2 || performance.now() > deadline) {
        observer.disconnect();
        resolve();
      } else {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  });
}

function mount(element: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.getElementById("root")?.append(host);
  const root = createRoot(host);
  flushSync(() => root.render(element));
  return host;
}

/**
 * The loader (bootstrap.ts) only imports a component's chunk once an
 * element with that tag is in the DOM, so "registered before React
 * renders" is reproduced the way it happens on a real page: another
 * instance of the tag already exists.
 */
async function prime(tags: string[]): Promise<void> {
  await loadBundle();
  for (const tag of tags) {
    const el = document.createElement(tag);
    el.hidden = true;
    document.body.append(el);
  }
  await Promise.all(tags.map((t) => customElements.whenDefined(t)));
}

window.harness = {
  async render(order, tag, props) {
    if (order === "after") await prime([tag]);
    const host = mount(createElement(tag, props));
    if (order === "before") await loadBundle();
    await whenUpgraded(host);
    const el = host.firstElementChild as HTMLElement & Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const name of Object.keys(props)) {
      const camel = name.replace(/-([a-z0-9])/g, (_, c: string) =>
        c.toUpperCase(),
      );
      out[name] = { property: el[camel], attribute: el.getAttribute(name) };
    }
    return out;
  },
  async compareSnippet(order, id) {
    const entry = Object.entries(snippets).find(([p]) =>
      p.endsWith(`/${id}.tsx`),
    );
    if (!entry) throw new Error(`no snippet ${id}`);
    const mod = await entry[1]();
    const tags = tagsIn(mod.html);
    if (order === "after") await prime(tags);
    const reactHost = mount(createElement(mod.default));
    // The HTML tab's markup, parsed by the browser exactly as a page would.
    const htmlHost = document.createElement("div");
    htmlHost.innerHTML = mod.html;
    document.getElementById("root")?.append(htmlHost);
    if (order === "before") await loadBundle();
    await Promise.all([whenUpgraded(reactHost), whenUpgraded(htmlHost)]);
    return { react: summarize(reactHost), html: summarize(htmlHost) };
  },
};
