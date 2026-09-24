import { citeContract } from "../../contracts/cite.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import inlineStyles from "../../shared/scholar-inline.css?inline";
import { getSheet } from "../../shared/stylesheets";
import { Cite } from "./Cite";

defineMetElement(citeContract, Cite, [
  getSheet("scholar-inline", inlineStyles),
]);
