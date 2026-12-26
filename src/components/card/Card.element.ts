import { cardContract } from "../../contracts/card.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import badgeStyles from "../../shared/badge.css?inline";
import baseStyles from "../../shared/card-base.css?inline";
import { getSheet } from "../../shared/stylesheets";
import { Card, type CardProps } from "./Card";
import styles from "./Card.css?inline";

const sheets = [
  getSheet("card-base", baseStyles),
  getSheet("badge", badgeStyles),
  getSheet("card", styles),
];

defineMetElement<CardProps>(cardContract, Card, sheets, {
  commitFirstRenderTogether: true,
});
