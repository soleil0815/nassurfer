// SPDX-License-Identifier: AGPL-3.0-only
/* NASsurfer: Auswahllisten (<select>) in der Seite aufklappen.
 *
 * Chromium läuft auf der NAS ohne Bildschirm. Die aufklappende Liste eines
 * <select> ist dort ein eigenes Fenster, das im übertragenen Bild fehlt – die
 * Liste "öffnet sich nicht". Dieses Skript läuft in einer eigenen, von der
 * Seite abgeschotteten Welt, verhindert das unsichtbare Fenster und zeigt die
 * Einträge stattdessen direkt in der Seite an. Gewählt wird wie gewohnt; die
 * Seite bekommt die üblichen input- und change-Ereignisse.
 */
(function () {
    "use strict";
    if (window.__nassurferSelect) { return; }
    window.__nassurferSelect = true;

    var host = null, root = null, list = null, sel = null, items = [], active = -1;

    function popupSelect(el) {
        // Nur aufklappende Listen; mehrzeilige (size > 1, multiple) sind schon sichtbar
        return el && el.tagName === "SELECT" && !el.multiple && !(el.size > 1) && !el.disabled;
    }

    function selectFrom(target) {
        var el = target;
        while (el && el.nodeType === 1) {
            if (el.tagName === "SELECT") { return el; }
            el = el.parentNode;
        }
        return null;
    }

    function close() {
        if (host && host.parentNode) { host.parentNode.removeChild(host); }
        host = root = list = null;
        items = [];
        active = -1;
        if (sel) { try { sel.focus({ preventScroll: true }); } catch (e) {} }
        sel = null;
    }

    function choose(i) {
        var it = items[i], s = sel;
        if (!it || it.opt.disabled) { return; }
        close();
        if (s.selectedIndex !== it.index) {
            s.selectedIndex = it.index;
            s.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
            s.dispatchEvent(new Event("change", { bubbles: true }));
        }
    }

    function mark(i, scroll) {
        if (active >= 0 && items[active]) { items[active].row.classList.remove("a"); }
        active = i;
        if (i >= 0 && items[i]) {
            items[i].row.classList.add("a");
            if (scroll) { items[i].row.scrollIntoView({ block: "nearest" }); }
        }
    }

    function step(dir) {
        var i = active;
        for (var n = 0; n < items.length; n++) {
            i += dir;
            if (i < 0 || i >= items.length) { return; }
            if (!items[i].opt.disabled) { mark(i, true); return; }
        }
    }

    var typed = "", typedAt = 0;
    function typeAhead(ch) {
        var now = Date.now();
        typed = (now - typedAt > 800 ? "" : typed) + ch.toLowerCase();
        typedAt = now;
        for (var i = 0; i < items.length; i++) {
            if (!items[i].opt.disabled && items[i].label.toLowerCase().indexOf(typed) === 0) { mark(i, true); return; }
        }
    }

    function open(s) {
        close();
        sel = s;
        var doc = s.ownerDocument;
        host = doc.createElement("nassurfer-select");
        host.style.cssText = "all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647";
        root = host.attachShadow({ mode: "closed" });
        var cs = getComputedStyle(s);
        var css = doc.createElement("style");
        css.textContent =
            ".l{position:fixed;box-sizing:border-box;overflow-y:auto;background:#fff;color:#1f2a37;" +
            "border:1px solid #9aa6b4;border-radius:4px;box-shadow:0 6px 18px rgba(0,0,0,.25);padding:3px 0;" +
            "font-family:" + cs.fontFamily + ";font-size:" + cs.fontSize + ";line-height:1.3}" +
            ".o{padding:5px 10px;white-space:pre;cursor:default;min-height:1.3em}" +
            ".o.s{font-weight:600}.o.a{background:#1f6fd1;color:#fff}.o.d{color:#9aa4b0}" +
            ".g{padding:5px 8px 2px;font-weight:700;color:#4a5665}.g~.o.i{padding-left:20px}";
        root.appendChild(css);
        list = doc.createElement("div");
        list.className = "l";
        list.setAttribute("role", "listbox");
        root.appendChild(list);

        var opts = s.options;
        var lastGroup = null;
        for (var i = 0; i < opts.length; i++) {
            var o = opts[i];
            if (o.hidden) { continue; }
            var grp = o.parentNode && o.parentNode.tagName === "OPTGROUP" ? o.parentNode : null;
            if (grp && grp !== lastGroup) {
                var g = doc.createElement("div");
                g.className = "g";
                g.textContent = grp.label;
                list.appendChild(g);
            }
            lastGroup = grp;
            var row = doc.createElement("div");
            var off = o.disabled || (grp && grp.disabled);
            row.className = "o" + (grp ? " i" : "") + (off ? " d" : "") + (i === s.selectedIndex ? " s" : "");
            var label = o.label || o.text;
            row.textContent = label || "\u00a0";
            row.setAttribute("role", "option");
            var n = items.length;
            items.push({ row: row, opt: { disabled: !!off }, index: i, label: label });
            (function (n) {
                row.addEventListener("mousemove", function () { if (!items[n].opt.disabled) { mark(n, false); } });
                row.addEventListener("mouseup", function (e) { e.preventDefault(); choose(n); });
            })(n);
            list.appendChild(row);
            if (i === s.selectedIndex) { active = n; }
        }
        if (!items.length) { close(); return; }

        // unter der Liste, wenn Platz ist, sonst darüber
        var r = s.getBoundingClientRect();
        var vh = doc.documentElement.clientHeight || window.innerHeight;
        var vw = doc.documentElement.clientWidth || window.innerWidth;
        list.style.minWidth = Math.max(r.width, 60) + "px";
        list.style.maxWidth = Math.max(vw - 8, 60) + "px";
        list.style.left = Math.max(4, Math.min(r.left, vw - Math.max(r.width, 60) - 4)) + "px";
        (doc.body || doc.documentElement).appendChild(host);
        var below = vh - r.bottom - 6, above = r.top - 6;
        var h = Math.min(list.scrollHeight, 320);
        if (h <= below || below >= above) {
            list.style.top = (r.bottom + 2) + "px";
            list.style.maxHeight = Math.max(below, 60) + "px";
        } else {
            list.style.maxHeight = Math.max(above, 60) + "px";
            list.style.top = Math.max(4, r.top - 2 - Math.min(h, above)) + "px";
        }
        mark(active, true);
    }

    // Klick auf eine Auswahlliste: unsichtbares Fenster verhindern, eigene Liste zeigen
    window.addEventListener("mousedown", function (e) {
        if (host && e.composedPath().indexOf(host) >= 0) { e.preventDefault(); return; }
        var s = selectFrom(e.target);
        if (e.button !== 0 || !popupSelect(s)) { if (host) { close(); } return; }
        e.preventDefault();
        if (host && sel === s) { close(); return; }
        try { s.focus({ preventScroll: true }); } catch (x) {}
        open(s);
    }, true);

    window.addEventListener("keydown", function (e) {
        var s = document.activeElement;
        if (host) {
            var k = e.key;
            if (k === "ArrowDown") { step(1); }
            else if (k === "ArrowUp") { step(-1); }
            else if (k === "Home") { mark(-1); step(1); }
            else if (k === "End") { mark(items.length); step(-1); }
            else if (k === "Enter" || k === " ") { choose(active); }
            else if (k === "Escape" || k === "Tab") { close(); if (k === "Tab") { return; } }
            else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { typeAhead(k); }
            else { return; }
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
        }
        // Tastatur öffnet die Liste wie gewohnt (Alt+↓, F4, Leertaste)
        if (popupSelect(s) && (e.key === "F4" || (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) || e.key === " ")) {
            e.preventDefault();
            e.stopImmediatePropagation();
            open(s);
        }
    }, true);

    function closeOnMove(e) {
        if (host && !(e && e.composedPath && e.composedPath().indexOf(host) >= 0)) { close(); }
    }
    window.addEventListener("scroll", closeOnMove, true);
    window.addEventListener("resize", closeOnMove);
    window.addEventListener("blur", closeOnMove);
})();
