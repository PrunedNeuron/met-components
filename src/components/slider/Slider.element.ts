import { sliderContract } from "../../contracts/slider.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";
import { SliderBehavior } from "./sliderBehavior";

defineMetLightElement(sliderContract, (host) => new SliderBehavior(host));
