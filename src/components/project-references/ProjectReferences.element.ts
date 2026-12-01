import { projectReferencesContract } from "../../contracts/project-references.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";
import { urlBreaksBehavior } from "../../shared/urlBreaks";

// A brand-new component - no legacy `wiki-*` alias. No React component,
// no stylesheets, no shadow root - see ProjectReferences.tsx's own header comment.
// Adds invisible break opportunities to long bare-URL links in the
// prose, so a URL never forces a stretched or half-empty line - see
// shared/urlBreaks.ts.
defineMetLightElement(projectReferencesContract, urlBreaksBehavior);
