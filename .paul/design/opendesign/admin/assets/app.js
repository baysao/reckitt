/* Loyalty System admin: shared shell, icons and interaction patterns.
   Pages set <body data-page data-user data-role> and call App.* from their own script. */
(function () {
  'use strict';

  /* ---------- Icons (lucide-style line glyphs, currentColor) ---------- */
  var ICONS = {
    'layout-dashboard': '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    'megaphone': '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    'badge-check': '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/>',
    'file-text': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    'store': '<path d="M3 9 4.5 4h15L21 9"/><path d="M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0Z"/><path d="M5 13v8h14v-8"/><path d="M10 21v-5h4v5"/>',
    'book-open': '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
    'gift': '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
    'life-buoy': '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="m4.93 4.93 4.24 4.24"/><path d="m14.83 9.17 4.24-4.24"/><path d="m14.83 14.83 4.24 4.24"/><path d="m9.17 14.83-4.24 4.24"/>',
    'scale': '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
    'settings': '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'check': '<path d="M20 6 9 17l-5-5"/>',
    'x': '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    'circle-x': '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
    'circle-alert': '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    'triangle-alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    'circle': '<circle cx="12" cy="12" r="9"/>',
    'circle-dashed': '<circle cx="12" cy="12" r="9" stroke-dasharray="3.5 3.5"/>',
    'circle-pause': '<circle cx="12" cy="12" r="10"/><path d="M10 15V9"/><path d="M14 15V9"/>',
    'circle-stop': '<circle cx="12" cy="12" r="10"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
    'circle-play': '<circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4Z"/>',
    'pencil-line': '<path d="M12 20h9"/><path d="M16.38 3.62a1 1 0 0 1 3 3L7.37 18.64a2 2 0 0 1-.86.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.86z"/>',
    'hourglass': '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22"/><path d="M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/>',
    'wallet': '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    'clock': '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    'loader': '<path d="M21 12a9 9 0 1 1-6.22-8.56"/>',
    'plus': '<path d="M5 12h14"/><path d="M12 5v14"/>',
    'minus': '<path d="M5 12h14"/>',
    'trash': '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    'search': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    'calendar': '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    'building': '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
    'info': '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    'refresh': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    'lock': '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    'flag': '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
    'flask': '<path d="M10 2v7.53a2 2 0 0 1-.21.9L4.72 20.55A1 1 0 0 0 5.61 22h12.78a1 1 0 0 0 .9-1.45l-5.08-10.12a2 2 0 0 1-.21-.9V2"/><path d="M8.5 2h7"/><path d="M7 16h10"/>',
    'layers': '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 12-9.17 4.18a2 2 0 0 1-1.66 0L2 12"/><path d="m22 17-9.17 4.18a2 2 0 0 1-1.66 0L2 17"/>',
    'percent': '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    'package': '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="M3.3 7 12 12l8.7-5"/><path d="M12 22V12"/>',
    'blocks': '<rect x="14" y="3" width="7" height="7" rx="1"/><path d="M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3"/>',
    'link': '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    'inbox': '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    'git-compare': '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M11 18H8a2 2 0 0 1-2-2V9"/>',
    'filter': '<path d="M22 3H2l8 9.46V19l4 2v-8.54z"/>',
    'upload': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    'download': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    'user': '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    'list-checks': '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
    'calculator': '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8"/><path d="M16 14v4"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>',
    'ticket': '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>',
    'trending-up': '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    'trending-down': '<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>',
    'truck': '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62L18.3 9.38a1 1 0 0 0-.78-.38H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
    'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    'palette': '<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2C19.5 16.38 22 13.88 22 10.44 22 5.71 17.5 2 12 2z"/>',
    'toggle': '<rect x="2" y="6" width="20" height="12" rx="6"/><circle cx="16" cy="12" r="2"/>',
    'sliders': '<path d="M4 21v-7"/><path d="M4 10V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-5"/><path d="M20 12V3"/><path d="M2 14h4"/><path d="M10 8h4"/><path d="M18 16h4"/>',
    'paperclip': '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    'menu': '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
    'image': '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
    'message': '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    'external':'<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'
  };

  function icon(name, cls) {
    return '<svg class="od-icon' + (cls ? ' ' + cls : '') + '" aria-hidden="true" focusable="false"><use href="#i-' + name + '"/></svg>';
  }

  function injectSprite() {
    var syms = Object.keys(ICONS).map(function (k) {
      return '<symbol id="i-' + k + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' + ICONS[k] + '</symbol>';
    }).join('');
    var holder = document.createElement('div');
    holder.setAttribute('aria-hidden', 'true');
    holder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    holder.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg">' + syms + '</svg>';
    document.body.insertBefore(holder, document.body.firstChild);
  }

  /* ---------- Formatting (vi-VN) ---------- */
  var nf = new Intl.NumberFormat('vi-VN');
  function fmt(n) { return nf.format(n); }
  function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + nf.format(Math.abs(n)); }
  function pct(n, digits) { return n.toLocaleString('vi-VN', { maximumFractionDigits: digits == null ? 1 : digits, minimumFractionDigits: digits == null ? 1 : digits }) + '%'; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- Shell ---------- */
  var NAV = [
    { label: 'Vận hành', items: [
      { id: 'tong-quan', text: 'Tổng quan', icon: 'layout-dashboard', href: '01-tong-quan.html' },
      { id: 'chien-dich', text: 'Chiến dịch', icon: 'megaphone', href: '02-chien-dich.html' },
      { id: 'phe-duyet', text: 'Phê duyệt', icon: 'badge-check', href: '04-phe-duyet.html', badge: 6 }
    ] },
    { label: 'Dữ liệu', items: [
      { id: 'hoa-don', text: 'Hóa đơn NPP', icon: 'file-text', href: '05-hoa-don-npp.html' },
      { id: 'diem-ban', text: 'Điểm bán', icon: 'store', href: null },
      { id: 'so-diem', text: 'Sổ điểm', icon: 'book-open', href: '06-so-diem.html' },
      { id: 'doi-qua', text: 'Đổi quà', icon: 'gift', href: '08-doi-qua.html' }
    ] },
    { label: 'Kiểm soát', items: [
      { id: 'ho-tro', text: 'Hỗ trợ', icon: 'life-buoy', href: '09-ho-tro.html' },
      { id: 'doi-soat', text: 'Đối soát', icon: 'scale', href: '07-doi-soat.html' }
    ] },
    { label: 'Hệ thống', items: [
      { id: 'cai-dat', text: 'Cài đặt', icon: 'settings', href: '10-cai-dat.html' }
    ] }
  ];

  /* Distributor portal: only what an NPP admin can use */
  var NAV_NPP = [
    { label: 'Dữ liệu', items: [
      { id: 'npp-file', text: 'Nộp file hóa đơn', icon: 'upload', href: '#nop-file' },
      { id: 'npp-report', text: 'Báo cáo xử lý', icon: 'file-text', href: '#bao-cao' },
      { id: 'npp-map', text: 'Yêu cầu ánh xạ', icon: 'link', href: '#anh-xa' }
    ] },
    { label: 'Giao quà', items: [
      { id: 'npp-gift', text: 'Đơn quà hiện vật', icon: 'truck', href: '#don-qua' }
    ] }
  ];

  var PERIODS = ['Hôm nay, 14/11/2026', '7 ngày qua', 'Tháng 11/2026', 'Tháng 10/2026', 'Quý 4/2026'];

  function initials(name) {
    var p = name.trim().split(/\s+/);
    return (p[p.length - 2] ? p[p.length - 2][0] : '') + p[p.length - 1][0];
  }

  function renderShell() {
    var b = document.body;
    var page = b.dataset.page;
    var side = document.getElementById('sidebar');
    if (side) {
      var npp = b.dataset.shell === 'npp';
      var html = '<div class="brand"><span class="brand-mark" aria-hidden="true">LS</span><span class="brand-text"><span class="brand-name">Hệ thống Loyalty</span><span class="brand-sub">' + (npp ? 'Cổng nhà phân phối' : 'Quản trị nhãn hàng') + '</span></span></div>';
      html += '<nav class="nav od-rail" aria-label="Điều hướng chính">';
      (npp ? NAV_NPP : NAV).forEach(function (sec, si) {
        html += '<div class="nav-sec" role="group" aria-labelledby="nav-sec-' + si + '"><span class="nav-label" id="nav-sec-' + si + '">' + sec.label + '</span>';
        sec.items.forEach(function (it) {
          var cur = it.id === page ? ' aria-current="page"' : '';
          var href = it.href || '#';
          var soon = it.href ? '' : ' data-soon="' + it.text + '"';
          html += '<a class="nav-item" href="' + href + '"' + cur + soon + '>' + icon(it.icon) + '<span>' + it.text + '</span>' +
            (it.badge ? '<span class="nav-badge" aria-label="' + it.badge + ' mục chờ">' + it.badge + '</span>' : '') + '</a>';
        });
        html += '</div>';
      });
      html += '</nav>';
      side.innerHTML = html;
      side.addEventListener('click', function (e) {
        var a = e.target.closest('[data-soon]');
        if (a) { e.preventDefault(); toast('Màn hình ' + a.dataset.soon + ' chưa có trong bản mẫu này.', 'info'); }
      });
    }
    var top = document.getElementById('topbar');
    if (top) {
      var user = b.dataset.user || 'Lê Thu Trang';
      var role = b.dataset.role || 'Trade Marketing, người tạo';
      var period = b.dataset.period || 'Tháng 11/2026';
      var tenant = b.dataset.tenant || 'Nhãn hàng A';
      var env = b.dataset.env || 'Môi trường thật';
      top.innerHTML =
        '<div class="tenant">' + icon('building') + '<span>' + tenant + '</span><span class="tenant-env">' + env + '</span></div>' +
        '<div class="topbar-end">' +
          '<div class="lb end" id="period-picker" data-name="Kỳ báo cáo" data-lead="calendar" data-options="' + PERIODS.join('|') + '" data-value="' + period + '"></div>' +
          '<div class="user">' +
            '<span class="avatar" aria-hidden="true">' + initials(user) + '</span>' +
            '<span class="user-text"><span class="user-name">' + user + '</span><span class="user-role">' + role + '</span></span>' +
          '</div>' +
        '</div>';
    }
  }

  /* ---------- Listbox (button trigger + role=listbox, full keyboard) ---------- */
  var lbSeq = 0;
  function buildListbox(root) {
    if (root.dataset.ready) return;
    var name = root.dataset.name || '';
    var opts = (root.dataset.options || '').split('|');
    var value = root.dataset.value || opts[0];
    var lead = root.dataset.lead ? icon(root.dataset.lead) : '';
    var id = 'lb' + (++lbSeq);
    root.innerHTML =
      '<button type="button" class="lb-trigger" aria-haspopup="listbox" aria-expanded="false" aria-controls="' + id + '-pop">' +
        '<span class="lb-lead">' + lead + '<span class="lb-value"></span></span>' + icon('chevron-down', 'lb-chev') +
      '</button>' +
      '<ul class="lb-pop" role="listbox" id="' + id + '-pop" tabindex="-1" aria-label="' + esc(name) + '" hidden>' +
        opts.map(function (o, i) {
          return '<li class="lb-opt" role="option" id="' + id + '-o' + i + '" data-value="' + esc(o) + '" aria-selected="' + (o === value) + '"><span>' + esc(o) + '</span>' + icon('check') + '</li>';
        }).join('') +
      '</ul>';
    root.dataset.ready = '1';
    initListbox(root);
    setLbValue(root, value, true);
  }

  function setLbValue(root, value, silent) {
    var btn = root.querySelector('.lb-trigger');
    var label = root.querySelector('.lb-value');
    var all = Array.prototype.slice.call(root.querySelectorAll('[role=option]'));
    all.forEach(function (o) { o.setAttribute('aria-selected', o.dataset.value === value ? 'true' : 'false'); });
    label.textContent = value;
    root.dataset.value = value;
    btn.setAttribute('aria-label', (root.dataset.name ? root.dataset.name + ': ' : '') + value);
    if (!silent) root.dispatchEvent(new CustomEvent('lb-change', { bubbles: true, detail: { value: value } }));
  }

  function initListbox(root) {
    var btn = root.querySelector('.lb-trigger');
    var pop = root.querySelector('[role=listbox]');
    var active = -1;
    function opts() { return Array.prototype.slice.call(pop.querySelectorAll('[role=option]')); }
    function setActive(i) {
      var o = opts(); if (!o.length) return;
      active = (i + o.length) % o.length;
      o.forEach(function (el, j) { el.classList.toggle('is-active', j === active); });
      pop.setAttribute('aria-activedescendant', o[active].id);
      o[active].scrollIntoView({ block: 'nearest' });
    }
    function outside(e) { if (!root.contains(e.target)) close(false); }
    function open() {
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      var sel = opts().findIndex(function (o) { return o.getAttribute('aria-selected') === 'true'; });
      setActive(sel < 0 ? 0 : sel);
      pop.focus();
      document.addEventListener('pointerdown', outside, true);
    }
    function close(refocus) {
      pop.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', outside, true);
      if (refocus !== false) btn.focus();
    }
    function choose(i) { var o = opts()[i]; if (!o) return; setLbValue(root, o.dataset.value); close(); }
    btn.addEventListener('click', function () { if (pop.hidden) open(); else close(); });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); }
    });
    pop.addEventListener('keydown', function (e) {
      switch (e.key) {
        case 'ArrowDown': e.preventDefault(); setActive(active + 1); break;
        case 'ArrowUp': e.preventDefault(); setActive(active - 1); break;
        case 'Home': e.preventDefault(); setActive(0); break;
        case 'End': e.preventDefault(); setActive(opts().length - 1); break;
        case 'Enter': case ' ': e.preventDefault(); choose(active); break;
        case 'Escape': e.preventDefault(); close(); break;
        case 'Tab': close(false); break;
      }
    });
    pop.addEventListener('click', function (e) {
      var o = e.target.closest('[role=option]');
      if (o) choose(opts().indexOf(o));
    });
    pop.addEventListener('pointermove', function (e) {
      var o = e.target.closest('[role=option]');
      if (o) { var i = opts().indexOf(o); if (i !== active) setActive(i); }
    });
  }

  /* ---------- Tabs ---------- */
  function initTabs(list) {
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[role=tab]'));
    function select(t, focus) {
      tabs.forEach(function (x) {
        var on = x === t;
        x.setAttribute('aria-selected', on ? 'true' : 'false');
        x.tabIndex = on ? 0 : -1;
        var p = document.getElementById(x.getAttribute('aria-controls'));
        if (p) p.hidden = !on;
      });
      if (focus) t.focus();
      list.dispatchEvent(new CustomEvent('tab-change', { bubbles: true, detail: { id: t.id } }));
    }
    tabs.forEach(function (t) {
      t.addEventListener('click', function () { select(t); });
      t.addEventListener('keydown', function (e) {
        var i = tabs.indexOf(t);
        if (e.key === 'ArrowRight') { e.preventDefault(); select(tabs[(i + 1) % tabs.length], true); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); select(tabs[(i - 1 + tabs.length) % tabs.length], true); }
        if (e.key === 'Home') { e.preventDefault(); select(tabs[0], true); }
        if (e.key === 'End') { e.preventDefault(); select(tabs[tabs.length - 1], true); }
      });
    });
    var cur = tabs.find(function (t) { return t.getAttribute('aria-selected') === 'true'; }) || tabs[0];
    if (cur) select(cur);
    return { select: function (id) { var t = document.getElementById(id); if (t) select(t); } };
  }

  /* ---------- Disclosure (row expand etc.), delegated ---------- */
  function initDisclosure() {
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-disclose]');
      if (!btn) return;
      var target = document.getElementById(btn.getAttribute('aria-controls'));
      if (!target) return;
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      target.hidden = !open;
      var row = btn.closest('tr');
      if (row) row.classList.toggle('is-open', open);
    });
  }

  /* ---------- Toasts ---------- */
  var region;
  function toast(msg, kind) {
    if (!region) {
      region = document.createElement('div');
      region.className = 'toasts';
      region.setAttribute('role', 'status');
      region.setAttribute('aria-live', 'polite');
      document.body.appendChild(region);
    }
    var ic = kind === 'neg' ? 'circle-x' : kind === 'info' ? 'info' : 'circle-check';
    var el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = icon(ic) + '<span></span>';
    el.querySelector('span').textContent = msg;
    region.appendChild(el);
    setTimeout(function () {
      el.classList.add('is-leaving');
      setTimeout(function () { el.remove(); }, 160);
    }, 3600);
  }

  /* ---------- Busy button helper ---------- */
  function busy(btn, on, label) {
    if (on) {
      btn.dataset.html = btn.innerHTML;
      btn.setAttribute('aria-busy', 'true');
      btn.innerHTML = icon('loader', 'spin') + '<span>' + (label || 'Đang xử lý') + '</span>';
    } else {
      btn.removeAttribute('aria-busy');
      if (btn.dataset.html) btn.innerHTML = btn.dataset.html;
    }
  }

  /* ---------- Boot ---------- */
  function boot() {
    injectSprite();
    renderShell();
    Array.prototype.forEach.call(document.querySelectorAll('.lb[data-options]'), buildListbox);
    Array.prototype.forEach.call(document.querySelectorAll('[role=tablist]'), function (l) { if (!l.dataset.manual) initTabs(l); });
    initDisclosure();
    var pp = document.getElementById('period-picker');
    if (pp) pp.addEventListener('lb-change', function (e) { toast('Đã chuyển kỳ báo cáo sang ' + e.detail.value + '.', 'info'); });
  }

  window.App = { icon: icon, fmt: fmt, signed: signed, pct: pct, esc: esc, toast: toast, busy: busy, buildListbox: buildListbox, setLbValue: setLbValue, initTabs: initTabs };
  boot();
})();
