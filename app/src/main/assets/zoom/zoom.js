// Lotus Shell page zoom (v0.5.3 CSS zoom; v0.5.6 viewport zoom;
// v0.5.7 forced keyboard/full-bleed directives; v0.5.11 local-game
// fit-to-screen, see below).
//
// Why viewport zoom: CSS `zoom` on the root only scales the
// rendered box, it does not change the layout viewport. At 70%
// the page occupied 70% of the width with a void beside and
// below it; at 170% it overflowed and the fixed composer fell
// below the fold. Meta-viewport width/initial-scale gives real
// reflow and exact fill at every factor (measured in zoom-lab).
//
//   layoutW = round((desktop ? 980 : baseW) / factor)
//   scale   = baseW / layoutW
// baseW/baseH are visualViewport size * scale: the device size
// in CSS px, invariant under our own meta changes, so sequential
// +/- taps and rotation re-derive safely. Desktop keeps the
// desktop UA but VIEWPORT_MODE_MOBILE in the app, because
// Gecko's desktop viewport mode ignores the meta and would
// break this zoom.
//
// v0.5.11 FIT-TO-SCREEN for local HTML games (Aqil: landscape,
// Desktop mode, a small important part stayed hidden). Desktop
// 980 fits by WIDTH only: on a ~20:9 landscape phone the layout
// viewport is 980 x ~441, so a 16:9 game stage scaled to the
// full width is taller than the screen and its bottom is
// cropped. For local pages only (127.0.0.1/localhost — the
// LocalFileServer games; remote servers like Neconyan and
// SillyTavern never enter this path) in Desktop mode, when a
// fixed-size game stage (canvas/video/iframe/game root)
// overflows the viewport, the layout width grows until BOTH
// dimensions fit:
//   fitLayoutW = max(980, stageW, stageH * baseW / baseH)
//   layoutW    = fitLayoutW / factor   (100% = whole game)
//   scale      = baseW / layoutW
// The visible layout height is baseH * layoutW / baseW, so at
// 100% stageW <= layoutW and stageH <= visible height: uniform
// scale, no distortion, no crop, side/top-bottom bars instead.
// The stage is centred (flex on a sole-child parent, else a
// measured translate). A responsive stage that tracks the
// viewport width (width:100%, height by aspect) cannot be
// fitted by meta alone — widening the layout widens it too —
// so that shape is constrained directly to the largest
// same-aspect box inside the viewport. Scrollable pages and
// responsive app shells have no overflowing fixed stage and
// keep plain Desktop 980 exactly as before. Zoom +/- still
// magnifies/shrinks from the fit base; leaving Desktop mode or
// entering fullscreen removes every fit style.
//
// The app pushes {factor, desktop} as soon as this port
// connects and on every change; state lives in the app
// (SharedPreferences), never here.
(function () {
    if (window.__lotusZoom4) return;
    window.__lotusZoom4 = true;

    var factor = 1;
    var desktop = false;
    var applied = false;
    var lastBaseW = 0;
    var lastBaseH = 0;
    var lastLayoutW = 0;

    var isLocal = /^(127\.0\.0\.1|localhost|\[::1\])$/
        .test(window.location.hostname || "");

    // Fit state for the current stage. naturalW/H are the
    // stage's fixed CSS size; they must be remembered because
    // after fitting, the stage no longer overflows and a naive
    // re-measure would revert to 980 and crop it again.
    var fitEl = null;
    var fitNaturalW = 0;
    var fitNaturalH = 0;
    var fitStageW = 0;
    var fitStageH = 0;
    var fitResponsive = false;
    var fitOrigStyle = null;
    var fitParent = null;
    var fitParentOrigStyle = null;
    var resizeObs = null;
    var mutationObs = null;
    var checkTimer = 0;

    function baseSize() {
        var vv = window.visualViewport;
        if (vv && vv.width > 0 && vv.height > 0 && vv.scale > 0) {
            return { w: vv.width * vv.scale, h: vv.height * vv.scale };
        }
        return { w: window.innerWidth || 0, h: window.innerHeight || 0 };
    }

    function writeMeta(layoutW, baseW) {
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
        lastLayoutW = layoutW;
    }

    function clearFitStyles() {
        if (fitEl && fitOrigStyle !== null) {
            fitEl.setAttribute("style", fitOrigStyle);
            if (!fitOrigStyle) fitEl.removeAttribute("style");
        }
        if (fitParent && fitParentOrigStyle !== null) {
            fitParent.setAttribute("style", fitParentOrigStyle);
            if (!fitParentOrigStyle) fitParent.removeAttribute("style");
        }
        fitEl = null;
        fitParent = null;
        fitOrigStyle = null;
        fitParentOrigStyle = null;
        fitNaturalW = 0;
        fitNaturalH = 0;
        fitStageW = 0;
        fitStageH = 0;
        fitResponsive = false;
    }

    // The game stage: largest canvas/video/iframe/embed/object
    // or recognisable game root, lifted to a same-size ancestor
    // container when one wraps it (Unity/RPG Maker style).
    function findStage() {
        var els = document.querySelectorAll(
            "canvas, video, iframe, embed, object, " +
            "#game, #gameContainer, #game-container, " +
            "#unity-container, #canvas-container, " +
            ".game-container, .game-stage, [data-game]"
        );
        var best = null;
        var bestArea = 0;
        for (var i = 0; i < els.length; i++) {
            var r = els[i].getBoundingClientRect();
            if (r.width < 200 || r.height < 150) continue;
            var area = r.width * r.height;
            if (area > bestArea) { bestArea = area; best = els[i]; }
        }
        if (!best) return null;
        var r0 = best.getBoundingClientRect();
        var node = best.parentElement;
        for (var depth = 0; depth < 4 && node &&
             node !== document.body &&
             node !== document.documentElement; depth++) {
            var rn = node.getBoundingClientRect();
            if (Math.abs(rn.width - r0.width) <= 4 &&
                Math.abs(rn.height - r0.height) <= 4) {
                best = node;
            } else {
                break;
            }
            node = node.parentElement;
        }
        return best;
    }

    function stageOverflows(r) {
        return r.width > window.innerWidth + 2 ||
            r.height > window.innerHeight + 2 ||
            r.left < -2 || r.top < -2 ||
            r.right > window.innerWidth + 2 ||
            r.bottom > window.innerHeight + 2;
    }

    // Centre the fitted stage in the leftover bars. Sole-child
    // parents get flex centring (clean, survives resize); other
    // shapes get a measured translate, only when the stage has
    // no transform of its own to clobber.
    function centreStage(el) {
        var parent = el.parentElement;
        if (parent && parent.children.length <= 2 &&
            fitParent !== parent) {
            if (fitParent && fitParentOrigStyle !== null) {
                fitParent.setAttribute("style", fitParentOrigStyle);
                if (!fitParentOrigStyle) {
                    fitParent.removeAttribute("style");
                }
            }
            fitParent = parent;
            fitParentOrigStyle = parent.getAttribute("style") || "";
            parent.style.setProperty("display", "flex", "important");
            parent.style.setProperty("align-items", "center", "important");
            parent.style.setProperty("justify-content", "center", "important");
            parent.style.setProperty("min-height", "100vh", "important");
            parent.style.setProperty("margin", "0", "important");
            // A flex item shrinks by default: without this the
            // stage itself is squeezed to the container and the
            // natural-size re-measure then un-fits it (measured
            // in fit-test: 1280x720 collapsed back to 980).
            el.style.setProperty("flex", "0 0 auto", "important");
            return;
        }
        if (fitParent) return; // flex already centres it
        requestAnimationFrame(function () {
            try {
                if (fitEl !== el) return;
                var cs = window.getComputedStyle(el);
                if (cs.transform && cs.transform !== "none" &&
                    !el.__lotusFitTransform) return;
                var r = el.getBoundingClientRect();
                var dx = (window.innerWidth - r.width) / 2 - r.left;
                var dy = (window.innerHeight - r.height) / 2 - r.top;
                if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                    el.__lotusFitTransform = true;
                    el.style.setProperty(
                        "transform",
                        "translate(" + dx.toFixed(1) + "px," +
                            dy.toFixed(1) + "px)",
                        "important");
                }
            } catch (e) { /* centring must never break the game */ }
        });
    }

    // Returns the fit layout width at factor 1, or 0 when this
    // page needs no fit (not local, not desktop, fullscreen, or
    // no overflowing fixed stage — responsive/scrollable pages).
    function fitLayoutWidth(base) {
        if (!isLocal || !desktop || document.fullscreenElement) {
            if (fitEl) clearFitStyles();
            return 0;
        }
        var el = findStage();
        if (!el) {
            // No stage (yet): a previously fitted stage may have
            // been replaced during loading; drop stale styles.
            if (fitEl && !document.contains(fitEl)) clearFitStyles();
            return fitEl ? Math.max(980, fitNaturalW,
                fitNaturalH * base.w / base.h) : 0;
        }
        var r = el.getBoundingClientRect();

        if (el === fitEl && fitNaturalW > 0) {
            // Same stage: a size change well beyond rounding is
            // the game resizing its stage — re-derive natural.
            // (Meta changes do not alter a fixed stage's CSS px
            // rect, so this cannot feedback-loop.)
            if (!fitResponsive &&
                (Math.abs(r.width - fitStageW) > 4 ||
                 Math.abs(r.height - fitStageH) > 4)) {
                fitStageW = r.width;
                fitStageH = r.height;
                fitNaturalW = Math.max(r.width,
                    r.right + window.scrollX);
                fitNaturalH = Math.max(r.height,
                    r.bottom + window.scrollY);
            }
            if (fitResponsive) {
                return constrainResponsive(el, r, base);
            }
            centreStage(el);
            return Math.max(980, fitNaturalW,
                fitNaturalH * base.w / base.h);
        }

        // A stage can "fit" only because shrink-to-fit expanded
        // the layout viewport to its size (portrait 1280x720:
        // innerWidth 1280 under a 980 meta), or fit while stuck
        // in a corner. Both still need the fit meta + centring.
        var centredAlready =
            Math.abs(r.left - (window.innerWidth - r.right)) <= 3 &&
            Math.abs(r.top - (window.innerHeight - r.bottom)) <= 3;
        if (!stageOverflows(r) && centredAlready &&
            window.innerWidth <= 982) return 0;
        // Scope guard: the stage must dominate the viewport and
        // start inside it. A chart canvas low in a scrollable
        // local page is not a game stage and stays untouched.
        var vv = window.visualViewport;
        var viewW = vv ? vv.width : window.innerWidth;
        var viewH = vv ? vv.height : window.innerHeight;
        if (r.top >= viewH || r.left >= viewW ||
            r.width * r.height < 0.35 * viewW * viewH) {
            return 0;
        }

        // New overflowing stage. Responsive shape: it tracks
        // the viewport on one axis (width:100% / height:100vh)
        // and overflows the other by aspect. Meta widening
        // would widen it too, so constrain the box directly.
        // Tracking means the CSS size itself is relative
        // (width:100%/100vw, max-width:100%, height:100vh...).
        // A fixed 1280px stage under shrink-to-fit also has
        // rect.width == innerWidth, but it is NOT responsive:
        // widening the layout does not widen it.
        var cs = window.getComputedStyle(el);
        var rel = /%|vw|vh/.test(
            (el.style.width || "") + (el.style.height || "") +
            (cs.maxWidth || "") + (cs.maxHeight || "")) ||
            !/px/.test(el.style.width || "");
        var tracksWidth = rel &&
            r.width >= window.innerWidth - 2 &&
            r.width <= window.innerWidth + 2;
        var tracksHeight = rel &&
            r.height >= window.innerHeight - 2 &&
            r.height <= window.innerHeight + 2;
        if (fitEl && fitEl !== el) clearFitStyles();
        fitEl = el;
        fitOrigStyle = el.getAttribute("style") || "";
        fitStageW = r.width;
        fitStageH = r.height;
        // Content size includes any header/offset above or left
        // of the stage: fitting the stage alone would still
        // crop its bottom when it does not start at 0,0.
        fitNaturalW = Math.max(r.width, r.right + window.scrollX);
        fitNaturalH = Math.max(r.height, r.bottom + window.scrollY);
        fitResponsive = tracksWidth || tracksHeight;
        observeStage(el);
        if (fitResponsive) {
            return constrainResponsive(el, r, base);
        }
        centreStage(el);
        return Math.max(980, fitNaturalW,
            fitNaturalH * base.w / base.h);
    }

    // Largest same-aspect box inside the current layout
    // viewport, applied to a responsive stage.
    function constrainResponsive(el, r, base) {
        var ratio = (fitNaturalW || r.width) /
            (fitNaturalH || r.height);
        var availW = window.innerWidth;
        var availH = window.innerHeight;
        var w = Math.min(availW, availH * ratio);
        var h = w / ratio;
        el.style.setProperty("width", w.toFixed(1) + "px", "important");
        el.style.setProperty("height", h.toFixed(1) + "px", "important");
        el.style.setProperty("max-width", "100vw", "important");
        el.style.setProperty("max-height", "100vh", "important");
        centreStage(el);
        // If shrink-to-fit had expanded the layout beyond 980
        // (portrait fixed stage in a stylesheet), the meta must
        // still scale the constrained box to the device.
        return Math.max(980, w, h * base.w / base.h);
    }

    function observeStage(el) {
        try {
            if (resizeObs) resizeObs.disconnect();
            if (window.ResizeObserver) {
                resizeObs = new ResizeObserver(function () {
                    scheduleCheck();
                });
                resizeObs.observe(el);
            }
        } catch (e) { /* observers are best-effort */ }
    }

    function apply() {
        try {
            if (document.documentElement) {
                document.documentElement.style.zoom = "";
            }
            var base = baseSize();
            if (!base.w || !base.h) return;
            lastBaseW = base.w;
            lastBaseH = base.h;
            var fitW = fitLayoutWidth(base);
            var layoutW = Math.max(200, Math.round(
                (fitW > 0 ? fitW : (desktop ? 980 : base.w)) / factor));
            writeMeta(layoutW, base.w);
            applied = true;
            // The meta change itself can reveal the true stage
            // size (or a stage that only appears after layout);
            // re-check once settled, without looping: scheduleCheck
            // is debounced and apply() is idempotent at same size.
            if (isLocal && desktop) scheduleCheck(350);
        } catch (e) {
            // Zoom must never break the page it runs on.
        }
    }

    function scheduleCheck(delay) {
        if (!isLocal) return;
        window.clearTimeout(checkTimer);
        checkTimer = window.setTimeout(function () {
            if (!applied || !desktop) return;
            var before = lastLayoutW;
            var base = baseSize();
            var fitW = fitLayoutWidth(base);
            var layoutW = Math.max(200, Math.round(
                (fitW > 0 ? fitW : 980) / factor));
            if (layoutW !== before) {
                writeMeta(layoutW, base.w);
                scheduleCheck(350);
            }
        }, delay || 250);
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
        if (!desktop && fitEl) clearFitStyles();
        apply();
        startWatching();
    });

    // Games load their stage late and resize it between scenes:
    // watch DOM additions (local pages only, debounced) and
    // re-check a few times after load.
    var watching = false;
    function startWatching() {
        if (watching || !isLocal) return;
        watching = true;
        try {
            if (window.MutationObserver && document.documentElement) {
                mutationObs = new MutationObserver(function () {
                    scheduleCheck(400);
                });
                mutationObs.observe(document.documentElement, {
                    childList: true, subtree: true
                });
            }
        } catch (e) { /* best-effort */ }
        [600, 1500, 4000].forEach(function (d) {
            window.setTimeout(function () { scheduleCheck(0); }, d);
        });
    }

    document.addEventListener("fullscreenchange", function () {
        if (document.fullscreenElement && fitEl) clearFitStyles();
        if (applied) apply();
    });

    // Rotation changes the device CSS size; re-derive. Our own
    // meta changes keep baseW/baseH invariant, so this cannot
    // feedback-loop. Keyboard resizes change height only and
    // local games rarely open it; a fit re-derive is harmless.
    function onResize() {
        if (!applied) return;
        var base = baseSize();
        if (base.w && (Math.abs(base.w - lastBaseW) > 2 ||
                       Math.abs(base.h - lastBaseH) > 2)) {
            apply();
        } else if (isLocal && desktop) {
            scheduleCheck(250);
        }
    }
    window.addEventListener("resize", onResize);
    if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", onResize);
    }
})();
