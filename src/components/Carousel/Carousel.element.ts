import r2wc from "@r2wc/react-to-web-component";
import { Carousel } from "./Carousel";

customElements.define(
  "wiki-carousel",
  r2wc(Carousel, {
    props: { slides: "json" },
    shadow: "open",
  }),
);
