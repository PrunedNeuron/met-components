---
"met-components": patch
---

Faster, steadier card upgrades: a page upgrading more than 24 cards at once renders the ones near the viewport first and the rest in small chunks (instead of one long blocking commit), and the pre-upgrade card holds the space of its hidden header so content below it no longer jumps when the card renders. Chunks yield with `scheduler.yield()` (or a message-channel turn), so a page opened in a background tab is not slowed to one chunk per second, and elements inside a hidden tab panel wait with the off-screen ones. Pages with 24 or fewer cards render exactly as before.
