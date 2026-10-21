import { carouselSlideContract } from "../../contracts/carousel-slide.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";

// A light element, not defineMetElement: a shadow root would stop rendering
// the slide's server-rendered fallback image the moment this upgrades, even
// while its parent <met-carousel> has not yet. No `wiki-*` alias needed
// (see carousel.contract.ts's own header comment).
defineMetLightElement(carouselSlideContract);
