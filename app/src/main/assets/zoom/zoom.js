// Lotus Shell page zoom (v0.5.3 CSS zoom; v0.5.6 viewport zoom;
// v0.5.7 forced keyboard/full-bleed directives, see below).
//
// Why the rewrite: CSS `zoom` on the root only scales the
// rendered box, it does not change the layout viewport. At 70%
// the page occupied 70% of the width with a void beside and
// below it; at 170% it overflowed and the fixed composer fell
// below the fold — exactly Aqil's 2026-12-17 screenshots.
// Measured in the zoom lab (Chromium mobile emulation + Firefox,
// app-shell fixture with header/rail/sidebar/composer):
//   CSS zoom only      f=0.7 fill 0.70, right gap 123.6px,
//                      composer gap 274.5px; f=1.7 fill 1.70.
//   meta viewport      fill 1.00 at 0.7/1.0/1.7, gaps <=0.5px,
//                      composer pinned, real reflow (cards per
//                      row 3 @0.7, 1 @1.7), sequential changes
//                      on one page without reload all fill 1.00.
//
// So zoom is now true viewport zoom, like a normal browser:
//   layoutW = round((desktop ? 980 : baseW) / factor)
//   scale   = baseW / layoutW
//   meta    = width=layoutW, initial-scale=scale, + the page's
//             own other directives preserved.
// baseW (the phone's CSS width) is visualViewport.width *
// visualViewport.scale, which is invariant under our own meta
// changes, so sequential +/- taps and rotation re-derive it
// safely. Desktop is the same formula with a 980 layout base:
// at 100% the page lays out at 980 (sidebar and all, Aqil's
// explicit choice), zooming in narrows the layout and the page
// reflows like a smaller window instead of overflowing.
// The app pairs this with USER_AGENT_MODE_DESKTOP but keeps
// VIEWPORT_MODE_MOBILE, because Gecko's desktop viewport mode
// ignores the meta entirely and would break this zoom.
//
// The app pushes {factor, desktop} as soon as this port
// connects and on every change; state lives in the app
// (SharedPreferences), never here.
(function () {
    if (window.__lotusZoom3) return;
    window.__lotusZoom3 = true;

    var factor = 1;
    var desktop = false;
    var applied = false;
    var lastBaseW = 0;

    function baseWidth() {
        var vv = window.visualViewport;
        if (vv && vv.width > 0 && vv.scale > 0) {
            return vv.width * vv.scale;
        }
        return window.innerWidth || 0;
    }

    function apply() {
        try {
            // Undo any legacy CSS zoom from the old extension,
            // which may still be installed after the update.
            if (document.documentElement) {
                document.documentElement.style.zoom = "";
            }
            var baseW = baseWidth();
            if (!baseW) return;
            lastBaseW = baseW;
            var layoutW = Math.max(
                200,
                Math.round((desktop ? 980 : baseW) / factor)
            );
            var scale = baseW / layoutW;
            var meta = document.querySelector('meta[name="viewport"]');
            if (!meta) {
                meta = document.createElement("meta");
                meta.setAttribute("name", "viewport");
                (document.head || document.documentElement)
                    .appendChild(meta);
            }
            var kept = [];
            var current = meta.getAttribute("content") || "";
            current.split(",").forEach(function (part) {
                var p = part.trim();
                if (!p) return;
                var key = p.split("=")[0].trim().toLowerCase();
                if (key === "width" || key === "initial-scale") return;
                // v0.5.7: shell policy is forced, not fill-the-gap.
                // A page declaring resizes-visual (or a non-cover
                // viewport-fit) brought back the keyboard pan and
                // the white top strip on Aqil's phone; drop its
                // values and write ours below, exactly like
                // viewport-cover.js does at document_start.
                if (key === "viewport-fit" ||
                    key === "interactive-widget") return;
                kept.push(p);
            });
            kept.push("viewport-fit=cover");
            kept.push("interactive-widget=resizes-content");
            meta.setAttribute(
                "content",
                "width=" + layoutW +
                    ", initial-scale=" + scale.toFixed(4) +
                    (kept.length ? ", " + kept.join(", ") : "")
            );
            applied = true;
        } catch (e) {
            // Zoom must never break the page it runs on.
        }
    }

    var port = null;
    try {
        port = browser.runtime.connectNative("lotus_zoom");
    } catch (e) {
        return;
    }

    port.onMessage.addListener(function (msg) {
        if (!msg || msg.type !== "zoom-set") return;
        var f = msg.factor;
        if (typeof f !== "number" || !(f > 0)) return;
        factor = Math.min(2, Math.max(0.5, f));
        desktop = !!msg.desktop;
        apply();
    });

    // Rotation changes the phone's CSS width; re-derive. Our
    // own meta changes keep baseW invariant, so this cannot
    // feedback-loop. Keyboard resizes change height only.
    function onResize() {
        if (!applied) return;
        var baseW = baseWidth();
        if (baseW && Math.abs(baseW - lastBaseW) > 2) apply();
    }
    window.addEventListener("resize", onResize);
    if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", onResize);
    }
})();
