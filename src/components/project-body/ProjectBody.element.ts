import { projectBodyContract } from "../../contracts/project-body.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";
import { urlBreaksBehavior } from "../../shared/urlBreaks";

// A brand-new component - no legacy `wiki-*` alias. No React component,
// no stylesheets, no shadow root - see ProjectBody.tsx's own header comment.
// Adds invisible break opportunities to long bare-URL links in the
// prose, so a URL never forces a stretched or half-empty line - see
// shared/urlBreaks.ts.
defineMetLightElement(projectBodyContract, urlBreaksBehavior);
