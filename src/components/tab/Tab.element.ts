import { tabContract } from "../../contracts/tab.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";

// A brand-new component - no legacy `wiki-*` alias needed (see
// carousel.contract.ts's own header comment). No React component, no
// stylesheets, no shadow root - see Tab.tsx's own header comment and
// defineMetLightElement.ts's own header comment for why.
defineMetLightElement(tabContract);
