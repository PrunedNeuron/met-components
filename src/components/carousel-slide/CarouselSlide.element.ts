import { carouselSlideContract } from "../../contracts/carousel-slide.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import { getSheet } from "../../shared/stylesheets";
import { CarouselSlide } from "./CarouselSlide";
import styles from "./CarouselSlide.css?inline";

const sheets = [getSheet("carousel-slide", styles)];

// A brand-new component - no legacy `wiki-*` alias needed (see
// carousel.contract.ts's own header comment).
defineMetElement(carouselSlideContract, CarouselSlide, sheets);
