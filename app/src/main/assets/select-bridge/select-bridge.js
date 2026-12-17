// Lotus Shell select bridge (v0.4.4).
//
// Why this exists: GeckoView hands the app a Choice snapshot for a
// tapped <select>, and for some SillyTavern/Neconyan selects that
// snapshot arrives with blank labels and no selection, while the page
// itself displays the right values. The system WebView draws select
// popups from the live DOM, so it never hits this; GeckoView needs the
// app to draw the popup, so the app must read the live DOM itself.
// This content script does exactly that: on a select tap it reads the
// select's real options (text, value, selected, disabled, optgroup)
// from the DOM and sends them to the app, which shows the dialog.
// On choice, the app sends the index back and the script applies it
// exactly as a native selection would: selectedIndex + input/change
// events, so the page's own handlers run unchanged.
//
// Single and multiple enabled selects are intercepted; disabled
// selects are left alone.
//
// v0.5.7 (Aqil: provider select shows no options): older bundled
// copies of this script (previous extension ids) stay installed
// across updates and race this one. They set the SAME dataset
// attach flag, so whichever attached first won — and a stale copy
// posts the tap to its own dead extension port after
// preventDefault, so no dialog and no native prompt: the select
// looks dead. The flag is versioned now (lotusSelectAttachedV3),
// so this copy always attaches its own live listener; the app
// also uninstalls the stale extension ids on startup.
(function () {
    if (window.__lotusSelectBridgeV3) return;
    window.__lotusSelectBridgeV3 = true;

    var port = null;
    try {
        port = browser.runtime.connectNative("lotus_shell");
    } catch (e) {
        return;
    }

    var counter = 0;
    var selects = new Map();

    function labelFor(select) {
        var aria = select.getAttribute("aria-label");
        if (aria && aria.trim()) return aria.trim();
        if (select.id) {
            var lab = document.querySelector('label[for="' + select.id + '"]');
            if (lab && lab.textContent.trim()) return lab.textContent.trim();
        }
        return select.id || "اختر من القائمة";
    }

    function readOptions(select) {
        var out = [];
        for (var i = 0; i < select.options.length; i++) {
            var o = select.options[i];
            var group = null;
            if (o.parentElement && o.parentElement.tagName === "OPTGROUP") {
                group = o.parentElement.getAttribute("label") || null;
            }
            out.push({
                text: o.text || "",
                value: o.value || "",
                selected: !!o.selected,
                disabled: !!o.disabled,
                group: group
            });
        }
        return out;
    }

    function attach(select) {
        if (!select || select.tagName !== "SELECT") return;
        if (select.disabled) return;
        if (select.dataset.lotusSelectAttachedV3) return;
        select.dataset.lotusSelectAttachedV3 = "1";
        var id = ++counter;
        select.dataset.lotusSelectId = String(id);
        selects.set(id, select);
        select.addEventListener("mousedown", function (ev) {
            if (ev.button !== 0) return;
            ev.preventDefault();
            ev.stopPropagation();
            port.postMessage({
                type: "select-open",
                id: id,
                label: labelFor(select),
                options: readOptions(select),
                multiple: !!select.multiple,
                selectedIndex: select.selectedIndex
            });
        }, true);
    }

    port.onMessage.addListener(function (msg) {
        if (!msg || msg.type !== "select-choice") return;
        var select = selects.get(msg.id);
        if (!select) return;
        if (Array.isArray(msg.indices)) {
            var wanted = {};
            msg.indices.forEach(function (i) { wanted[i] = true; });
            for (var j = 0; j < select.options.length; j++) {
                select.options[j].selected = !!wanted[j];
            }
        } else {
            var idx = msg.index;
            if (typeof idx !== "number" || idx < 0 || idx >= select.options.length) return;
            select.selectedIndex = idx;
        }
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
    });

    document.querySelectorAll("select").forEach(attach);

    var obs = new MutationObserver(function (mutations) {
        mutations.forEach(function (m) {
            m.addedNodes.forEach(function (node) {
                if (node.nodeType !== 1) return;
                if (node.tagName === "SELECT") attach(node);
                if (node.querySelectorAll) {
                    node.querySelectorAll("select").forEach(attach);
                }
            });
        });
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
})();
