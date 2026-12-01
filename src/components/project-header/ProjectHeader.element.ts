import { projectHeaderContract } from "../../contracts/project-header.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";

// A brand-new component - no legacy `wiki-*` alias. No React component,
// no stylesheets, no shadow root - see ProjectHeader.tsx's own header comment.
defineMetLightElement(projectHeaderContract);
