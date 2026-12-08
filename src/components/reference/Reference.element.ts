import { referenceContract } from "../../contracts/reference.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import { getSheet } from "../../shared/stylesheets";
import { Reference } from "./Reference";
import styles from "./Reference.css?inline";

defineMetElement(
  referenceContract,
  Reference,
  [getSheet("reference", styles)],
  {
    placeholderSlots: ["", "met-generated"],
    // The list item role, already in place when the element connects: the
    // bibliography's <ul>/<ol> would otherwise hold non-list-item children
    // until React's first commit.
    onConnect: (host) => {
      if (host.parentElement?.localName === "met-bibliography") {
        host.setAttribute("role", "listitem");
      }
    },
  },
);
