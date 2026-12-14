import { bibliographyContract } from "../../contracts/bibliography.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import { getSheet } from "../../shared/stylesheets";
import { Bibliography, type BibliographyProps } from "./Bibliography";
import styles from "./Bibliography.css?inline";

defineMetElement<BibliographyProps>(bibliographyContract, Bibliography, [
  getSheet("bibliography", styles),
]);
