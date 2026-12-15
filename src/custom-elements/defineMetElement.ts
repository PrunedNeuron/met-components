import type { ComponentType, ReactNode } from "react";
import { createElement, useLayoutEffect } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import type { ComponentDefaultsConfig } from "../config/config.types";
import {
  autoInjectableDefaultKeys,
  type ComponentContract,
  type PropContractEntry,
  shouldReflectToAttribute,
} from "../contracts/componentContract";
import {
  disconnectDelimitedMath,
  scanDelimitedMathOnConnect,
} from "../shared/delimiterMath";
import tokenStyles from "../shared/generated-tokens.css?inline";
import { setRuntimeInjectedProps } from "../shared/injectedProps";
import {
  getRuntimeConfigOverride,
  subscribeRuntimeConfig,
} from "../shared/runtimeConfigState";
import { buildRuntimeThemeOverrideCss } from "../shared/runtimeTheme";
import { RUNTIME_THEME_SHEET_KEY } from "../shared/runtimeThemeSheet";
import { getSheet, peekSheet } from "../shared/stylesheets";
import {
  buildContractAttributeTable,
  parseContractAttribute,
  readContractAttribute,
} from "./contractAttributes";
import { coerceAssignedValue, stringifyPropValue } from "./propCoercion";
import { resolveAutoInjectableDefaults } from "./runtimeDefaultInjection";
import { upgradeProperty } from "./upgradeProperty";

declare global {
  interface Window {
    /**
     * Set synchronously by `bootstrap.ts`'s `upgrade()` the moment it
     * kicks off a page's one shared runtime-config fetch (before that
     * fetch's own dynamic import of `runtimeConfigStore.ts` has even
     * resolved) - see that module's own comment for why synchronous
     * timing here matters. `connectedCallback` below awaits this (once,
     * for an instance's very first render only) so a component already
     * present in the DOM never paints against the wrong semantic
     * defaults and then visibly snaps to the real site configuration a
     * moment later. Absent entirely outside the DokuWiki plugin
     * (Storybook, tests, a future non-DokuWiki embedding) - the first
     * render simply proceeds immediately there, same as if runtime
     * config didn't exist at all.
     */
    __MET_COMPONENTS_CONFIG_READY__?: Promise<void>;
  }
}

/**
 * The one shared runtime-theme sheet. Its CSS is only built on the first
 * call: getSheet() ignores the text once the key is cached, so building it
 * for every later tag (and alias) was wasted work.
 */
function runtimeThemeSheet(): CSSStyleSheet {
  return (
    peekSheet(RUNTIME_THEME_SHEET_KEY) ??
    getSheet(
      RUNTIME_THEME_SHEET_KEY,
      buildRuntimeThemeOverrideCss(getRuntimeConfigOverride()?.theme),
    )
  );
}

/**
 * Marks the placeholder `<slot>`s a shadow root shows its light DOM through
 * until React's first commit - see `#seedPlaceholder`.
 */
const PLACEHOLDER_ATTR = "data-met-placeholder";

/**
 * Runs `onCommit` once, in the layout phase of the first commit - after the
 * component's own layout effects, before the browser paints.
 */
function FirstCommit({
  onCommit,
  children,
}: {
  onCommit: () => void;
  children?: ReactNode;
}) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberately once per mount
  useLayoutEffect(() => onCommit(), []);
  return children;
}

/**
 * First renders queued by `commitFirstRenderTogether` elements, flushed
 * together - see that option on defineMetElement().
 */
const firstRenderBatch: { run: () => void; host: Element }[] = [];

/**
 * A page upgrading more elements than this at once (a long card grid) renders
 * the ones near the viewport first, in one commit, and the rest in small
 * chunks afterwards. One synchronous commit of hundreds of elements is a
 * single long task that blocks input; below the threshold - every ordinary
 * page - behaviour is unchanged (one commit for all).
 */
export const EAGER_FIRST_RENDER_LIMIT = 24;
export const DEFERRED_CHUNK = 12;

function flushRenders(runs: (() => void)[]): void {
  flushSync(() => {
    for (const run of runs) run();
  });
}

/**
 * Near the viewport, laid out: within one screen above to two below. An
 * element without boxes (inside a closed tab or other `display: none`
 * ancestor) is not visible anywhere yet, so it waits with the far ones.
 */
export function isNearViewport(host: Element): boolean {
  if (host.getClientRects().length === 0) return false;
  const { top, bottom } = host.getBoundingClientRect();
  const height = window.innerHeight;
  return bottom > -height && top < height * 2;
}

type Scheduler = { yield?: () => Promise<void> };

/**
 * Gives the browser a turn (input, paint) between chunks. `scheduler.yield()`
 * resumes ahead of other queued tasks; elsewhere a MessageChannel message
 * is used, which unlike `setTimeout` is not clamped to 1 s in background
 * tabs, so a long page opened in a background tab still finishes promptly.
 */
function yieldToMain(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: Scheduler }).scheduler;
  if (typeof scheduler?.yield === "function") return scheduler.yield();
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

/**
 * Splits a first-render batch: everything in one commit when it is small,
 * otherwise near elements first (one layout read for the whole batch, before
 * anything renders) and the rest in chunks, yielding between them. Each run
 * re-checks its own element is still connected, so removal mid-way is safe.
 */
export async function flushFirstRenderBatch(
  batch: readonly { run: () => void; host: Element }[],
  flush: (runs: (() => void)[]) => void = flushRenders,
): Promise<void> {
  if (batch.length <= EAGER_FIRST_RENDER_LIMIT) {
    flush(batch.map((entry) => entry.run));
    return;
  }
  const near: (() => void)[] = [];
  const far: (() => void)[] = [];
  for (const entry of batch) {
    (isNearViewport(entry.host) ? near : far).push(entry.run);
  }
  if (near.length > 0) flush(near);
  while (far.length > 0) {
    await yieldToMain();
    flush(far.splice(0, DEFERRED_CHUNK));
  }
}

function queueFirstRender(run: () => void, host: Element): void {
  if (firstRenderBatch.length === 0) {
    queueMicrotask(() => {
      void flushFirstRenderBatch(firstRenderBatch.splice(0));
    });
  }
  firstRenderBatch.push({ run, host });
}

/**
 * The project-owned React-to-custom-element adapter (design.md Part
 * XV §69 / implementation.md Phase 2). Every `*.element.ts` module
 * calls only this - no component depends on `@r2wc/core` (or any other
 * bridge library) directly, so the bridge itself stays replaceable.
 *
 * This reimplements the small subset of custom-element machinery
 * `@r2wc/core` previously provided, rather than wrapping it, because its
 * `attributeChangedCallback`/constructor parsing gates on attribute-value
 * *truthiness* instead of *presence* - see propCoercion.ts's own header
 * comment for the exact upstream bug and why that specifically breaks
 * both native bare-boolean attributes and explicitly empty string
 * values. Reimplementing this ~150-line surface directly gives full,
 * testable control over that contract instead of reaching into
 * `@r2wc/core`'s undocumented internals to patch around it.
 *
 * Guarantees (see design.md §9, verified by
 * defineMetElement.test.ts and the Playwright contract tests in
 * tests/browser/):
 *
 * - native bare-boolean attribute semantics (`<met-figure lightbox>`);
 * - removing a boolean attribute means false/absent;
 * - property setters update React and reflect to the attribute;
 * - attribute updates update React;
 * - values assigned before upgrade are preserved and replayed through
 *   the element's real property setters (see upgradeProperty.ts);
 * - canonical and alias tags behave identically (same constructor
 *   factory logic, one fresh instance per tag - a
 *   `CustomElementConstructor` can only be passed to
 *   `customElements.define()` once);
 * - disconnect/reconnect does not leak React roots.
 *
 * Also where `shared/runtimeConfigStore.ts`'s runtime config actually
 * reaches a component (design.md's runtime-config pipeline,
 * implementation.md Phase 9): every `configurableDefault: true` prop the
 * contract does NOT flag `contextDependent` gets its GENUINE runtime
 * override value (never the fully-materialized builtin - see
 * `getRuntimeConfigOverride()`'s own comment) substituted in at render
 * time whenever the prop itself is absent (`undefined`) and a site
 * actually configured it - indistinguishable, from the component's own
 * perspective, from that value having been authored directly, which is
 * exactly what "runtime sits between builtin and explicit" means (design.md
 * §20). No site override for that prop means it stays genuinely absent,
 * deferring entirely to the component/CSS's own builtin fallback - never
 * a concrete copy of that fallback's value, which for several props
 * (Figure's accentColor/background/radius/hoverDuration) would otherwise
 * permanently mask a live theme-variable reference with a frozen
 * snapshot. A `contextDependent` prop (Figure's `lightbox`/`captionAlign`
 * - see componentContract.ts's own comment on that field) is deliberately
 * left out of this auto-fill and handled by the component itself instead,
 * via the `runtimeDefaults` prop - injected unconditionally as a prop slot
 * (same pattern as `container`), but `undefined` unless a site genuinely
 * configured this component, for the identical reason. Every connected
 * instance also subscribes to config changes and re-renders on one - a
 * page's config fetch is async and may resolve after this element's
 * first render (`window.__MET_COMPONENTS_CONFIG_READY__`, awaited once
 * in `connectedCallback` below, closes most of that gap, but a second,
 * later `loadRuntimeConfig()` call - or a slow first one outliving that
 * initial wait - still needs this subscription to actually reach an
 * already-rendered instance).
 */
export function defineMetElement<Props extends object>(
  contract: ComponentContract<Props>,
  // Deliberately just `Props & { container?: ShadowRoot }` here, NOT also
  // `runtimeDefaults` - adding a second optional field to this
  // intersection (tried directly) makes TS's cross-parameter inference of
  // `Props` itself collapse every prop's type to `unknown` (empirically,
  // not just in theory - see git history for the reverted attempts). A
  // component that wants `runtimeDefaults` (currently only Figure.tsx,
  // for its two `contextDependent` props - see componentContract.ts's own
  // comment on that field) simply declares it as its own extra optional
  // field on ITS OWN prop type beyond what this signature requires -
  // still perfectly sound and still type-checks, since TS already allows
  // a function whose parameter type has MORE optional fields than a
  // target parameter type demands (exactly how `container?` itself has
  // always worked: every component declares it locally, even though nothing
  // here calls it out beyond this one shared `container` field). The
  // `renderProps` object `#render()` actually constructs below includes
  // `runtimeDefaults` regardless of whether a given component declares it.
  ReactComponent: ComponentType<Props & { container?: ShadowRoot }>,
  sheets: readonly CSSStyleSheet[],
  options?: {
    shadow?: "open" | "closed";
    /** Light-DOM slots kept visible until the first React commit. */
    placeholderSlots?: readonly string[];
    /**
     * Elements that upgrade in the same task commit their first render
     * together, synchronously, before the browser next paints - instead of
     * one after another across several frames, as concurrent React
     * spreads separate roots' work. For elements whose layout depends on
     * their siblings': the cards of a `<met-card-grid>` share its subgrid
     * rows, so each card that rendered alone resized every row for the
     * others, and a grid of cards visibly reflowed card by card. Flushed
     * in a microtask, never inside a React render or commit. Only the
     * first render; later ones stay concurrent. Kept to small elements:
     * a long batch would be one long task.
     */
    commitFirstRenderTogether?: boolean;
    /**
     * Runs synchronously each time the element connects, before React's
     * first commit - for host attributes (an ARIA role) that must already
     * be right when the element becomes visible to assistive technology.
     */
    onConnect?: (host: HTMLElement) => void;
  },
): void {
  const shadowMode = options?.shadow ?? "open";
  const tags = [contract.tag, ...(contract.aliases ?? [])];
  for (const tag of tags) {
    if (customElements.get(tag)) continue;
    customElements.define(
      tag,
      createMetElementConstructor(
        contract,
        ReactComponent,
        sheets,
        shadowMode,
        options?.commitFirstRenderTogether ?? false,
        options?.placeholderSlots ?? ["", "met-fallback"],
        options?.onConnect,
      ),
    );
  }
}

function createMetElementConstructor<Props extends object>(
  contract: ComponentContract<Props>,
  ReactComponent: ComponentType<Props & { container?: ShadowRoot }>,
  sheets: readonly CSSStyleSheet[],
  shadowMode: "open" | "closed" | undefined,
  commitFirstRenderTogether: boolean,
  placeholderSlots: readonly string[],
  onConnect?: (host: HTMLElement) => void,
): CustomElementConstructor {
  // A contract may document the host's stable HTML `id` (Figure and the
  // scholarly-reference targets do), but `HTMLElement.id` is already the
  // correct native IDL property. Keep it out of the adapter's private prop
  // store/accessor machinery so `document.getElementById()`, fragment
  // navigation, and browser-native attribute reflection remain authoritative.
  // This mirrors defineMetLightElement's long-standing native-id rule.
  const {
    propEntries,
    propToAttr,
    attrToProp,
    aliasToAttr,
    observedAttributes,
  } = buildContractAttributeTable(contract as ComponentContract<object>);
  const autoInjectKeys = autoInjectableDefaultKeys(contract);
  // Appended after `sheets` so it wins the equal-specificity source-order
  // tiebreak against each component's own base `:host` token defaults -
  // see runtimeTheme.ts's own comment. The SAME cached CSSStyleSheet
  // instance (shared/stylesheets.ts's getSheet, keyed by
  // RUNTIME_THEME_SHEET_KEY) every component adopts, so
  // runtimeConfigStore.ts's later `updateSheet` call reaches every one of
  // them at once, live, with no re-adoption needed.
  //
  // The built-in tokens come first, for every component: the runtime sheet
  // above only carries a site config's overrides, so a component whose own
  // CSS does not import generated-tokens.css (cite, xref, reference, ...)
  // still gets the full palette. Component sheets after it can refine.
  const allSheets: CSSStyleSheet[] = [
    getSheet("met-tokens", tokenStyles),
    ...sheets,
    runtimeThemeSheet(),
  ];
  const currentOverride = () =>
    getRuntimeConfigOverride()?.components?.[
      contract.name as keyof ComponentDefaultsConfig
    ] as Record<string, unknown> | undefined;

  class MetElement extends HTMLElement {
    static get observedAttributes(): string[] {
      return observedAttributes;
    }

    #container: ShadowRoot | HTMLElement;
    #props: Record<string, unknown> = {};
    #root: Root | null = null;
    #connected = false;
    #unsubscribeRuntimeConfig: (() => void) | null = null;
    #hasRenderedOnce = false;
    // The raw attribute strings #props was last parsed from, so a
    // re-delivery of the same value (the platform's upgrade-time
    // attributeChangedCallback for attributes the constructor already
    // read, or `setAttribute(name, sameValue)`) neither re-parses - a JSON
    // prop would get a new identity - nor re-renders.
    #parsedAttributes = new Map<string, string | null>();
    // The runtime-config override slice the last render used - see the
    // subscription in connectedCallback.
    #renderedOverride: unknown;
    // Set by disconnectedCallback, cleared by connectedCallback or once
    // actually run - see both methods' own comments on the move-safety
    // mechanism this implements (approved plan: "Physical DOM sorting
    // must preserve upgraded Card state").
    #pendingDisconnectCleanup: (() => void) | null = null;
    #firstRenderQueued = false;

    constructor() {
      super();
      this.#container = shadowMode
        ? this.attachShadow({ mode: shadowMode })
        : this;
      if (this.#container instanceof ShadowRoot) {
        this.#container.adoptedStyleSheets = allSheets;
      }
      this.#seedPlaceholder();
      // Injected unconditionally, matching @r2wc/core's own prior
      // behavior - see shared/hostEvents.ts, which reads it back out to
      // dispatch host-level CustomEvents.
      this.#props.container = this.#container;

      // Authoritative initial read: presence-gated (see propCoercion.ts),
      // not relying on the browser also calling attributeChangedCallback
      // during upgrade for already-present attributes - that ordering is
      // spec-guaranteed but not worth depending on across jsdom/Playwright/
      // real browsers when reading directly here is just as simple.
      for (const [attrName, propName] of attrToProp) {
        this.#parsedAttributes.set(attrName, this.getAttribute(attrName));
        const entry = contract.props[propName as keyof Props] as unknown as
          | PropContractEntry
          | undefined;
        if (!entry) continue;
        const raw = readContractAttribute(this, attrName, entry);
        if (raw !== null) {
          this.#props[propName] = parseContractAttribute(
            contract.tag,
            attrName,
            entry,
            raw,
          );
        }
      }
      for (const alias of aliasToAttr.keys()) {
        this.#parsedAttributes.set(alias, this.getAttribute(alias));
      }

      // Every prop gets a real accessor property, defined per-instance
      // (not on the class prototype) so these closures - lexically
      // inside the class body/constructor - can reach the #private
      // fields above directly; a module-level helper function could not.
      for (const [propName, entry] of propEntries) {
        const attrName = propToAttr.get(propName);
        const preUpgradeValue = upgradeProperty(this, propName);

        Object.defineProperty(this, propName, {
          enumerable: true,
          configurable: true,
          get: (): unknown => this.#props[propName],
          set: (assigned: unknown): void => {
            let value = coerceAssignedValue(entry.kind, assigned);
            // Nothing changed for a scalar - no reflection, no render.
            // (JSON values follow the "same object means changed" rule
            // below instead.)
            if (
              entry.kind !== "json" &&
              Object.is(value, this.#props[propName])
            )
              return;
            // Re-assigning the same array/object (after mutating it in
            // place) is how plain JS says "this changed" - pass a shallow
            // copy, so components memoizing on the value's identity
            // (FigureGrid's validated `images`) see a new value.
            if (
              entry.kind === "json" &&
              value === this.#props[propName] &&
              typeof value === "object" &&
              value !== null
            ) {
              value = Array.isArray(value) ? [...value] : { ...value };
            }
            this.#props[propName] = value;
            // `shouldReflectToAttribute` gates the PROPERTY -> ATTRIBUTE
            // direction only - a structured (`kind: "json"`) prop like
            // `images` defaults to not reflecting (see
            // PropContractEntry.reflect's own comment): round-tripping
            // through JSON.stringify/JSON.parse on every JS-side update
            // changes its own object identity for no benefit, can be
            // lossy, and costs real work for a large value. The other
            // direction (an authored attribute parsing INTO this
            // property, both the initial pre-upgrade read above and
            // attributeChangedCallback below) is entirely unaffected -
            // wiki-authored markup must always be able to set a prop's
            // initial value, `json`-kind included.
            if (attrName && shouldReflectToAttribute(entry)) {
              const stringified = stringifyPropValue(entry.kind, value);
              if (this.getAttribute(attrName) !== stringified) {
                // Reflecting the attribute triggers
                // attributeChangedCallback, which re-parses and
                // re-renders - no separate render call needed here.
                if (stringified === null) this.removeAttribute(attrName);
                else this.setAttribute(attrName, stringified);
                return;
              }
            } else if (attrName) {
              // The property now differs from what the attribute says, so
              // a later setAttribute() must apply even if its string is
              // the one last parsed.
              this.#parsedAttributes.delete(attrName);
            }
            this.#render();
          },
        });

        // Pre-upgrade replay (design.md §11): a value assigned as a
        // plain own property before this class was defined must survive
        // - reassign it now through the accessor just installed above,
        // so it's threaded into #props/attribute-reflection/render
        // exactly like a normal post-upgrade assignment.
        if (preUpgradeValue !== undefined) {
          (this as unknown as Record<string, unknown>)[propName] =
            preUpgradeValue;
        }
      }
    }

    /**
     * Invoked by the platform instead of disconnectedCallback+
     * connectedCallback when this element is moved via the standard
     * `Element.prototype.moveBefore()` (where supported) - a genuinely
     * state-preserving reparent: React root, runtime-config subscription,
     * and all component-local state stay exactly as they were.
     * disconnectedCallback never fires for this kind of move at all, so
     * there is nothing here to cancel - `#connected` was never flipped.
     * Re-renders defensively (cheap, and correct even though nothing
     * currently depends on this element's position) rather than assuming
     * no consumer ever will.
     */
    connectedMoveCallback(): void {
      if (this.#connected) this.#render();
    }

    connectedCallback(): void {
      if (this.#pendingDisconnectCleanup) {
        // disconnectedCallback ran earlier in this same task and
        // connectedCallback is firing again before that cleanup's
        // deferred microtask has run - on an engine without
        // Element.prototype.moveBefore, this is exactly what a plain
        // synchronous insertBefore()/appendChild() reparent looks like
        // (CardGrid's sort-engine fallback path). Treat it as a move:
        // cancel the pending cleanup outright, keeping the existing React
        // root and runtime-config subscription untouched - never create a
        // second root, never unsubscribe/resubscribe for a move that was
        // never a real disconnect. `#connected` was already left `true`
        // by disconnectedCallback below for exactly this reason.
        this.#pendingDisconnectCleanup = null;
        // Re-render defensively, exactly like connectedMoveCallback does
        // (see its own comment) - cheap, and gives any hook whose value
        // depends on this element's CURRENT ancestry (e.g. Card's own
        // `useCardGridCoordination`, which recomputes its nearest
        // `<met-card-grid>` from the live DOM on every render rather than
        // caching it once - see that hook's own comment) a chance to
        // notice a genuine cross-parent move through this same fallback
        // path, not just the platform's own `moveBefore()` path.
        this.#render();
        return;
      }
      this.#connected = true;
      onConnect?.(this);
      scanDelimitedMathOnConnect(this, contract);
      // Re-renders on every future runtime-config load, not just this
      // one subscription callback firing once - a page's config may load
      // after this element already connected and rendered against the
      // built-in default (the common case: the fetch is async, this
      // custom element upgrades synchronously as soon as it's parsed).
      //
      // Skipped when this component's own override slice is unchanged:
      // deepMergeConfig keeps unpatched branches by identity, and theme
      // changes reach every instance through the shared adopted sheet, so
      // only a change to this component's own defaults needs a render.
      this.#unsubscribeRuntimeConfig = subscribeRuntimeConfig(() => {
        if (
          this.#hasRenderedOnce &&
          currentOverride() === this.#renderedOverride
        )
          return;
        this.#render();
      });

      // Defers only the very first render of this instance, and only
      // when a page-wide runtime-config fetch is genuinely already
      // under way (see the `__MET_COMPONENTS_CONFIG_READY__` global's own
      // comment above) - eliminates the "paints with built-in semantic
      // defaults, then immediately snaps to the site's real
      // configuration" flash for content that's already in the DOM when
      // this element upgrades. `loadRuntimeConfig` always settles (fail-
      // open on any error - see runtimeConfigStore.ts), so this never
      // hangs a render indefinitely under normal network conditions. A
      // reconnect (this.#hasRenderedOnce already true) never re-defers -
      // by then the page's one config fetch has long since settled
      // either way, and there's nothing left to wait for.
      const pendingConfig = this.#hasRenderedOnce
        ? undefined
        : window.__MET_COMPONENTS_CONFIG_READY__;
      if (pendingConfig) {
        // `.then(onSettled, onSettled)`, not `.finally()`: `loadRuntimeConfig`
        // itself never rejects (it fails open - see runtimeConfigStore.ts),
        // but this promise is a plain page-level global a future caller
        // could still reject; `.finally()`'s own returned promise re-throws
        // on a rejection nothing here awaits, which becomes an unhandled
        // rejection. Passing the same callback for both outcomes gets the
        // "settled, either way" behavior without that risk.
        // Only if nothing rendered meanwhile: applying the config already
        // re-rendered through the subscription above.
        const onSettled = () => {
          if (this.#connected && !this.#hasRenderedOnce) this.#render();
        };
        pendingConfig.then(onSettled, onSettled);
        return;
      }
      this.#render();
    }

    /**
     * Deferred (not immediate) destructive cleanup - see the approved
     * plan's "Physical DOM sorting must preserve upgraded Card state"
     * section. A plain `insertBefore()`/`appendChild()` reparent (the
     * fallback used on engines without `Element.prototype.moveBefore`,
     * e.g. by `<met-card-grid>`'s sort engine) triggers
     * disconnectedCallback immediately followed by connectedCallback,
     * synchronously, within the same task. Rather than tearing the React
     * root down here and immediately recreating it in connectedCallback
     * (a real, visible teardown/remount - resetting image-load state,
     * replaying entrance animations, losing focus), the actual cleanup
     * (unsubscribe + unmount) is deferred by one microtask; if
     * connectedCallback fires again before that microtask runs, it
     * cancels this cleanup outright instead (see connectedCallback's own
     * comment) - a move, not a real removal. `#connected` deliberately
     * stays `true` through this deferred window (not flipped to `false`
     * here) so a move is never observably "disconnected" for even a
     * moment; the cleanup closure itself is what actually flips it once
     * it determines the removal was real.
     */
    disconnectedCallback(): void {
      const unsubscribe = this.#unsubscribeRuntimeConfig;
      const root = this.#root;
      const cleanup = () => {
        disconnectDelimitedMath(this);
        this.#connected = false;
        unsubscribe?.();
        this.#unsubscribeRuntimeConfig = null;
        root?.unmount();
        this.#root = null;
      };
      this.#pendingDisconnectCleanup = cleanup;
      queueMicrotask(() => {
        if (this.#pendingDisconnectCleanup === cleanup) {
          this.#pendingDisconnectCleanup = null;
          cleanup();
        }
      });
    }

    attributeChangedCallback(
      name: string,
      _oldValue: string | null,
      newValue: string | null,
    ): void {
      // An alias attribute (`row-height`) drives its canonical prop
      // (`target-row-height`) whenever the canonical one is absent.
      const attribute = aliasToAttr.get(name) ?? name;
      const propName = attrToProp.get(attribute);
      if (!propName) return;
      if (
        this.#parsedAttributes.has(name) &&
        this.#parsedAttributes.get(name) === newValue
      )
        return;
      this.#parsedAttributes.set(name, newValue);
      const entry = contract.props[propName as keyof Props] as unknown as
        | PropContractEntry
        | undefined;
      if (!entry) return;
      if (attribute !== name && this.hasAttribute(attribute)) return;
      this.#props[propName] = parseContractAttribute(
        contract.tag,
        attribute,
        entry,
        readContractAttribute(this, attribute, entry),
      );
      this.#render();
    }

    #render(): void {
      if (!this.#connected) return;
      this.#hasRenderedOnce = true;
      if (commitFirstRenderTogether && !this.#root) {
        // Rendered with the props current at flush time, so a change in
        // between needs nothing more. `isConnected`, not #connected: a
        // removal's cleanup is itself deferred (move safety), so an
        // element removed in the meantime still reads as connected.
        if (!this.#firstRenderQueued) {
          this.#firstRenderQueued = true;
          queueFirstRender(() => {
            this.#firstRenderQueued = false;
            if (this.#connected && this.isConnected) this.#renderNow();
          }, this);
        }
        return;
      }
      this.#renderNow();
    }

    #renderNow(): void {
      if (!this.#root) {
        this.#seedPlaceholder();
        this.#root = createRoot(this.#container);
      }
      // A fresh object per render, built from #props - never mutates
      // #props itself, which stays the authoritative record of what the
      // author/JS actually set (backing every property getter above);
      // injecting a runtime default straight into #props would make
      // `element.someProp` read back a value nobody ever actually
      // assigned, breaking that accessor's own contract.
      //
      // Deliberately sourced from `getRuntimeConfigOverride()`, NOT
      // `getRuntimeConfig().components[...]` (which is always fully
      // present, builtin defaults included) - see that function's own
      // comment. Several `configurableDefault` props (Figure's
      // accentColor/background/radius/hoverDuration) have a builtin
      // fallback that's itself only a reference to a theme custom
      // property; injecting the fully-materialized builtin value here
      // as a concrete prop would permanently pin that component's own
      // CSS variable, masking a later `theme.colors.*` runtime override
      // for every instance that never configured this prop specifically.
      // Reading only the genuine override delta means an unconfigured
      // prop stays genuinely absent - undefined, exactly as if runtime
      // config didn't exist - so the component/CSS's own builtin
      // fallback (which may itself be a live theme-variable reference)
      // keeps resolving through the cascade normally, and only a real
      // site override ever becomes a concrete injected value.
      const runtimeOverride = currentOverride();
      this.#renderedOverride = runtimeOverride;
      // The actual auto-fill loop below is `runtimeDefaultInjection.ts`'s
      // own `resolveAutoInjectableDefaults` - CardGrid.element.ts's
      // bespoke equivalent (extracted specifically so IT could reuse this
      // exact mechanism without `defineMetElement`) calls the identical
      // function. Calling it here too, rather than keeping this file's
      // own separate inline copy of the same loop, is what actually makes
      // it shared in fact, not just in a header comment - two independent
      // copies of "auto-fill from the override delta" could otherwise
      // silently drift apart.
      const resolved = resolveAutoInjectableDefaults(
        contract.name as keyof ComponentDefaultsConfig,
        autoInjectKeys,
        this.#props,
      );
      // Which values the site's configuration filled in (see
      // shared/injectedProps.ts): a preset ranks above them.
      setRuntimeInjectedProps(
        this,
        new Set(
          autoInjectKeys.filter(
            (key) =>
              this.#props[key] === undefined && resolved[key] !== undefined,
          ),
        ),
      );
      const renderProps: Record<string, unknown> = {
        ...resolved,
        runtimeDefaults: runtimeOverride,
      };
      this.#root.render(
        createElement(
          FirstCommit,
          { onCommit: this.#removePlaceholder },
          createElement(ReactComponent, renderProps as Props),
        ),
      );
    }

    /**
     * A shadow root hides the host's light DOM until something slots it,
     * and React's first commit is asynchronous (and may also wait for the
     * page's runtime config) - so without this, server-rendered content
     * such as stacked tab panels or a figure's fallback image would vanish
     * for at least one frame between the upgrade and that commit. A plain
     * default `<slot>` keeps showing it; the first commit removes it in its
     * layout phase, before the component's own rendering is painted. React
     * never clears a ShadowRoot container itself.
     */
    #seedPlaceholder(): void {
      const container = this.#container;
      if (!(container instanceof ShadowRoot) || container.firstChild) return;
      // Keep the component's server-rendered slots visible until React commits.
      for (const name of placeholderSlots) {
        const slot = document.createElement("slot");
        if (name) slot.name = name;
        slot.setAttribute(PLACEHOLDER_ATTR, "");
        container.append(slot);
      }
    }

    #removePlaceholder = (): void => {
      if (!(this.#container instanceof ShadowRoot)) return;
      for (const child of [...this.#container.children]) {
        if (child.hasAttribute(PLACEHOLDER_ATTR)) child.remove();
      }
    };
  }

  return MetElement;
}
