/* Loyalty System rep app: shared behaviour.
   Icon sprite (lucide-style line icons), app bar with sync indicator,
   bottom tab bar, in-phone toast, listbox, busy buttons, vi-VN formatting. */
(function () {
  'use strict';

  var ICONS = {
    'route': '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    'shopping-bag': '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
    'refresh': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    'user': '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    'cloud-check': '<path d="m17 15-5.5 5.5L9 18"/><path d="M5 17.743A7 7 0 1 1 15.71 10h1.79a4.5 4.5 0 0 1 1.5 8.742"/>',
    'cloud-off': '<path d="m2 2 20 20"/><path d="M5.782 5.782A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.307-.193"/><path d="M21.532 16.5A4.5 4.5 0 0 0 17.5 10h-1.79A7.008 7.008 0 0 0 10 5.07"/>',
    'loader': '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
    'circle': '<circle cx="12" cy="12" r="10"/>',
    'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    'circle-x': '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
    'ban': '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    'package-check': '<path d="m16 16 2 2 4-4"/><path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14"/><path d="m7.5 4.27 9 5.15"/><path d="M3.29 7 12 12l8.71-5"/><path d="M12 22V12"/>',
    'map-pin': '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    'navigation': '<path d="M3 11 22 2l-9 19-2-8-8-2z"/>',
    'crosshair': '<circle cx="12" cy="12" r="10"/><path d="M22 12h-4"/><path d="M6 12H2"/><path d="M12 6V2"/><path d="M12 22v-4"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'check': '<path d="M20 6 9 17l-5-5"/>',
    'plus': '<path d="M5 12h14"/><path d="M12 5v14"/>',
    'minus': '<path d="M5 12h14"/>',
    'triangle-alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    'shield-alert': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    'info': '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    'camera': '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    'clock': '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    'award': '<path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526"/><circle cx="12" cy="8" r="6"/>',
    'truck': '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
    'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    'image': '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    'store': '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2 2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>',
    'phone': '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    'clipboard-check': '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    'file-plus': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 15h6"/><path d="M12 18v-6"/>',
    'search': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    'package': '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7"/><path d="m7.5 4.27 9 5.15"/>',
    'tag': '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
    'hard-drive': '<path d="M22 12H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><path d="M6 16h.01"/><path d="M10 16h.01"/>',
    'key': '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
    'plus-circle': '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="M12 8v8"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>'
  };

  var sprite = '<svg xmlns="http://www.w3.org/2000/svg" class="sprite" aria-hidden="true" focusable="false">' +
    Object.keys(ICONS).map(function (k) {
      return '<symbol id="i-' + k + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONS[k] + '</symbol>';
    }).join('') + '</svg>';
  document.body.insertAdjacentHTML('afterbegin', sprite);

  var numberFormat = new Intl.NumberFormat('vi-VN');

  function icon(name, extraClass) {
    return '<svg class="od-icon' + (extraClass ? ' ' + extraClass : '') + '" aria-hidden="true" focusable="false"><use href="#i-' + name + '"/></svg>';
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function phoneOf(node) {
    return node.closest('[data-phone-screen]');
  }

  /* ---------- Sync indicator ---------- */
  var SYNC_ICON = { online: 'cloud-check', offline: 'cloud-off', syncing: 'loader' };
  function setSync(scope, state, text) {
    var phone = phoneOf(scope) || scope;
    var el = phone.querySelector('[data-sync-indicator]');
    if (!el) return;
    el.classList.remove('is-online', 'is-offline', 'is-syncing');
    el.classList.add('is-' + state);
    el.innerHTML = icon(SYNC_ICON[state] || 'cloud-check', state === 'syncing' ? 'spin' : '') + '<span>' + escapeHtml(text) + '</span>';
  }

  function renderAppbar(header) {
    var d = header.dataset;
    var back = d.back ? '<a class="icon-btn" href="' + escapeHtml(d.back) + '" aria-label="Quay lại">' + icon('chevron-left') + '</a>' : '';
    var sub = d.subtitle ? '<p class="appbar-sub">' + escapeHtml(d.subtitle) + '</p>' : '';
    var syncTag = d.syncLink === 'false'
      ? '<p class="sync" data-sync-indicator role="status" aria-live="polite"></p>'
      : '<a class="sync" href="05-dong-bo.html" data-sync-indicator></a>';
    header.innerHTML =
      '<div class="appbar-row">' + back +
        '<div class="appbar-heading"><h1 class="appbar-title">' + escapeHtml(d.title || '') + '</h1>' + sub + '</div>' +
      '</div>' +
      '<div class="appbar-row">' + syncTag + '</div>';
    var state = d.sync || 'online';
    var text = d.syncText || (state === 'offline' ? 'Ngoại tuyến, 3 mục chờ gửi' : 'Đã đồng bộ 06:42');
    setSync(header, state, text);
  }

  /* ---------- Tab bar ---------- */
  var TABS = [
    { id: 'tuyen', label: 'Tuyến', icon: 'route', href: '01-tuyen-hom-nay.html' },
    { id: 'donhang', label: 'Đơn hàng', icon: 'shopping-bag', href: '04-tao-don.html' },
    { id: 'dongbo', label: 'Đồng bộ', icon: 'refresh', href: '05-dong-bo.html' },
    { id: 'taikhoan', label: 'Tài khoản', icon: 'user', href: null }
  ];
  function renderTabbar(nav) {
    var active = nav.dataset.active;
    nav.setAttribute('aria-label', 'Điều hướng chính');
    nav.innerHTML = TABS.map(function (t) {
      var current = t.id === active ? ' aria-current="page"' : '';
      var inner = icon(t.icon) + '<span>' + t.label + '</span>';
      if (!t.href) return '<button type="button" class="tab" data-tab-account' + current + '>' + inner + '</button>';
      return '<a class="tab" href="' + t.href + '"' + current + '>' + inner + '</a>';
    }).join('');
  }

  /* ---------- Toast ---------- */
  var toastTimers = new WeakMap();
  function toast(scope, message) {
    var phone = phoneOf(scope);
    if (!phone) return;
    var el = phone.querySelector('.toast');
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimers.get(el));
    toastTimers.set(el, setTimeout(function () { el.hidden = true; }, 3200));
  }

  /* ---------- Busy button ---------- */
  function busy(btn, label) {
    btn.dataset.idleHtml = btn.innerHTML;
    btn.setAttribute('aria-busy', 'true');
    btn.disabled = true;
    btn.innerHTML = icon('loader', 'spin') + '<span>' + escapeHtml(label) + '</span>';
  }
  function idle(btn) {
    if (btn.dataset.idleHtml) btn.innerHTML = btn.dataset.idleHtml;
    btn.removeAttribute('aria-busy');
    btn.disabled = false;
  }

  /* ---------- Listbox (WAI-ARIA select-only pattern) ---------- */
  function initListbox(field) {
    var trigger = field.querySelector('.listbox-trigger');
    var popup = field.querySelector('[role="listbox"]');
    var valueEl = field.querySelector('.listbox-value');
    if (!trigger || !popup || !valueEl) return;
    var options = Array.prototype.slice.call(popup.querySelectorAll('[role="option"]'));
    var active = -1;

    function setActive(i) {
      active = i;
      options.forEach(function (o, j) { o.classList.toggle('is-active', j === i); });
      if (i >= 0) {
        popup.setAttribute('aria-activedescendant', options[i].id);
        options[i].scrollIntoView({ block: 'nearest' });
      }
    }
    function open() {
      popup.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      var sel = options.findIndex(function (o) { return o.getAttribute('aria-selected') === 'true'; });
      setActive(sel >= 0 ? sel : 0);
      popup.focus();
    }
    function close(returnFocus) {
      popup.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (returnFocus) trigger.focus();
    }
    function choose(i) {
      options.forEach(function (o, j) { o.setAttribute('aria-selected', String(j === i)); });
      var label = options[i].querySelector('span');
      valueEl.textContent = label ? label.textContent : options[i].textContent;
      valueEl.classList.remove('is-placeholder');
      field.dataset.value = options[i].dataset.value;
      field.dispatchEvent(new CustomEvent('listbox-change', { bubbles: true, detail: { value: options[i].dataset.value } }));
      close(true);
    }

    trigger.addEventListener('click', function () { if (popup.hidden) open(); else close(true); });
    trigger.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); }
    });
    popup.addEventListener('keydown', function (e) {
      switch (e.key) {
        case 'ArrowDown': e.preventDefault(); setActive(Math.min(active + 1, options.length - 1)); break;
        case 'ArrowUp': e.preventDefault(); setActive(Math.max(active - 1, 0)); break;
        case 'Home': e.preventDefault(); setActive(0); break;
        case 'End': e.preventDefault(); setActive(options.length - 1); break;
        case 'Enter':
        case ' ': e.preventDefault(); if (active >= 0) choose(active); break;
        case 'Escape': e.preventDefault(); close(true); break;
        case 'Tab': close(false); break;
      }
    });
    popup.addEventListener('focusout', function (e) {
      if (!field.contains(e.relatedTarget)) close(false);
    });
    options.forEach(function (o, i) {
      o.addEventListener('mousedown', function (e) { e.preventDefault(); });
      o.addEventListener('click', function () { choose(i); });
      o.addEventListener('mousemove', function () { if (active !== i) setActive(i); });
    });
  }

  /* ---------- Boot ---------- */
  document.querySelectorAll('[data-phone-screen]').forEach(function (screen) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    t.setAttribute('aria-live', 'polite');
    t.hidden = true;
    screen.appendChild(t);
  });
  document.querySelectorAll('[data-appbar]').forEach(renderAppbar);
  document.querySelectorAll('[data-tabbar]').forEach(renderTabbar);
  document.querySelectorAll('[data-listbox]').forEach(initListbox);
  document.addEventListener('click', function (e) {
    var acc = e.target.closest('[data-tab-account]');
    if (acc) toast(acc, 'Màn hình Tài khoản chưa có trong bản mẫu này.');
  });

  window.App = {
    icon: icon,
    escapeHtml: escapeHtml,
    money: function (n) { return numberFormat.format(n) + ' ₫'; },
    num: function (n) { return numberFormat.format(n); },
    toast: toast,
    setSync: setSync,
    busy: busy,
    idle: idle,
    phoneOf: phoneOf
  };
})();
