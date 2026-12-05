---
"met-components": patch
---

Cards: `card-defaults` (and runtime-config / figure-defaults JSON) now accept a prop's declared enum aliases, so `{"shadow":"subtle"}` works like `shadow="subtle"` instead of being dropped as invalid. `met-card` and `met-card-section` now declare their CSS custom properties in their contracts, so editor metadata and the docs list them (card: 20 properties).
