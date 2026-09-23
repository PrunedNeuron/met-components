import { tabsContract } from "../../contracts/tabs.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import { getSheet } from "../../shared/stylesheets";
import { Tabs } from "./Tabs";
import styles from "./Tabs.css?inline";

const sheets = [getSheet("tabs", styles)];

// A brand-new component - no legacy `wiki-*` alias (see
// tabs.contract.ts's own header comment).
defineMetElement(tabsContract, Tabs, sheets);
