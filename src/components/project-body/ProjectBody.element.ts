import { projectBodyContract } from "../../contracts/project-body.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";

// A brand-new component - no legacy `wiki-*` alias. No React component,
// no stylesheets, no shadow root - see ProjectBody.tsx's own header comment.
defineMetLightElement(projectBodyContract);
