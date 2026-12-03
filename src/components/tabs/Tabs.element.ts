import { tabsContract } from "../../contracts/tabs.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import { getSheet } from "../../shared/stylesheets";
import { Tabs } from "./Tabs";
import styles from "./Tabs.css?inline";

const sheets = [getSheet("tabs", styles)];

// A brand-new component - no legacy `wiki-*` alias (see
// tabs.contract.ts's own header comment).
/**
 * The sticky offsets are typed `<length>` properties: a site's CSS
 * minifier (DokuWiki's among them) rewrites `0px` to a bare `0`, which is
 * a valid length but breaks the `calc()` the pinned strip adds its inset
 * to - the strip then silently stopped pinning. Registered, any length
 * (bare `0` included) computes to `px`. Registered once per document;
 * an earlier registration (another bundle, a site stylesheet's
 * `@property`) is fine.
 */
function registerLengthProperties(): void {
  if (
    typeof CSS === "undefined" ||
    typeof CSS.registerProperty !== "function"
  ) {
    return;
  }
  for (const name of [
    "--met-tabs-sticky-top",
    "--met-tabs-stuck-inset-resolved",
  ]) {
    try {
      CSS.registerProperty({
        name,
        syntax: "<length>",
        inherits: true,
        initialValue: "0px",
      });
    } catch {
      // Already registered.
    }
  }
}

registerLengthProperties();
defineMetElement(tabsContract, Tabs, sheets);
