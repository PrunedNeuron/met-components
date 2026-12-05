import { slideContract } from "../../contracts/slide.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";

/**
 * `<met-slide>` renders nothing itself: the server's `<figure>` is the slide
 * and `<met-slider>` enhances it. The element only gives scripts typed,
 * coerced properties (`slide.href = "..."`) like every other component.
 */
defineMetLightElement(slideContract);
