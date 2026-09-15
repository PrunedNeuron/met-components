# met-components

## 1.0.0

### Major Changes

- 5cdf533: Establish the v1 component architecture and public Web Component API.

  - Replace the previous wrapper architecture with the contract-driven native
    Custom Element bridge.
  - Redesign Figure and FigureGrid around explicit component contracts, schemas,
    figure descriptors/defaults, and centralized runtime configuration.
  - Rewrite the DokuWiki integration around dedicated leaf, inline, and container
    syntax handlers aligned with the new component contracts.

  This is a breaking v1 compatibility boundary. Existing custom-element markup
  and DokuWiki usage should be checked against the v1 documentation before
  production deployment.

## 0.2.0

### Minor Changes

- 709ebbd: Add custom element events and typings, touch pinch-to-zoom, and responsive image support.

### Patch Changes

- b540f65: Automate and validate DokuWiki plugin release metadata.

## 0.1.2

### Patch Changes

- f72b05d: Move met-components to a standalone repository.

## 0.1.1

### Patch Changes

- 1319977: Establish the release and CI workflow.
