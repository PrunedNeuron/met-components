import { projectReferencesContract } from "../../contracts/project-references.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";

// A brand-new component - no legacy `wiki-*` alias. No React component,
// no stylesheets, no shadow root - see ProjectReferences.tsx's own header comment.
defineMetLightElement(projectReferencesContract);
