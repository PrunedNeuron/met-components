import { xrefContract } from "../../contracts/xref.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import inlineStyles from "../../shared/scholar-inline.css?inline";
import { getSheet } from "../../shared/stylesheets";
import { Xref } from "./Xref";

defineMetElement(xrefContract, Xref, [
  getSheet("scholar-inline", inlineStyles),
]);
