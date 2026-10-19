---
"met-components": patch
---

Faster repeat visits and safer updates. The plugin's script and stylesheet are now versioned by a hash of their content instead of the file's modification time, which could stay the same across a rebuild or change without one. A new `.htaccess` lets browsers keep the component files, whose names carry a hash of their content, for a year without asking again, and has them check the loader and stylesheet with a quick revalidation on each visit, so returning readers re-download only what a release changed. Pages with tabs start loading the tab component while the browser is still reading the page header. The deploy script keeps the previous release's component files for 30 days, so pages opened before an update keep working.
