import r2wc from "@r2wc/react-to-web-component";
import { MathTex } from "./MathTex";

customElements.define(
  "wiki-math",
  r2wc(MathTex, {
    props: { tex: "string", display: "boolean" },
    shadow: "open",
  }),
);
