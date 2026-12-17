// Lotus Shell viewport cover (v0.4.8, keyboard half v0.5.6).
// Runs at document_start, before the page's first layout.
//
// Why: the window may reach the camera cutout (SHORT_EDGES), but ST's
// viewport meta declares no viewport-fit, so Gecko keeps the page
// below the cutout and the strip shows the view background — black in
// v0.4.5, white in v0.4.7. Adding viewport-fit=cover makes the page
// itself use the full window, so its top bar sits at the very top
// edge and the strip disappears instead of changing color.
//
// v0.5.6 keyboard: interactive-widget=resizes-content makes the
// LAYOUT viewport follow the shrunken GeckoView when the keyboard
// opens, so a fixed bottom composer sits on the keyboard and the
// page top stays put — normal-browser behaviour. Without it Gecko
// defaults to resizes-visual: layout keeps full height, the visual
// viewport pans up, and the whole page jumps with a strip over it
// (Aqil's 2026-12-17 screenshot). The app shrinks the view by the
// IME height and consumes the inset; this meta is the page half.
//
// This script is deliberately separate from the select bridge: it
// touches no port, no selects, and cannot break them. It patches the
// page's own viewport meta the moment it lands in the DOM (a
// MutationObserver microtask runs before the first rendering step),
// and re-applies at DOMContentLoaded as a safety net in case it was
// delivered late. A page that declares its own interactive-widget
// keeps it — the shell only fills the gap.
(function () {
    function apply() {
        try {
            var meta = document.querySelector('meta[name="viewport"]');
            if (!meta) return false;
            var c = meta.getAttribute("content") || "";
            var additions = [];
            if (!/viewport-fit\s*=/.test(c)) {
                additions.push("viewport-fit=cover");
            }
            if (!/interactive-widget\s*=/.test(c)) {
                additions.push("interactive-widget=resizes-content");
            }
            if (additions.length) {
                meta.setAttribute(
                    "content",
                    (c ? c.replace(/,\s*$/, "") + ", " : "") +
                        additions.join(", ")
                );
            }
            return true;
        } catch (e) {
            return false;
        }
    }

    if (apply()) return;

    var done = false;
    function once() {
        if (!done && apply()) done = true;
    }

    try {
        if (document.documentElement) {
            var obs = new MutationObserver(function () {
                once();
                if (done) obs.disconnect();
            });
            obs.observe(document.documentElement, { childList: true, subtree: true });
        }
    } catch (e) {
        // Fall through to the DOMContentLoaded safety net below.
    }
    document.addEventListener("DOMContentLoaded", once, { once: true });
})();
