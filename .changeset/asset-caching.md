---
"met-components": patch
---

Faster repeat visits and safer updates. The plugin's script and stylesheet are now versioned by a hash of their content instead of the file's modification time, which could stay the same across a rebuild or change without one. A new `.htaccess` lets browsers keep the bundle for a year (every URL in it names exactly one version), so returning readers download nothing until the next release. Pages with tabs start loading the tab component while the browser is still reading the page header. The deploy script keeps the previous release's component files for 30 days, so pages opened before an update keep working.
