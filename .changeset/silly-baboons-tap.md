---
"met-components": major
---

Establish the v1 component architecture and public Web Component API.

- Replace the previous wrapper architecture with the contract-driven native
  Custom Element bridge.
- Redesign Figure and FigureGrid around explicit component contracts, schemas,
  figure descriptors/defaults, and centralized runtime configuration.
- Rewrite the DokuWiki integration around dedicated leaf, inline, and container
  syntax handlers aligned with the new component contracts.

This is a breaking v1 compatibility boundary. Existing custom-element markup
and DokuWiki usage should be checked against the v1 documentation before
production deployment.
