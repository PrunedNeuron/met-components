import { tabsContract } from "../../contracts/tabs.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import { getSheet } from "../../shared/stylesheets";
import { Tabs } from "./Tabs";
import styles from "./Tabs.css?inline";

const sheets = [getSheet("tabs", styles)];

// A brand-new component - no legacy `wiki-*` alias (see
// tabs.contract.ts's own header comment).
/**
 * The sticky offset is a typed `<length>` property: a site's CSS minifier
 * (DokuWiki's among them) rewrites `0px` to a bare `0`, which is a valid
 * length but breaks every `calc()` it is used in (the pinned vertical
 * column, the dock's measurements) - pinning then silently stopped. Registered, any length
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
  for (const name of ["--met-tabs-sticky-top"]) {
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
