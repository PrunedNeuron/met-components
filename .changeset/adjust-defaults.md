---
"met-components": minor
---

New defaults. `<met bibliography>` uses `density="comfortable"` for `variant="legacy"` (other variants stay `compact`), and `extract="auto"` (standalone references too), so entries written as text are read into fields and shown formatted where they can be rebuilt without loss; set `extract="off"` for the old behaviour. With `heading-level` set and no `label`, the visible heading reads "References". `<met tabs>` uses `sticky="always"`: the docked bar is offered at every viewport size; `sticky="auto"` restores the old behaviour.
