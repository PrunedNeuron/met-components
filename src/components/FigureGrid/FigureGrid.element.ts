import r2wc from "@r2wc/react-to-web-component";
import { FigureGrid } from "./FigureGrid";

customElements.define(
  "wiki-figure-grid",
  r2wc(FigureGrid, {
    props: {
      images: "json",
      title: "string",
      caption: "string",
      captionAlign: "string",
      captionStyle: "string",
      width: "number",
      columns: "number",
      layout: "string",
      rowHeight: "number",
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
