import { textContract } from "../../contracts/text.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";
import { urlBreaksBehavior } from "../../shared/urlBreaks";

// No React component, no stylesheets, no shadow root - see Text.tsx's own
// header comment and defineMetLightElement.ts's own header comment for why.
// Adds invisible break opportunities to long bare-URL links in the
// prose, so a URL never forces a stretched or half-empty line - see
// shared/urlBreaks.ts.
defineMetLightElement(textContract, urlBreaksBehavior);
