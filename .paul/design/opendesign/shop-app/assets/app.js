/* Shared behaviour for every Loyalty System screen.
   Loaded in <head> (not deferred) so the tenant accent is applied before paint. */
(function () {
  "use strict";

  var memory = {};
  var store = {
    get: function (k) {
      try { var v = window.localStorage.getItem(k); return v === null ? memory[k] || null : v; }
      catch (e) { return memory[k] || null; }
    },
    set: function (k, v) {
      memory[k] = v;
      try { window.localStorage.setItem(k, v); } catch (e) { /* preview may block storage */ }
    }
  };

  var BRANDS = {
    a: { id: "a", name: "Nhãn hàng A", balance: 5240, updated: "06:00, 14/11" },
    b: { id: "b", name: "Nhãn hàng B", balance: 1860, updated: "06:00, 14/11" },
    c: { id: "c", name: "Nhãn hàng C", balance: 12450, updated: "05:42, 14/11" }
  };

  function formatNumber(n) {
    var sign = n < 0 ? "-" : "";
    var s = String(Math.abs(Math.round(n)));
    return sign + s.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }
  function formatSigned(n) { return (n > 0 ? "+" : "") + formatNumber(n); }

  function currentBrand() {
    var id = store.get("loyalty.brand");
    return BRANDS[id] ? BRANDS[id] : BRANDS.a;
  }
  function applyBrand(id) {
    var b = BRANDS[id] ? id : "a";
    if (b === "a") document.documentElement.removeAttribute("data-brand");
    else document.documentElement.setAttribute("data-brand", b);
  }
  function setBrand(id) { store.set("loyalty.brand", id); applyBrand(id); }
  applyBrand(currentBrand().id);

  /* ---------- Icon sprite (lucide line icons, currentColor) ---------- */
  var ICONS = {
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    "chevron-left": '<path d="m15 18-6-6 6-6"/>',
    "chevron-right": '<path d="m9 18 6-6-6-6"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    "check-circle": '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    "delete": '<path d="M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z"/><path d="m12 9 6 6"/><path d="m18 9-6 6"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    package: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7"/>',
    hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    swap: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
    sunrise: '<path d="M12 2v8"/><path d="m4.93 10.93 1.41 1.41"/><path d="M2 18h2"/><path d="M20 18h2"/><path d="m19.07 10.93-1.41 1.41"/><path d="M22 22H2"/><path d="m8 6 4-4 4 4"/><path d="M16 18a4 4 0 0 0-8 0"/>',
    phone: '<path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/>',
    bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>'
  };
  function injectSprite() {
    if (document.getElementById("od-icon-sprite")) return;
    var syms = Object.keys(ICONS).map(function (k) {
      return '<symbol id="i-' + k + '" viewBox="0 0 24 24">' + ICONS[k] + "</symbol>";
    }).join("");
    var holder = document.createElement("div");
    holder.innerHTML = '<svg id="od-icon-sprite" xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false">' + syms + "</svg>";
    document.body.insertBefore(holder.firstChild, document.body.firstChild);
  }
  function icon(name, extraClass) {
    return '<svg class="od-icon' + (extraClass ? " " + extraClass : "") + '" aria-hidden="true" focusable="false"><use href="#i-' + name + '"/></svg>';
  }

  /* ---------- Bottom sheet: focus trap, Escape, scrim, focus return ---------- */
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
  function openSheet(layer, trigger, opts) {
    opts = opts || {};
    layer._trigger = trigger || null;
    layer._fallback = opts.fallback || null;
    layer.hidden = false;
    var sheet = layer.querySelector(".sheet");
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        layer.classList.add("is-open");
        if (opts.focus !== false) {
          var first = opts.initialFocus || sheet;
          first.focus({ preventScroll: true });
        }
      });
    });
    if (!layer._bound) {
      layer._bound = true;
      layer.addEventListener("click", function (e) {
        if (e.target.closest("[data-sheet-close]")) closeSheet(layer);
      });
      layer.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); closeSheet(layer); return; }
        if (e.key !== "Tab") return;
        var items = Array.prototype.filter.call(sheet.querySelectorAll(FOCUSABLE), function (el) {
          return el.offsetParent !== null;
        });
        if (!items.length) { e.preventDefault(); return; }
        var first = items[0], last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      });
    }
  }
  function closeSheet(layer) {
    layer.classList.remove("is-open");
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(function () {
      layer.hidden = true;
      var t = layer._trigger;
      if (t && t.isConnected) t.focus({ preventScroll: true });
      else if (layer._fallback && layer._fallback.isConnected) layer._fallback.focus({ preventScroll: true });
      if (typeof layer._onClose === "function") layer._onClose();
    }, reduce ? 0 : 170);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  window.OD = {
    store: store,
    BRANDS: BRANDS,
    currentBrand: currentBrand,
    setBrand: setBrand,
    formatNumber: formatNumber,
    formatSigned: formatSigned,
    icon: icon,
    openSheet: openSheet,
    closeSheet: closeSheet,
    escapeHtml: escapeHtml,
    injectSprite: injectSprite
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", injectSprite);
  else injectSprite();
})();
