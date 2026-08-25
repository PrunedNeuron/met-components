import r2wc from "@r2wc/react-to-web-component";
import { Figure } from "./Figure";

customElements.define(
  "wiki-figure",
  r2wc(Figure, {
    props: {
      src: "string",
      alt: "string",
      title: "string",
      caption: "string",
      width: "number",
      ratio: "string",
      captionAlign: "string",
      captionStyle: "string",
      href: "string",
      fullSrc: "string",
      modifiers: "string",
      radius: "number",
      shadow: "string",
      accentColor: "string",
      background: "string",
      borderWidth: "number",
      borderColor: "string",
      borderOpacity: "number",
      hoverEffect: "string",
      hoverIntensity: "number",
      hoverDuration: "number",
      loadAnimation: "string",
      clickAction: "string",
      zoomPan: "boolean",
      maxZoom: "number",
    },
    shadow: "open",
  }),
);
