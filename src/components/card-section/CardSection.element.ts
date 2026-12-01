import { cardSectionContract } from "../../contracts/card-section.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import baseStyles from "../../shared/card-base.css?inline";
import { getSheet } from "../../shared/stylesheets";
import { CardSection } from "./CardSection";
import styles from "./CardSection.css?inline";

const sheets = [
  getSheet("card-base", baseStyles),
  getSheet("card-section", styles),
];

defineMetElement(cardSectionContract, CardSection, sheets, {
  commitFirstRenderTogether: true,
});
