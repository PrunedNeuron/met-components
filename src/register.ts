// Auto-discovers and imports every *.element.ts file under src/components/.
// Each of those files registers exactly one custom element as a side effect
// of being imported (see Figure.element.ts for the pattern). That means:
//
//   Adding a new component NEVER requires editing this file again.
//   Create YourThing/YourThing.element.ts following the existing pattern,
//   and it is automatically picked up on the next build.
//
// { eager: true } means these imports run immediately, not lazily - correct
// for a bundle whose entire job is "register everything, then get out of
// the way."
import.meta.glob("./components/*/*.element.ts", { eager: true });
