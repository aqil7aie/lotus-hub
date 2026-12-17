// Lotus Shell viewport cover (v0.4.8, keyboard half v0.5.6,
// forced policy v0.5.7). Runs at document_start, before the
// page's first layout.
//
// Why: the window may reach the camera cutout (SHORT_EDGES), but ST's
// viewport meta declares no viewport-fit, so Gecko keeps the page
// below the cutout and the strip shows the view background — black in
// v0.4.5, white in v0.4.7. Adding viewport-fit=cover makes the page
// itself use the full window, so its top bar sits at the very top
// edge and the strip disappears instead of changing color.
//
// Keyboard: interactive-widget=resizes-content makes the LAYOUT
// viewport shrink when the keyboard opens, so a fixed bottom
// composer sits on the keyboard and the page top stays put —
// normal-browser behaviour. Without it Gecko defaults to
// resizes-visual: layout keeps full height, the visual viewport
// pans up, and the whole page jumps with a strip over it (Aqil's
// 2026-12-17/18 screenshots). Gecko can only do this when the IME
// insets actually reach it; the app now forwards them unconsumed
// (v0.5.7) and keeps adjustResize, which Mozilla requires for
// interactive-widget to work at all.
//
// v0.5.7: both directives are FORCED, not fill-the-gap. A page
// declaring interactive-widget=resizes-visual (or viewport-fit
// other than cover) re-created the pan + top strip on Aqil's
// phone, and this shell is a fullscreen browser for his own
// servers — full-bleed + resizes-content is its fixed policy,
// like the forced dark window. Other directives are preserved.
//
// This script is deliberately separate from the select bridge: it
// touches no port, no selects, and cannot break them. It patches the
// page's own viewport meta the moment it lands in the DOM (a
// MutationObserver microtask runs before the first rendering step),
// and re-applies at DOMContentLoaded as a safety net in case it was
// delivered late.
(function () {
    function apply() {
        try {
            var meta = document.querySelector('meta[name="viewport"]');
            if (!meta) return false;
            var c = meta.getAttribute("content") || "";
            var kept = [];
            c.split(",").forEach(function (part) {
                var p = part.trim();
                if (!p) return;
                var key = p.split("=")[0].trim().toLowerCase();
                if (key === "viewport-fit" || key === "interactive-widget") {
                    return;
                }
                kept.push(p);
            });
            kept.push("viewport-fit=cover");
            kept.push("interactive-widget=resizes-content");
            var next = kept.join(", ");
            if (next !== c) meta.setAttribute("content", next);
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
