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
  },
);
