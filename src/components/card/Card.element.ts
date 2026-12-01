import { cardContract } from "../../contracts/card.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import baseStyles from "../../shared/card-base.css?inline";
import { getSheet } from "../../shared/stylesheets";
import { Card, type CardProps } from "./Card";
import styles from "./Card.css?inline";

const sheets = [getSheet("card-base", baseStyles), getSheet("card", styles)];

defineMetElement<CardProps>(cardContract, Card, sheets, {
  commitFirstRenderTogether: true,
});
