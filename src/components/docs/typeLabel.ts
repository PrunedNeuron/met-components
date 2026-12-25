import type { PropContractEntry } from "../../contracts/componentContract";

/**
 * What a structured (`kind: "json"`) prop holds. The contract only says
 * "json"; these are the names of the props' own TypeScript types, with
 * enough of their shape to write one.
 */
const JSON_TYPES: Record<string, string> = {
  "figure-grid.images": "FigureSpec[] - [{ src, alt, title, caption, ... }]",
  "figure-grid.figureDefaults": "object of inheritable Figure props",
  "project.figureDefaults": "object of inheritable Figure props",
  "card-grid.cardDefaults": "object of inheritable Card props",
};

/** A prop's type as the docs name it, in Storybook's controls and the API tables. */
export function typeLabel(
  component: string,
  prop: string,
  entry: PropContractEntry,
): string {
  switch (entry.kind) {
    case "enum":
      return (entry.values ?? [])
        .map((v) => JSON.stringify(String(v)))
        .join(" | ");
    case "numberOrAuto":
      return 'number | "auto"';
    case "json": {
      const type = JSON_TYPES[`${component}.${prop}`];
      if (!type) throw new Error(`${component}.${prop}: name its JSON type`);
      return type;
    }
    default:
      return entry.kind;
  }
}
