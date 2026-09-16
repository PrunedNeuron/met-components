import { carouselContract } from "../../contracts/carousel.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import { getSheet } from "../../shared/stylesheets";
import { Carousel } from "./Carousel";
import styles from "./Carousel.css?inline";

const sheets = [getSheet("carousel", styles)];

// A brand-new component - no legacy `wiki-*` alias (see
// carousel.contract.ts's own header comment). Swiper's own JS/CSS are
// intentionally NOT imported anywhere in this file, or in Carousel.tsx's
// own top-level imports - see shared/swiperEngine.ts's own header comment
// for why (kept confined to its own dynamically-imported chunk).
defineMetElement(carouselContract, Carousel, sheets);
