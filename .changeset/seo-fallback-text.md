---
'met-components': patch
---

Cards, carousel slides and figures now carry their text and links in the page's own HTML: the DokuWiki plugin writes each card's heading, subtitle and link, each slide's title, caption and call-to-action link, and each figure's title and caption (linked when it has an `href`) as plain, escaped light-DOM HTML. Search engines and other crawlers that read the HTML, and readers without JavaScript, now see them. With JavaScript nothing changes on screen: the text is hidden from the first paint and the upgraded components render their own copy, so nothing is shown or announced twice. Without JavaScript it is shown in the components' own styling, and a carousel becomes a scrollable strip of every slide. If a component's code can't be loaded at all, its text and links stay available to screen readers and keyboard users. Where that text repeats a caption or title, the fallback image's alt text is left empty unless `alt` is authored.
