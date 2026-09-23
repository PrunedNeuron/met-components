import { textContract } from "../../contracts/text.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";

// No React component, no stylesheets, no shadow root - see Text.tsx's own
// header comment and defineMetLightElement.ts's own header comment for why.
defineMetLightElement(textContract);
