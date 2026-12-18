// Lotus Hub v0.5.8: Font Awesome compatibility for
// SillyTavern-family servers that replaced the icon font.
//
// Character Library (and other standalone extension pages)
// load /css/fontawesome.min.css from the server root, as in
// stock SillyTavern. Neconyan removed Font Awesome and draws
// the same fa-* classes as CSS masks from
// /css/neconyan-icons-map.css + /css/neconyan-icons.css, but
// only its main page loads those sheets — so the library
// page's check/download/back icons 404'd into empty squares
// (Aqil's 2026-12-18 screenshots). This script detects fa-*
// icons with no Font Awesome behind them on an ST-family
// page and loads the server's own same-origin icon sheets.
// On a server that really serves Font Awesome, or already
// loads the mask sheets, it does nothing.
(function () {
    if (window.__lotusFaIcons) return;
    window.__lotusFaIcons = true;

    function stFamilyPage() {
        if (document.querySelector(
            'link[href*="fontawesome"]')) return true;
        return location.pathname.indexOf(
            "/scripts/extensions/") !== -1;
    }

    function fontAwesomePresent() {
        var els = document.querySelectorAll(
            ".fa-solid, .fa-regular, .fa-brands, .fas, .far, .fab");
        for (var i = 0; i < els.length && i < 20; i++) {
            var cs = getComputedStyle(els[i], "::before");
            if (/Font Awesome/i.test(cs.fontFamily || "")) {
                return true;
            }
            var content = cs.content || "";
            // A real icon font puts a quoted glyph here; the
            // mask system uses an empty string, and a missing
            // font leaves "none"/"normal".
            if (content.length > 2 &&
                content !== "none" && content !== "normal") {
                return true;
            }
        }
        return false;
    }

    function fix() {
        try {
            if (!stFamilyPage()) return;
            if (document.querySelector(
                'link[href*="neconyan-icons"]')) return;
            if (!document.querySelector(
                ".fa-solid, .fa-regular, .fa-brands")) return;
            if (fontAwesomePresent()) return;
            ["neconyan-icons-map.css", "neconyan-icons.css"]
                .forEach(function (name) {
                    var link = document.createElement("link");
                    link.rel = "stylesheet";
                    link.href = "/css/" + name;
                    (document.head || document.documentElement)
                        .appendChild(link);
                });
        } catch (e) {
            // Icons must never break the page they run on.
        }
    }

    fix();
    // Extension pages often render their icons after idle.
    setTimeout(fix, 1500);
    setTimeout(fix, 4000);
})();
