'use strict';
var APP_BUILD = 'v12 - 2026-12-16';
/*
 * Madhina Rice Mill - app logic
 * -----------------------------
 * All money maths lives in calc.js (tested). This file only does:
 *   storage, DOM rendering, and event wiring.
 *
 * DATA MODEL - one entry is:
 *   { id: string, date: 'YYYY-MM-DD', type: string,
 *     paise: integer, expenseType?: string, note?: string, createdAt: number }
 *
 * Storage: localStorage under one key, so a single JSON read gets everything
 * and a backup is a single string. If localStorage is unavailable (private
 * mode, blocked cookies) the app still works in memory and tells the user.
 */
(function () {
  'use strict';

  var C = window.RiceMillCalc;
  var STORAGE_KEY = 'madhina-rice-mill:v1';
  var APP_VERSION = 1;

  /* ================================================================ *
   * State
   * ================================================================ */

  var state = {
    entries: [],
    rangeKey: 'thisMonth',
    customFrom: null,
    customTo: null,
    editingId: null,
    statementMonth: null,
    ledgerMonth: null,      // 'YYYY-MM' shown in the Records ledger
    statsMonth: null,       // 'YYYY-MM' shown in Stats
    statsSide: 'costs',     // which side of the P&L the donut charts
    screen: 'ledger',       // 'ledger' | 'stats' | 'statement' | 'export'
    search: '',             // free text over notes, names and amounts
    filter: 'all',          // 'all' | 'in' | 'out' | 'expense'
    visibleMonths: 3,       // how many month groups are rendered
    exportFrom: null,       // 'YYYY-MM-DD'
    exportTo: null,
    lastPdf: null,          // { blob, filename, label } for the share sheet
    openDay: null,          // 'YYYY-MM-DD' shown in the day detail sheet
    dayShift: 0,            // index offset when stepping through a month
    dayList: [],            // the dates being stepped through
    linesMonth: null,       // 'YYYY-MM' shown on the Lines screen
    linesView: 'compare',   // 'compare' | 'share'
    linePick: 'rice',       // which line report to share
    draftType: 'sale',
    draftExpenseType: 'Electricity',
    draftCustomName: '',
    storageOk: true
  };

  var storageAvailable = (function () {
    try {
      var k = '__probe__';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  })();

  /* ================================================================ *
   * Storage
   * ================================================================ */

  function loadEntries() {
    if (!storageAvailable) return [];
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return sanitizeEntries(parsed && parsed.entries);
    } catch (e) {
      // Corrupt data must never white-screen the app.
      console.error('Could not read saved records', e);
      return [];
    }
  }

  /**
   * Defensive: a restored backup could contain anything. Drop records that
   * do not have a real date, a known type and a non-negative integer amount,
   * so one bad row cannot corrupt the P&L.
   */
  function sanitizeEntries(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || typeof e !== 'object') continue;
      if (!C.CATEGORY[e.type]) continue;
      if (!C.isValidIso(e.date)) continue;

      var paise = typeof e.paise === 'number' && isFinite(e.paise)
        ? Math.round(e.paise)
        : C.parseAmountToPaise(e.paise);
      if (paise === null || paise === undefined || paise < 0) continue;

      var item = {
        id: typeof e.id === 'string' && e.id ? e.id : makeId(),
        date: e.date,
        type: e.type,
        paise: paise,
        createdAt: typeof e.createdAt === 'number' && isFinite(e.createdAt)
          ? e.createdAt
          : Date.now()
      };

      if (e.type === 'expense') {
        // standard chip name OR a custom name the user typed
        var label = C.sanitizeExpenseLabel(e.expenseType);
        item.expenseType = label || C.CUSTOM_EXPENSE_TYPE;
      }

      // quantity/rate survive a reload or a restored backup
      if (C.measureFor(e.type)) {
        var qty = typeof e.qtyKg === 'number' ? e.qtyKg : C.parseQuantity(e.qtyKg);
        if (qty !== null && qty !== undefined && isFinite(qty) && qty > 0) {
          item.qtyKg = Math.round(qty * 1000) / 1000;
        }
        var rate = typeof e.ratePaise === 'number'
          ? e.ratePaise
          : C.parseRatePaise(e.ratePaise);
        if (rate !== null && rate !== undefined && isFinite(rate) && rate > 0) {
          item.ratePaise = Math.round(rate);
        }
      }

      if (typeof e.note === 'string' && e.note.trim()) {
        item.note = e.note.trim().slice(0, 120);
      }

      out.push(item);
    }
    return out;
  }

  function saveEntries() {
    if (!storageAvailable) {
      state.storageOk = false;
      return false;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: APP_VERSION,
        savedAt: new Date().toISOString(),
        entries: state.entries
      }));
      state.storageOk = true;
      return true;
    } catch (e) {
      // Quota exceeded or blocked - warn loudly, do not lose the session.
      state.storageOk = false;
      console.error('Could not save records', e);
      toast('Could not save - device storage is full', true);
      return false;
    }
  }

  function makeId() {
    return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /* ================================================================ *
   * Small DOM helpers
   * ================================================================ */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatMoney(paise, opts) { return C.formatPaise(paise, opts); }

  var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                     'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /** '2026-12-01' -> 'Mon, 1 Dec 2026' (no timezone shift: parsed as UTC) */
  function prettyDate(iso) {
    if (!C.isValidIso(iso)) return iso;
    var d = new Date(iso + 'T00:00:00Z');
    return DAY_NAMES[d.getUTCDay()] + ', ' + d.getUTCDate() + ' ' +
      MONTH_NAMES[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  /** '2026-12-01' -> '1 Dec' */
  function shortDate(iso) {
    if (!C.isValidIso(iso)) return iso;
    var d = new Date(iso + 'T00:00:00Z');
    return d.getUTCDate() + ' ' + MONTH_NAMES[d.getUTCMonth()];
  }

  function relativeDayLabel(iso) {
    var today = C.todayIso();
    if (iso === today) return 'Today';
    if (iso === C.addDaysIso(today, -1)) return 'Yesterday';
    return null;
  }

  /* ================================================================ *
   * Toast
   * ================================================================ */

  var toastTimer = null;

  /**
   * A short message at the bottom of the screen. `action` is optional:
   * { label, onClick, duration } adds a button - the way an accidental
   * delete gets an Undo instead of a scary confirm dialog.
   */
  function toast(message, isError, action) {
    var node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.toggle('is-error', !!isError);

    // a previous action button must not linger into the next toast
    var stale = node.querySelector('.toast-action');
    if (stale) node.removeChild(stale);

    if (action && action.label) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action';
      btn.textContent = action.label;
      btn.addEventListener('click', function () {
        hideToast();
        if (action.onClick) action.onClick();
      });
      node.appendChild(btn);
    }

    node.hidden = false;
    // Next frame so the transition runs. Guarded: some environments
    // (older webviews, test runners) do not define requestAnimationFrame,
    // and a missing animation must never throw away a toast - or the save
    // that triggered it.
    var reveal = function () { node.classList.add('is-visible'); };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(reveal);
    } else {
      setTimeout(reveal, 16);
    }

    if (toastTimer) clearTimeout(toastTimer);
    var life = action ? (action.duration || 6000) : (isError ? 3600 : 2200);
    toastTimer = setTimeout(hideToast, life);
  }

  function hideToast() {
    var node = $('#toast');
    if (!node) return;
    node.classList.remove('is-visible');
    setTimeout(function () {
      if (!node.classList.contains('is-visible')) node.hidden = true;
    }, 260);
  }

  /* ================================================================ *
   * Ripple effect for buttons
   * ================================================================ */

  function attachRipple(evt) {
    var btn = evt.currentTarget;
    if (!btn || btn.disabled) return;

    var rect = btn.getBoundingClientRect();
    var size = Math.max(rect.width, rect.height);
    var x = (evt.clientX || rect.left + rect.width / 2) - rect.left;
    var y = (evt.clientY || rect.top + rect.height / 2) - rect.top;

    var ripple = el('span', 'ripple');
    ripple.style.width = ripple.style.height = size + 'px';
    ripple.style.left = (x - size / 2) + 'px';
    ripple.style.top = (y - size / 2) + 'px';
    btn.appendChild(ripple);

    setTimeout(function () {
      if (ripple.parentNode) ripple.parentNode.removeChild(ripple);
    }, 620);
  }

  function addRippleTo(node) {
    node.addEventListener('pointerdown', attachRipple);
  }

  /* ================================================================ *
   * Current report range
   * ================================================================ */

  function currentRange() {
    if (state.customFrom && state.customTo) {
      return { from: state.customFrom, to: state.customTo };
    }
    var preset = C.presetRange(state.rangeKey, C.todayIso());
    if (preset) return preset;
    // "All": derive from the data, falling back to today so it is never null.
    var bounds = C.boundsOf(state.entries);
    return bounds || { from: C.todayIso(), to: C.todayIso() };
  }

  function rangeEntries() {
    var r = currentRange();
    return C.filterByRange(state.entries, r.from, r.to);
  }

  /* ================================================================ *
   * Render: today card
   * ================================================================ */

  function renderToday() {
    var today = C.todayIso();
    var entries = state.entries.filter(function (e) { return e.date === today; });
    var pnl = C.computePnl(entries);

    var hero = $('#today-net-hero');
    var valueNode = $('#today-net');

    var hasEntries = entries.length > 0;
    valueNode.textContent = hasEntries ? formatMoney(pnl.net) : '\u2014';

    hero.classList.toggle('is-loss', hasEntries && pnl.net < 0);
    hero.classList.toggle('is-zero', !hasEntries || pnl.net === 0);

    $('#today-date').textContent = prettyDate(today);
    $('#today-revenue').textContent = formatMoney(pnl.revenue.total);
    $('#today-costs').textContent = formatMoney(pnl.costs.total);
    $('#today-count').textContent = String(entries.length);

    // The record list always shows everything, so the button only needs to
    // exist when today is empty but other days have data - it scrolls to the
    // full history rather than changing the report period.
    var showAll = $('#btn-show-all');
    if (showAll) {
      var otherDays = state.entries.filter(function (e) { return e.date !== today; });
      showAll.hidden = !(!hasEntries && otherDays.length > 0);
    }

    var sub = $('#today-net-sub');
    if (!hasEntries) {
      var elsewhere = state.entries.filter(function (e) { return e.date !== today; });
      if (elsewhere.length) {
        sub.textContent = elsewhere.length + (elsewhere.length === 1
          ? ' record on another day — see below'
          : ' records on other days — see below');
      } else {
        sub.textContent = 'No records yet today';
      }
    } else if (pnl.net > 0) {
      sub.textContent = 'Profit today';
    } else if (pnl.net < 0) {
      sub.textContent = 'Loss today';
    } else {
      sub.textContent = 'Break even today';
    }
  }

  /* ================================================================ *
   * Render: quick add grid
   * ================================================================ */

  function renderQuickGrid() {
    var grid = $('#quick-grid');
    grid.textContent = '';

    C.CATEGORY_ORDER.forEach(function (key) {
      var cat = C.CATEGORY[key];
      var isRevenue = cat.kind === 'revenue';

      var btn = el('button', 'quick-btn ' + (isRevenue ? 'is-revenue' : 'is-cost') +
        (key === 'expense' ? ' span-2' : ''));
      btn.type = 'button';
      btn.setAttribute('data-type', key);

      var icon = el('span', 'quick-icon', cat.icon);
      icon.setAttribute('aria-hidden', 'true');

      var labelWrap = el('span');
      labelWrap.appendChild(el('span', 'quick-label', cat.short));
      labelWrap.appendChild(el('span', 'quick-kind', isRevenue ? 'Money in' : 'Money out'));

      btn.appendChild(icon);
      btn.appendChild(labelWrap);

      btn.addEventListener('click', function () { openModal(key); });
      addRippleTo(btn);
      grid.appendChild(btn);
    });
  }

  /* ================================================================ *
   * Render: P&L report
   * ================================================================ */

  function renderReport() {
    var r = currentRange();
    var entries = C.filterByRange(state.entries, r.from, r.to);
    var pnl = C.computePnl(entries);

    // sync the date inputs to the active range
    var fromInput = $('#range-from');
    var toInput = $('#range-to');
    if (document.activeElement !== fromInput) fromInput.value = r.from;
    if (document.activeElement !== toInput) toInput.value = r.to;

    // tabs
    $$('.range-tab').forEach(function (tab) {
      var active = !state.customFrom && tab.getAttribute('data-range') === state.rangeKey;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    // headline
    var headline = $('#pnl-headline');
    $('#report-net').textContent = formatMoney(pnl.net);
    headline.classList.toggle('is-loss', pnl.net < 0);

    if (pnl.count === 0) {
      $('#report-margin').textContent = 'No records in this period';
    } else if (pnl.margin === null) {
      $('#report-margin').textContent = '';
    } else {
      $('#report-margin').textContent =
        (pnl.net >= 0 ? 'Profit margin ' : 'Loss margin ') +
        Math.abs(pnl.margin).toFixed(1) + '% of revenue';
    }

    $('#report-count').textContent = pnl.count + (pnl.count === 1 ? ' record' : ' records');

    // revenue breakdown
    var revList = $('#breakdown-revenue');
    revList.textContent = '';
    addBreakdownRow(revList, 'Rice mill sales', pnl.revenue.sale, true);
    addBreakdownRow(revList, 'Husk sold', pnl.revenue.huskSell, true);
    addBreakdownRow(revList, 'Oil cake sold', pnl.revenue.oilcakeSell, true);
    $('#report-revenue').textContent = formatMoney(pnl.revenue.total);

    // cost breakdown (husk buy, then expenses by type)
    var costList = $('#breakdown-costs');
    costList.textContent = '';
    addBreakdownRow(costList, 'Husk bought', pnl.costs.huskBuy, true);
    addBreakdownRow(costList, 'Expenses', pnl.costs.expense, true);

    var byType = pnl.costs.byExpenseType;
    var detailed = C.EXPENSE_TYPES.filter(function (t) {
      return byType[t] && byType[t] > 0;
    });
    // custom expense names belong in the breakdown too
    Object.keys(byType).forEach(function (name) {
      if (C.EXPENSE_TYPES.indexOf(name) > -1) return;
      if (!byType[name] || byType[name] <= 0) return;
      detailed.push(name);
    });
    if (detailed.length) {
      var sub = el('ul', 'breakdown');
      sub.style.marginTop = '2px';
      sub.style.paddingLeft = '10px';
      sub.style.borderLeft = '2px solid var(--line)';
      detailed.forEach(function (t) {
        addBreakdownRow(sub, t, byType[t], false);
      });
      var li = el('li');
      li.style.border = '0';
      li.style.padding = '0';
      li.appendChild(sub);
      costList.appendChild(li);
    }

    $('#report-costs').textContent = formatMoney(pnl.costs.total);

    renderChart(entries, r);
  }

  function addBreakdownRow(list, name, paise, showZero) {
    if (!showZero && !paise) return;
    var li = el('li');
    if (!paise) li.className = 'is-empty';

    var nameNode = el('span', 'bd-name', name);
    var valueNode = el('span', 'bd-value', formatMoney(paise));

    li.appendChild(nameNode);
    li.appendChild(valueNode);
    list.appendChild(li);
  }

  /* ================================================================ *
   * Render: daily bar chart (pure CSS bars, no library)
   * ================================================================ */

  function renderChart(entries, range) {
    var chart = $('#chart');
    var empty = $('#chart-empty');
    chart.textContent = '';

    var series = C.dailySeries(entries, range.from, range.to, 31);

    if (!series.length || entries.length === 0) {
      chart.appendChild(empty || el('p', 'empty-note', 'No entries in this period yet.'));
      return;
    }

    var peak = 0;
    series.forEach(function (d) {
      var mag = Math.abs(d.net);
      if (mag > peak) peak = mag;
    });
    if (peak === 0) peak = 1;

    var today = C.todayIso();
    var hasLoss = series.some(function (d) { return d.net < 0; });

    series.forEach(function (d) {
      var wrap = el('div', 'bar-wrap' + (d.date === today ? ' is-today' : ''));
      wrap.title = prettyDate(d.date) + ': ' + formatMoney(d.net, { showPlus: true }) +
        ' (' + d.count + (d.count === 1 ? ' record' : ' records') + ')';

      var track = el('div', 'bar-track');

      // When the period contains a loss day, split the track around a midline
      // so losses hang below zero instead of being invisible.
      var heightPct = Math.max(3, Math.round((Math.abs(d.net) / peak) * 100));

      if (!hasLoss) {
        var bar = el('div', 'bar');
        bar.style.height = heightPct + '%';
        track.appendChild(bar);
      } else {
        track.style.flexDirection = 'column';
        track.style.justifyContent = 'center';
        track.style.alignItems = 'stretch';

        var top = el('div');
        top.style.height = '50%';
        top.style.display = 'flex';
        top.style.alignItems = 'flex-end';

        var bottom = el('div');
        bottom.style.height = '50%';
        bottom.style.display = 'flex';
        bottom.style.alignItems = 'flex-start';

        var halfPct = Math.max(4, Math.round(heightPct / 2));

        if (d.net >= 0) {
          var up = el('div', 'bar');
          up.style.height = halfPct + '%';
          up.style.width = '100%';
          top.appendChild(up);
        } else {
          var down = el('div', 'bar is-loss');
          down.style.height = halfPct + '%';
          down.style.width = '100%';
          bottom.appendChild(down);
        }

        track.appendChild(top);
        track.appendChild(bottom);
      }

      wrap.appendChild(track);
      wrap.appendChild(el('span', 'bar-day', shortDate(d.date).split(' ')[0]));
      chart.appendChild(wrap);
    });

    // scroll the newest bars into view
    chart.scrollLeft = chart.scrollWidth;
  }

  /* ================================================================ *
   * Render: monthly statement (screen view + printed document)
   * ================================================================ */

  /** Pick the initial month: the newest month with data, else this month. */
  function initialMonthKey() {
    // same list the Records tab uses, so the Sheet can never be stuck on a
    // month you cannot navigate to
    var months = C.monthKeysUpTo(state.entries, C.todayIso());
    return months.length ? months[0] : C.monthKeyOf(C.todayIso());
  }

  function shiftStatementMonth(delta) {
    state.statementMonth = C.shiftMonthKey(state.statementMonth, delta);
    renderStatement();
  }

  function renderStatement() {
    var key = state.statementMonth || initialMonthKey();
    state.statementMonth = key;

    var report = C.monthlyReport(state.entries, key);

    $('#statement-month').textContent = report.label;
    $('#doc-month').textContent = report.label;
    $('#doc-range').textContent = prettyDate(report.from) + ' \u2013 ' + prettyDate(report.to);

    renderMonthSelect(key);
    renderReportStrip(report);
    renderStatementSummary(report);
    renderStatementCalc(report);
    renderStatementTable(report);
    renderStatementBreakdown(report);

    var gen = $('#doc-generated');
    if (gen) gen.textContent = 'Generated ' + prettyDate(C.todayIso());
  }

  /**
   * The profit and loss calculation itself: money in, money out, the net
   * they leave, and - when husk moved - what each kilo earned. This is the
   * block that shows how the profit was arrived at, not just what it is.
   */
  function renderStatementCalc(report) {
    var box = $('#doc-calc');
    if (!box) return;
    box.textContent = '';

    if (report.isEmpty) return;

    var p = report.pnl;

    var head = el('div', 'doc-calc-head');
    head.appendChild(el('span', 'doc-calc-title', 'Profit & Loss calculation'));
    if (typeof p.margin === 'number') {
      head.appendChild(el('span', 'doc-calc-margin',
        'Margin ' + p.margin.toFixed(1) + '%'));
    }
    box.appendChild(head);

    var rows = el('div', 'doc-calc-rows');
    [
      ['Money in (revenue)', formatMoney(p.revenue.total), 'is-in', ''],
      ['Money out (costs)', formatMoney(p.costs.total), 'is-out', '\u2212'],
      ['Net profit', formatMoney(p.net, { showPlus: true }),
        p.net < 0 ? 'is-out' : 'is-in', '=']
    ].forEach(function (r) {
      var row = el('div', 'doc-calc-row ' + r[2]);
      row.appendChild(el('span', 'doc-calc-op', r[3]));
      row.appendChild(el('span', 'doc-calc-label', r[0]));
      row.appendChild(el('span', 'doc-calc-value', r[1]));
      rows.appendChild(row);
    });
    box.appendChild(rows);

    var bits = [];
    if (report.daysWorked) {
      bits.push(formatMoney(report.avgNetPerWorkedDay, { showPlus: true }) +
        ' per working day');
    }
    if (p.count) bits.push(p.count + (p.count === 1 ? ' record' : ' records'));
    if (bits.length) {
      box.appendChild(el('p', 'doc-calc-note', bits.join(' \u00B7 ')));
    }

    // the husk trade's own profit, in the same units the trade runs on
    var husk = C.huskDetail(state.entries, report.from, report.to);
    if (!husk.isEmpty && husk.profitPerKgPaise !== null && husk.sell.qtyKg) {
      var hk = el('div', 'doc-calc-husk');
      hk.appendChild(el('span', 'doc-calc-husk-label', 'Husk trade'));
      hk.appendChild(el('span', 'doc-calc-husk-value',
        'bought at ' + C.formatRate(husk.buy.avgRatePaise) + '/kg, sold at ' +
        C.formatRate(husk.sell.avgRatePaise) + '/kg \u2192 profit ' +
        C.formatRate(husk.profitPerKgPaise) + ' per kg; on ' +
        C.formatQuantity(husk.sell.qtyKg) + ' kg sold = ' +
        formatMoney(husk.profitOnSoldPaise)));
      box.appendChild(hk);
    }
  }

  function renderMonthSelect(currentKey) {
    var select = $('#month-select');
    if (!select) return;

    // same list the Records tab uses, so the Sheet can never be stuck on a
    // month you cannot navigate to
    var months = C.monthKeysUpTo(state.entries, C.todayIso());
    // Always include the month being viewed, even if it is empty.
    if (months.indexOf(currentKey) === -1) months.push(currentKey);
    months.sort().reverse();

    select.textContent = '';
    months.forEach(function (key) {
      var opt = el('option', null, C.monthLabelLong(key));
      opt.value = key;
      if (key === currentKey) opt.selected = true;
      select.appendChild(opt);
    });
  }

  /**
   * Live controls and figures for the statement month: days worked, best day,
   * and buttons that jump to the same figures as a PDF or on the Stats screen.
   * This is what makes the report screen operable rather than a printed page
   * shown on a phone.
   */
  function renderReportStrip(report) {
    var host = $('#report-strip');
    if (!host) return;
    host.textContent = '';

    if (report.isEmpty) {
      host.appendChild(el('p', 'empty-note',
        'No records in ' + report.label + '. Choose another month.'));
      return;
    }

    var p = report.pnl;

    var figures = el('div', 'report-figures');
    [
      ['Money in', formatMoney(p.revenue.total), 'is-in'],
      ['Money out', formatMoney(p.costs.total), 'is-out'],
      ['Net', formatMoney(p.net, { showPlus: true }), p.net < 0 ? 'is-out' : 'is-in'],
      ['Days worked', String(report.daysWorked), ''],
      ['Average / day', formatMoney(report.avgNetPerWorkedDay, { showPlus: true }),
        report.avgNetPerWorkedDay < 0 ? 'is-out' : 'is-in']
    ].forEach(function (f) {
      var box = el('div', 'report-figure ' + f[2]);
      box.appendChild(el('span', 'report-figure-label', f[0]));
      box.appendChild(el('span', 'report-figure-value', f[1]));
      figures.appendChild(box);
    });
    host.appendChild(figures);

    if (report.bestDay) {
      var best = el('button', 'report-best');
      best.type = 'button';
      best.appendChild(el('span', 'report-best-label', 'Best day'));
      best.appendChild(el('span', 'report-best-date',
        C.reportDateLabel(report.bestDay.date)));
      best.appendChild(el('span', 'report-best-net',
        formatMoney(report.bestDay.net, { showPlus: true })));
      best.addEventListener('click', function () {
        openStatementDay(report.bestDay.date);
      });
      host.appendChild(best);
    }

    var actions = el('div', 'report-actions');
    [
      ['Open in Stats', function () { showScreen('stats'); }],
      ['Share this month', function () { shareStatementMonth(); }],
      ['CSV', exportMonthCsv]
    ].forEach(function (a) {
      var b = el('button', 'btn btn-ghost btn-small', a[0]);
      b.type = 'button';
      b.addEventListener('click', a[1]);
      actions.appendChild(b);
    });
    host.appendChild(actions);
  }

  /** Send the statement's month to the Share screen, ready to build. */
  function shareStatementMonth() {
    var key = state.statementMonth || C.monthKeyOf(C.todayIso());
    var bounds = C.monthKeyBounds(key);
    state.exportFrom = bounds.from;
    state.exportTo = bounds.to;
    state.exportPreset = null;
    showScreen('export');
    var ef = $('#export-from');
    var et = $('#export-to');
    if (ef) ef.value = bounds.from;
    if (et) et.value = bounds.to;
    renderExport();
  }

  function renderStatementSummary(report) {
    var box = $('#doc-summary');
    box.textContent = '';

    var p = report.pnl;

    function cell(label, value, className) {
      var node = el('div', 'sum-cell' + (className ? ' ' + className : ''));
      node.appendChild(el('span', 'sum-label', label));
      node.appendChild(el('span', 'sum-value', value));
      return node;
    }

    box.appendChild(cell('Revenue', formatMoney(p.revenue.total), 'is-in'));
    box.appendChild(cell('Costs', formatMoney(p.costs.total), 'is-out'));
    box.appendChild(cell('Net P&L', formatMoney(p.net),
      'is-highlight' + (p.net < 0 ? ' is-loss' : '')));

    box.appendChild(cell('Days worked', String(report.daysWorked)));
    box.appendChild(cell('Average per day', formatMoney(report.avgNetPerWorkedDay)));
    box.appendChild(cell('Records', String(p.count)));

    // quantities, when any were recorded this month
    var t = report.totals;
    if (t.huskSellQty) box.appendChild(cell('Husk sold', C.formatQuantity(t.huskSellQty) + ' kg'));
    if (t.huskBuyQty) box.appendChild(cell('Husk bought', C.formatQuantity(t.huskBuyQty) + ' kg'));
    if (t.oilcakeSellQty) box.appendChild(cell('Oil cake sold', C.formatQuantity(t.oilcakeSellQty) + ' kg'));
  }

  /**
   * Build one <td> carrying a short label for the mobile card layout.
   * opts.dashWhenZero marks the cell so it can be hidden on a phone, where
   * a row of "–" placeholders is just noise. Totals cells pass nothing, so a
   * zero total still prints as 0.00 the way an accountant expects.
   */
  function numCell(label, paise, opts) {
    opts = opts || {};
    var zero = paise === 0;
    var cls = 'num' + (opts.dashWhenZero && zero ? ' is-none' : '');
    var td = el('td', cls,
      zero && opts.dashWhenZero ? '\u2013' : formatMoney(paise, { withSymbol: false }));

    // append the quantity when there is one, e.g. "15,625.00 · 1,250 kg"
    if (opts.qtyKg) {
      td.appendChild(el('span', 'qty-tag', C.formatQuantity(opts.qtyKg) + ' kg'));
    }

    td.setAttribute('data-label', label);
    return td;
  }

  function renderStatementTable(report) {
    var body = $('#doc-days');
    var foot = $('#doc-totals');
    body.textContent = '';
    foot.textContent = '';

    // Column order puts NET first among the numbers: on a narrow phone it is
    // the one figure that must never be pushed out of view.
    var COLS = 7;

    if (report.isEmpty) {
      var tr = el('tr');
      var td = el('td', 'doc-empty', 'No records for ' + report.label + '.');
      td.colSpan = COLS;
      tr.appendChild(td);
      body.appendChild(tr);
    } else {
      report.days.forEach(function (day) {
        var row = el('tr', 'doc-row-action');
        row.tabIndex = 0;
        row.setAttribute('role', 'button');
        row.setAttribute('title',
          'Open everything recorded on ' + C.reportDateLabel(day.date));
        row.addEventListener('click', function () { openStatementDay(day.date); });
        row.addEventListener('keydown', function (evt) {
          if (evt.key === 'Enter' || evt.key === ' ') {
            evt.preventDefault();
            openStatementDay(day.date);
          }
        });
        if (day.net === 0) row.className = 'is-quiet doc-row-action';

        var dateCell = el('td', 'col-date', shortDate(day.date));
        dateCell.setAttribute('data-label', 'Date');
        row.appendChild(dateCell);

        var netCell = el('td', 'num col-net' + (day.net < 0 ? ' is-loss' : ''),
          formatMoney(day.net));
        netCell.setAttribute('data-label', 'Net');
        row.appendChild(netCell);

        var dash = { dashWhenZero: true };
        row.appendChild(numCell('Sales', day.sale, dash));
        row.appendChild(numCell('Husk sold', day.huskSell,
          { dashWhenZero: true, qtyKg: day.huskSellQty }));
        row.appendChild(numCell('Oil cake', day.oilcakeSell,
          { dashWhenZero: true, qtyKg: day.oilcakeSellQty }));
        row.appendChild(numCell('Husk bought', day.huskBuy,
          { dashWhenZero: true, qtyKg: day.huskBuyQty }));
        row.appendChild(numCell('Expenses', day.expense, dash));

        body.appendChild(row);
      });
    }

    // Totals row
    var p = report.pnl;
    var ttr = el('tr', 'row-total');

    var totalLabel = el('td', 'col-date', 'TOTAL');
    totalLabel.setAttribute('data-label', '');
    ttr.appendChild(totalLabel);

    var totalNet = el('td', 'num col-net' + (p.net < 0 ? ' net-negative' : ''),
      formatMoney(p.net));
    totalNet.setAttribute('data-label', 'Net');
    ttr.appendChild(totalNet);

    ttr.appendChild(numCell('Sales', p.revenue.sale));
    ttr.appendChild(numCell('Husk sold', p.revenue.huskSell, { qtyKg: report.totals.huskSellQty }));
    ttr.appendChild(numCell('Oil cake', p.revenue.oilcakeSell, { qtyKg: report.totals.oilcakeSellQty }));
    ttr.appendChild(numCell('Husk bought', p.costs.huskBuy, { qtyKg: report.totals.huskBuyQty }));
    ttr.appendChild(numCell('Expenses', p.costs.expense));

    foot.appendChild(ttr);
  }

  function renderStatementBreakdown(report) {
    var box = $('#doc-breakdown');
    box.textContent = '';

    var byType = report.pnl.costs.byExpenseType;

    // Standard kinds first, in their fixed order, then any custom names the
    // user typed - those must never be dropped from the printed statement.
    var present = C.EXPENSE_TYPES.filter(function (t) {
      return byType[t] && byType[t] > 0;
    });
    Object.keys(byType).forEach(function (name) {
      if (C.EXPENSE_TYPES.indexOf(name) > -1) return;
      if (!byType[name] || byType[name] <= 0) return;
      present.push(name);
    });
    if (!present.length) return;

    box.appendChild(el('h4', null, 'Expenses by kind'));
    var list = el('ul');
    present.forEach(function (t) {
      var li = el('li');
      li.appendChild(el('span', null, t));
      li.appendChild(el('b', null, formatMoney(byType[t])));
      list.appendChild(li);
    });
    box.appendChild(list);
  }

  function exportMonthCsv() {
    var key = state.statementMonth || initialMonthKey();
    var report = C.monthlyReport(state.entries, key);
    if (report.isEmpty) {
      toast('No records in ' + report.label, true);
      return;
    }
    download('madhina-rice-mill_statement_' + key + '.csv',
      '\uFEFF' + C.monthlyReportCsv(report), 'text/csv;charset=utf-8');
    toast('Statement downloaded');
  }

  function printStatement() {
    // Render first so what prints is always what is on screen.
    renderStatement();
    window.print();
  }

  /* ================================================================ *
   * Render: entry list
   * ================================================================ */

  /* ================================================================ *
   * Render: the monthly ledger (screen 1)
   *
   * One block per day, newest day first, with that day's own totals - the
   * shape people already know from money apps. The ledger is scoped to a
   * MONTH the user picks, and the month switcher always covers every month
   * that has data plus the current one, so no record can be out of reach.
   * ================================================================ */

  function renderLedger() {
    var host = $('#entry-months');
    host.textContent = '';

    var all = state.entries;
    // newest first, always - two entries saved in the same millisecond used
    // to come out in insertion order, which showed the older one on top
    var matches = C.sortNewestFirst(filterEntries(all, state.search, state.filter));

    // headline counts - the whole point is that the user can SEE the total
    $('#ledger-count').textContent =
      all.length + (all.length === 1 ? ' record' : ' records') + ' in total';

    var narrowed = matches.length !== all.length;
    $('#ledger-sum').textContent = narrowed
      ? matches.length + ' shown'
      : '';

    if (!all.length) {
      $('#ledger-sub').textContent = 'Nothing recorded yet.';
      host.appendChild(el('p', 'list-empty', 'No records yet. Tap + to add the first one.'));
      $('#btn-load-more').hidden = true;
      return;
    }

    if (!matches.length) {
      $('#ledger-sub').textContent = 'No record matches that search.';
      host.appendChild(el('p', 'list-empty', 'No records match. Try a different word or filter.'));
      $('#btn-load-more').hidden = true;
      return;
    }

    // group into months, newest first
    var groups = [];
    var byMonth = {};
    matches.forEach(function (entry) {
      var key = C.monthKeyOf(entry.date);
      if (!byMonth[key]) {
        byMonth[key] = { key: key, label: C.monthLabelLong(key), entries: [] };
        groups.push(byMonth[key]);
      }
      byMonth[key].entries.push(entry);
    });

    var thisMonthKey = C.monthKeyOf(C.todayIso());
    var shownMonths = narrowed ? groups.length : Math.min(state.visibleMonths, groups.length);
    var monthsAvailable = groups.length;

    $('#ledger-sub').textContent = narrowed
      ? 'Found in ' + groups.length + (groups.length === 1 ? ' month' : ' months')
      : 'Across ' + monthsAvailable + (monthsAvailable === 1 ? ' month' : ' months') +
        ' - newest first';

    groups.slice(0, shownMonths).forEach(function (group) {
      var head = el('div', 'month-head');
      head.appendChild(el('span', 'month-head-label', group.label));

      var count = el('span', 'month-head-count',
        group.entries.length + (group.entries.length === 1 ? ' entry' : ' entries'));
      head.appendChild(count);

      var sum = C.computePnl(group.entries);
      head.appendChild(el('span', 'month-head-net' + (sum.net < 0 ? ' is-loss' : ''),
        formatMoney(sum.net, { showPlus: true })));

      if (group.key === thisMonthKey) head.appendChild(el('span', 'month-head-tag', 'current'));
      host.appendChild(head);

      // Split the month into days. The day header is the tap target that
      // opens that day's full report, so a person can see one day in depth
      // without losing the month's overview.
      var byDate = {};
      var days = [];
      group.entries.forEach(function (entry) {
        if (!byDate[entry.date]) {
          byDate[entry.date] = { date: entry.date, entries: [] };
          days.push(byDate[entry.date]);
        }
        byDate[entry.date].entries.push(entry);
      });

      days.forEach(function (day) {
        day.pnl = C.computePnl(day.entries);
        host.appendChild(buildDayBlock(day, group.key));
      });
    });

    // progressive disclosure: nothing is hidden, but the page stays fast
    var remaining = monthsAvailable - shownMonths;
    var more = $('#btn-load-more');
    more.hidden = remaining <= 0;
    if (remaining > 0) {
      more.textContent = 'Show older records (' + remaining +
        (remaining === 1 ? ' more month' : ' more months') + ')';
    }
  }

  /**
   * Apply the search box and the quick filters to the full history.
   * Matching is deliberately generous - a parent typing "diesel" or "400"
   * should hit, without knowing where either is stored.
   */
  function filterEntries(entries, query, filter) {
    var q = String(query || '').trim().toLowerCase();

    return entries.filter(function (e) {
      var cat = C.CATEGORY[e.type];
      if (!cat) return false;

      if (filter === 'in' && cat.kind !== 'revenue') return false;
      if (filter === 'out' && cat.kind !== 'cost') return false;
      if (filter === 'expense' && e.type !== 'expense') return false;
      if (!q) return true;

      var haystack = [
        cat.short,
        cat.label,
        e.expenseType || '',
        e.note || '',
        e.date,
        C.formatPaise(e.paise),
        String(Math.round(e.paise / 100)),
        typeof e.qtyKg === 'number' ? C.formatQuantity(e.qtyKg) : ''
      ].join(' ').toLowerCase();

      return haystack.indexOf(q) !== -1;
    });
  }

  /**
   * One day inside a month: a tappable header carrying the date, that day's
   * money in / out / net, and its records beneath.
   *
   * The header opens the day detail sheet - the full breakdown for that day -
   * so a single day can be inspected without losing the month around it.
   */
  function buildDayBlock(day, monthKey) {
    var wrap = el('section', 'day-group');

    var head = el('button', 'day-head');
    head.type = 'button';
    head.setAttribute('aria-label',
      'Open the full report for ' + C.reportDateLabel(day.date));

    var parts = C.dateParts(day.date);
    var dateBox = el('div', 'day-date');
    dateBox.appendChild(el('span', 'day-num', String(parts.day)));
    var dow = el('span', 'day-dow', parts.dowShort);
    if (day.date === C.todayIso()) dow.classList.add('is-today');
    dateBox.appendChild(dow);
    head.appendChild(dateBox);

    head.appendChild(el('span', 'day-in',
      day.pnl.revenue.total ? formatMoney(day.pnl.revenue.total) : '\u2014'));
    head.appendChild(el('span', 'day-out',
      day.pnl.costs.total ? formatMoney(day.pnl.costs.total) : '\u2014'));
    head.appendChild(el('span', 'day-net' + (day.pnl.net < 0 ? ' is-loss' : ''),
      formatMoney(day.pnl.net, { showPlus: true })));

    var chev = el('span', 'day-chev', '\u203A');
    chev.setAttribute('aria-hidden', 'true');
    head.appendChild(chev);

    head.addEventListener('click', function () { openDay(day.date, monthKey); });
    addRippleTo(head);
    wrap.appendChild(head);

    var list = el('ul', 'entry-list');
    var LIMIT = 12;
    day.entries.slice(0, LIMIT).forEach(function (entry, index) {
      list.appendChild(buildEntryRow(entry, index, monthKey));
    });

    if (day.entries.length > LIMIT) {
      var li = el('li');
      var more = el('button', 'entry-more',
        '+ ' + (day.entries.length - LIMIT) + ' more \u00B7 open the day');
      more.type = 'button';
      more.addEventListener('click', function () { openDay(day.date, monthKey); });
      li.appendChild(more);
      list.appendChild(li);
    }

    wrap.appendChild(list);
    return wrap;
  }

  /** One tappable record row. */
  function buildEntryRow(entry, index, monthKey) {
    var cat = C.CATEGORY[entry.type];
    var isRevenue = cat.kind === 'revenue';

    var li = el('li');
    var btn = el('button', 'entry ' + (isRevenue ? 'is-revenue' : 'is-cost'));
    btn.type = 'button';
    btn.style.animationDelay = Math.min(index * 18, 220) + 'ms';

    var icon = el('span', 'entry-icon', cat.icon);
    icon.setAttribute('aria-hidden', 'true');

    var main = el('span', 'entry-main');
    var name = entry.type === 'expense'
      ? (entry.expenseType || 'Other')
      : cat.short;
    main.appendChild(el('span', 'entry-name', name));

    var metaBits = [];
    // the day, unless the month heading already says it is today
    var rel = relativeDayLabel(entry.date);
    if (rel) {
      metaBits.push(rel);
    } else {
      metaBits.push(C.reportDateLabel(entry.date));
    }

    // quantity x rate, so the mill can see how the figure was reached
    if (typeof entry.qtyKg === 'number') {
      var qtyText = C.formatQuantity(entry.qtyKg) + ' kg';
      if (typeof entry.ratePaise === 'number') {
        qtyText += ' \u00D7 ' + C.formatRate(entry.ratePaise) + '/kg';
      }
      metaBits.push(qtyText);
    }
    if (entry.note) metaBits.push(entry.note);

    // the category doubles as the row's label: Expenses read by their kind
    if (entry.type !== 'expense') metaBits.push(cat.short);
    if (metaBits.length) main.appendChild(el('span', 'entry-meta', metaBits.join(' \u00B7 ')));
    else main.appendChild(el('span', 'entry-meta', entry.type === 'expense' ? 'Expense' : ''));

    var amount = el('span', 'entry-amount',
      (isRevenue ? '+ ' : '\u2212 ') + formatMoney(entry.paise));

    btn.appendChild(icon);
    btn.appendChild(main);
    btn.appendChild(amount);
    btn.addEventListener('click', function () { openModal(null, entry.id); });
    addRippleTo(btn);

    li.appendChild(btn);
    return li;
  }

  /* ================================================================ *
   * Render: Stats (screen 2)
   * ================================================================ */

  function renderStats() {
    var keys = C.monthKeysUpTo(state.entries, C.todayIso());
    if (!state.statsMonth || keys.indexOf(state.statsMonth) === -1) {
      state.statsMonth = keys[0];
    }

    var ledger = C.monthLedger(state.entries, state.statsMonth);
    $('#stats-month').textContent = ledger.label;
    fillMonthSelect('#stats-month-select', keys, state.statsMonth);

    $('#btn-stats-next').disabled = state.statsMonth >= keys[0];
    $('#btn-stats-prev').disabled = state.statsMonth <= keys[keys.length - 1];

    // split tabs reflect the chosen side
    Array.prototype.forEach.call(document.querySelectorAll('.split-tab'), function (tab) {
      var on = tab.getAttribute('data-split') === state.statsSide;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    renderDonut(ledger);
    renderStatsCompare();
    renderChart(ledger.entries, { from: ledger.from, to: ledger.to });
    renderBestDays(ledger);
    renderTrend();
  }

  /**
   * This month against last month: money in, money out and net, each
   * with the previous month beside it and an arrow for the direction.
   * Spending more is red even though the arrow points up - an increase
   * in costs is not good news.
   */
  function renderStatsCompare() {
    var host = $('#stats-compare');
    if (!host) return;
    host.textContent = '';

    var key = state.statsMonth;
    var prevKey = C.shiftMonthKey(key, -1);
    var cur = C.monthLedger(state.entries, key);
    var prev = C.monthLedger(state.entries, prevKey);

    $('#compare-hint').textContent = prev.isEmpty
      ? C.monthLabelLong(key) + ' has nothing to compare with - ' +
        C.monthLabelLong(prevKey) + ' has no records.'
      : C.monthLabelLong(key) + ' compared with ' + C.monthLabelLong(prevKey) + '.';

    var pill = $('#compare-pill');
    if (prev.isEmpty) {
      pill.textContent = 'no last month';
      pill.className = 'pill';
    }

    function row(label, curPaise, prevPaise, upIsGood) {
      var delta = curPaise - prevPaise;
      var same = delta === 0;
      var pct = prevPaise !== 0 ? (delta / Math.abs(prevPaise)) * 100 : null;
      var good = same ? null : (delta > 0 ? upIsGood : !upIsGood);

      var wrap = el('div', 'compare-row');
      wrap.appendChild(el('span', 'compare-label', label));

      var now = el('span', 'compare-now' + (same ? '' :
        (good ? ' is-good' : ' is-bad')), formatMoney(curPaise));
      wrap.appendChild(now);

      var was = el('span', 'compare-was',
        'was ' + formatMoney(prevPaise));
      wrap.appendChild(was);

      var move = el('span', 'compare-move' + (same ? '' : (good ? ' is-good' : ' is-bad')));
      if (prevPaise === 0) {
        move.textContent = '\u2014';
      } else if (same) {
        move.textContent = 'no change';
      } else {
        move.textContent = (delta > 0 ? '\u25B2 ' : '\u25BC ') +
          Math.abs(pct).toFixed(1) + '%';
      }
      wrap.appendChild(move);
      return wrap;
    }

    if (!prev.isEmpty) {
      host.appendChild(row('Money in', cur.pnl.revenue.total,
        prev.pnl.revenue.total, true));
      host.appendChild(row('Money out', cur.pnl.costs.total,
        prev.pnl.costs.total, false));
      host.appendChild(row('Net', cur.pnl.net, prev.pnl.net, true));

      var netDelta = cur.pnl.net - prev.pnl.net;
      var reading;
      if (netDelta === 0) {
        reading = 'The net is the same as last month.';
      } else if (prev.pnl.net === 0) {
        reading = 'Last month ended at zero, so there is no percentage to give.';
      } else {
        var netPct = Math.abs((netDelta / Math.abs(prev.pnl.net)) * 100).toFixed(1);
        reading = 'The net is ' + netPct + '% ' + (netDelta > 0 ? 'higher' : 'lower') +
          ' than last month.';
      }
      host.appendChild(el('p', 'compare-note', reading));

      if (pill) {
        pill.textContent = netDelta > 0 ? 'up' : (netDelta < 0 ? 'down' : 'same');
        pill.className = 'pill' + (netDelta > 0 ? '' : (netDelta < 0 ? ' is-warning' : ''));
      }
    }
  }

  /**
   * Six months of net profit as bars - the direction of the business at
   * a glance, no chart library, no canvas. Anchored on the month being
   * viewed, so stepping back in time steps the trend with it.
   */
  function renderTrend() {
    var host = $('#trend-chart');
    if (!host) return;
    host.textContent = '';

    var keys = [];
    for (var i = 5; i >= 0; i--) keys.push(C.shiftMonthKey(state.statsMonth, -i));

    var months = keys.map(function (k) {
      var rep = C.monthlyReport(state.entries, k);
      return {
        key: k,
        label: C.monthLabelLong(k).slice(0, 3),
        longLabel: C.monthLabelLong(k),
        net: rep.pnl.net,
        isEmpty: rep.isEmpty
      };
    });

    var peak = 1;
    months.forEach(function (m) { peak = Math.max(peak, Math.abs(m.net)); });

    months.forEach(function (m) {
      var col = el('div', 'trend-col' + (m.key === state.statsMonth ? ' is-current' : ''));
      var track = el('div', 'trend-track');
      var bar = el('div', 'trend-bar' + (m.net < 0 ? ' is-loss' : (m.isEmpty ? ' is-empty' : '')));
      bar.style.height = Math.max(m.isEmpty ? 3 : 6,
        Math.round((Math.abs(m.net) / peak) * 100)) + '%';
      bar.title = m.longLabel + ': ' + formatMoney(m.net, { showPlus: true });
      track.appendChild(bar);
      col.appendChild(track);
      col.appendChild(el('span', 'trend-month', m.label));
      host.appendChild(col);
    });

    var total = months.reduce(function (a, m) { return a + m.net; }, 0);
    var best = months.reduce(function (a, m) { return m.net > a.net ? m : a; }, months[0]);
    var line = '6-month total ' + formatMoney(total, { showPlus: true });
    if (!best.isEmpty) {
      line += ' \u00B7 best month ' + best.longLabel + ' ' +
        formatMoney(best.net, { showPlus: true });
    }
    $('#trend-note').textContent = line;
  }

  var DONUT_COLORS = ['#e05a4e', '#f0913a', '#efc93d', '#8fbf4d', '#4bb3a5',
                      '#4a90d9', '#9b7ede', '#d97ec4'];

  /** A conic-gradient donut with a legend - no chart library, no canvas. */
  function renderDonut(ledger) {
    var donut = $('#donut');
    var legend = $('#donut-legend');
    var empty = $('#donut-empty');
    donut.textContent = '';
    legend.textContent = '';

    var split = C.categorySplit(ledger.entries, state.statsSide);

    if (!split.rows.length) {
      donut.style.background = 'var(--line)';
      empty.hidden = false;
      empty.textContent = state.statsSide === 'costs'
        ? 'No money went out in ' + ledger.label + '.'
        : 'No money came in in ' + ledger.label + '.';
      return;
    }
    empty.hidden = true;

    // build the ring; a single slice just gets a solid ring
    var stops = [];
    var acc = 0;
    split.rows.forEach(function (row, i) {
      var color = DONUT_COLORS[i % DONUT_COLORS.length];
      row.color = color;
      var from = acc;
      acc = Math.min(100, acc + row.pct);
      stops.push(color + ' ' + from.toFixed(2) + '% ' + acc.toFixed(2) + '%');
    });
    donut.style.background = 'conic-gradient(' + stops.join(', ') + ')';

    // centre figure
    var centre = el('div', 'donut-centre');
    centre.appendChild(el('span', 'donut-centre-label',
      state.statsSide === 'costs' ? 'Total out' : 'Total in'));
    centre.appendChild(el('span', 'donut-centre-value', formatMoney(split.total)));
    donut.appendChild(centre);

    split.rows.forEach(function (row) {
      var li = el('li', 'legend-row');

      var chip = el('span', 'legend-pct', Math.round(row.pct) + '%');
      chip.style.background = row.color;
      li.appendChild(chip);

      var icon = el('span', 'legend-icon', row.icon);
      icon.setAttribute('aria-hidden', 'true');
      li.appendChild(icon);

      li.appendChild(el('span', 'legend-name', row.label));
      li.appendChild(el('span', 'legend-amount', formatMoney(row.paise)));
      legend.appendChild(li);
    });
  }

  function renderBestDays(ledger) {
    var host = $('#best-days');
    host.textContent = '';

    var days = ledger.days.slice().sort(function (a, b) { return b.pnl.net - a.pnl.net; });

    $('#stats-days-pill').textContent =
      days.length + (days.length === 1 ? ' day' : ' days');

    if (!days.length) {
      host.appendChild(el('li', 'list-empty', 'No days recorded this month.'));
      return;
    }

    function row(label, day) {
      var li = el('li', 'best-row');
      li.appendChild(el('span', 'best-label', label));
      li.appendChild(el('span', 'best-date', prettyDate(day.date)));
      li.appendChild(el('span', 'best-net' + (day.pnl.net < 0 ? ' is-loss' : ''),
        formatMoney(day.pnl.net, { showPlus: true })));
      return li;
    }

    host.appendChild(row('Best day', days[0]));
    if (days.length > 1) host.appendChild(row('Quietest day', days[days.length - 1]));

    var totalNet = ledger.pnl.net;
    var avg = Math.round(totalNet / days.length);
    var avgLi = el('li', 'best-row');
    avgLi.appendChild(el('span', 'best-label', 'Average per day'));
    avgLi.appendChild(el('span', 'best-date', days.length + ' days'));
    avgLi.appendChild(el('span', 'best-net', formatMoney(avg, { showPlus: true })));
    host.appendChild(avgLi);
  }

  /** Fill a <select> of months and mark the current one. */
  function fillMonthSelect(selector, keys, current) {
    var sel = $(selector);
    if (!sel) return;
    sel.textContent = '';
    keys.forEach(function (key) {
      var opt = document.createElement('option');
      opt.value = key;
      opt.textContent = C.monthLabelLong(key);
      if (key === current) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  /* ================================================================ *
   * Full refresh
   * ================================================================ */

  function refresh() {
    renderToday();
    renderReport();
    renderLedger();
    renderStats();
    renderLines();
    // the share screen keeps its own dates; seed them from this month once
    if (!state.exportFrom) {
      // default to this month up to today, which is what people share
      var b = C.monthBounds(C.todayIso());
      state.exportFrom = b.from;
      state.exportTo = C.todayIso();
      var ef = $('#export-from');
      var et = $('#export-to');
      if (ef) ef.value = state.exportFrom;
      if (et) et.value = state.exportTo;
    }
    renderExport();
    // custom expense names are derived from the data, so rebuild the chips
    buildExpenseChips();
    // Keep the statement month valid: if its records were all deleted,
    // fall back to the newest month that still has data.
    if (!state.statementMonth) state.statementMonth = initialMonthKey();
    renderStatement();
    // the backup reminder is data-dependent: re-check on every change
    maybeShowBackupNag();
  }

  /* ================================================================ *
   * Add / edit modal
   * ================================================================ */

  function buildTypeGrid() {
    var grid = $('#type-grid');
    grid.textContent = '';

    C.CATEGORY_ORDER.forEach(function (key) {
      var cat = C.CATEGORY[key];
      var btn = el('button', 'type-btn');
      btn.type = 'button';
      btn.setAttribute('data-type', key);

      var icon = el('span', 'type-icon', cat.icon);
      icon.setAttribute('aria-hidden', 'true');

      btn.appendChild(icon);
      btn.appendChild(el('span', null, cat.short));
      btn.addEventListener('click', function () {
        state.draftType = key;
        syncTypeSelection();
      });

      grid.appendChild(btn);
    });
  }

  function syncTypeSelection() {
    $$('#type-grid .type-btn').forEach(function (btn) {
      var selected = btn.getAttribute('data-type') === state.draftType;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });

    var showExpense = state.draftType === 'expense';
    $('#expense-type-fieldset').hidden = !showExpense;

    syncMeasureFields();
  }

  /**
   * Show quantity (and rate) only for the types that use them, and decide
   * whether the amount is typed by hand or computed from qty x rate.
   */
  function syncMeasureFields() {
    var measure = C.measureFor(state.draftType);
    var box = $('#measure-fields');
    var amountInput = $('#input-amount');
    var amountLabel = $('#amount-label');
    var hint = $('#amount-hint');

    if (!measure) {
      box.hidden = true;
      amountInput.readOnly = false;
      amountInput.classList.remove('is-computed');
      amountLabel.textContent = 'Amount';
      hint.hidden = true;
      return;
    }

    box.hidden = false;
    $('#qty-unit').textContent = measure.unit;
    $('#rate-field').hidden = !measure.rate;

    if (measure.rate) {
      // husk: amount is derived, so the field is read-only to avoid
      // the total disagreeing with qty x rate
      amountLabel.textContent = 'Amount (calculated)';
      amountInput.readOnly = true;
      amountInput.classList.add('is-computed');
      hint.hidden = false;
      hint.textContent = 'Quantity × Rate';
    } else {
      // oil cake: quantity is recorded but the money is entered directly
      amountLabel.textContent = 'Amount';
      amountInput.readOnly = false;
      amountInput.classList.remove('is-computed');
      hint.hidden = true;
    }

    recalculateAmount();
  }

  /** Fill the amount from quantity x rate for the types that support it. */
  function recalculateAmount() {
    var measure = C.measureFor(state.draftType);
    if (!measure || !measure.rate) return;

    var qty = C.parseQuantity($('#input-qty').value);
    var rate = C.parseRatePaise($('#input-rate').value);

    if (qty === null || rate === null || qty <= 0) {
      $('#input-amount').value = '';
      return;
    }

    var paise = C.amountFromQtyRate(qty, rate);
    $('#input-amount').value = paise === null ? '' : (paise / 100).toFixed(2);
    clearAmountError();
  }

  /** Extra names the user has invented, newest first, deduped. */
  function customExpenseNames() {
    var seen = {};
    var out = [];
    // newest first so a just-added name is a single tap next time
    for (var i = state.entries.length - 1; i >= 0; i--) {
      var e = state.entries[i];
      if (e.type !== 'expense') continue;
      var name = C.sanitizeExpenseLabel(e.expenseType);
      if (!name) continue;
      if (C.EXPENSE_TYPES.indexOf(name) > -1) continue; // already a standard chip
      if (seen[name]) continue;
      seen[name] = true;
      out.push(name);
    }
    return out;
  }

  function buildExpenseChips() {
    var row = $('#expense-types');
    row.textContent = '';

    C.EXPENSE_TYPES.forEach(function (type) {
      var chip = el('button', 'chip', type);
      chip.type = 'button';
      chip.setAttribute('data-expense-type', type);
      chip.setAttribute('role', 'radio');
      chip.addEventListener('click', function () {
        state.draftExpenseType = type;
        syncExpenseSelection();
      });
      row.appendChild(chip);
    });

    // Any custom names already used, so they can be re-picked in one tap.
    customExpenseNames().forEach(function (name) {
      var chip = el('button', 'chip chip-custom', name);
      chip.type = 'button';
      chip.setAttribute('data-expense-type', name);
      chip.setAttribute('role', 'radio');
      chip.title = 'Your own expense name';
      chip.addEventListener('click', function () {
        state.draftExpenseType = name;
        syncExpenseSelection();
      });
      row.appendChild(chip);
    });

    syncExpenseSelection();
  }

  function syncExpenseSelection() {
    var isOther = state.draftExpenseType === C.CUSTOM_EXPENSE_TYPE;

    $$('#expense-types .chip').forEach(function (chip) {
      var selected = chip.getAttribute('data-expense-type') === state.draftExpenseType;
      chip.classList.toggle('is-selected', selected);
      chip.setAttribute('aria-checked', selected ? 'true' : 'false');
    });

    // "Other" reveals a free-text name. A previously typed name is kept so
    // toggling between chips does not lose it.
    var wrap = $('#custom-name-wrap');
    if (wrap) {
      wrap.hidden = !isOther;
      if (isOther) {
        var input = $('#input-custom-name');
        if (input && !input.value) input.value = state.draftCustomName || '';
      }
    }
  }

  function openModal(type, entryId) {
    state.editingId = entryId || null;

    var amountInput = $('#input-amount');
    var dateInput = $('#input-date');
    var noteInput = $('#input-note');

    amountInput.value = '';
    noteInput.value = '';
    $('#input-qty').value = '';
    $('#input-rate').value = '';
    $('#input-custom-name').value = '';
    state.draftCustomName = '';
    clearAmountError();
    clearMeasureErrors();

    if (entryId) {
      var entry = state.entries.filter(function (e) { return e.id === entryId; })[0];
      if (!entry) { closeModal(); return; }

      state.draftType = entry.type;
      state.draftExpenseType = entry.expenseType || 'Electricity';

      amountInput.value = (entry.paise / 100).toFixed(2);
      dateInput.value = entry.date;
      noteInput.value = entry.note || '';

      if (typeof entry.qtyKg === 'number' && isFinite(entry.qtyKg)) {
        $('#input-qty').value = C.formatQuantity(entry.qtyKg);
      }
      if (typeof entry.ratePaise === 'number' && isFinite(entry.ratePaise)) {
        $('#input-rate').value = (entry.ratePaise / 100).toFixed(2);
      }
      // a custom expense name must be restored into the text box
      if (entry.type === 'expense' &&
          C.EXPENSE_TYPES.indexOf(entry.expenseType) === -1) {
        state.draftCustomName = entry.expenseType;
        $('#input-custom-name').value = entry.expenseType;
      }

      $('#modal-title').textContent = 'Edit record';
      $('#btn-delete').hidden = false;
      $('#btn-save').textContent = 'Update';
    } else {
      state.draftType = type || 'sale';
      if (state.draftType === 'expense') state.draftExpenseType = 'Electricity';

      dateInput.value = C.todayIso();
      $('#modal-title').textContent = 'Add record';
      $('#btn-delete').hidden = true;
      $('#btn-save').textContent = 'Save';
    }

    syncTypeSelection();
    syncExpenseSelection();

    var modal = $('#modal');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';

    // focus after the sheet slides in, but not on touch (avoids the
    // keyboard covering the sheet on small phones)
    setTimeout(function () {
      var wide = typeof window.matchMedia === 'function'
        ? window.matchMedia('(min-width: 560px)').matches
        : window.innerWidth >= 560;
      if (wide) amountInput.focus();
    }, 320);
  }

  function closeModal() {
    $('#modal').hidden = true;
    document.body.style.overflow = '';
    state.editingId = null;
  }

  function clearAmountError() {
    $('#amount-error').textContent = '';
    $('.amount-wrap').classList.remove('is-invalid');
  }

  function clearMeasureErrors() {
    ['#qty-error', '#rate-error'].forEach(function (sel) {
      var node = $(sel);
      if (node) node.textContent = '';
    });
    $$('.suffix-wrap.is-invalid').forEach(function (n) {
      n.classList.remove('is-invalid');
    });
  }

  function showAmountError(message) {
    $('#amount-error').textContent = message;
    var wrap = $('.amount-wrap');
    wrap.classList.remove('is-invalid');
    // restart the shake animation
    void wrap.offsetWidth;
    wrap.classList.add('is-invalid');
    $('#input-amount').focus();
  }

  function handleSubmit(evt) {
    evt.preventDefault();

    var paise = null;

    var date = $('#input-date').value;
    if (!C.isValidIso(date)) {
      toast('Please choose a valid date', true);
      return;
    }

    // --- quantity / rate first (only for the types that use them) ---
    // These must be validated BEFORE the amount: for husk the amount field
    // is read-only and derived from them, so complaining about it first
    // would point the user at a field they cannot type in.
    var measure = C.measureFor(state.draftType);
    var qtyKg;
    var ratePaise;

    clearMeasureErrors();

    if (measure) {
      qtyKg = C.parseQuantity($('#input-qty').value);
      if (qtyKg === null || qtyKg <= 0) {
        $('#qty-error').textContent = $('#input-qty').value.trim() === ''
          ? 'Enter the quantity'
          : 'Use numbers only, e.g. 1250 or 1250.5';
        $('#input-qty').closest('.suffix-wrap').classList.add('is-invalid');
        $('#input-qty').focus();
        return;
      }

      if (measure.rate) {
        ratePaise = C.parseRatePaise($('#input-rate').value);
        if (ratePaise === null || ratePaise <= 0) {
          $('#rate-error').textContent = $('#input-rate').value.trim() === ''
            ? 'Enter the rate per kg'
            : 'Use numbers only, e.g. 12.50';
          $('#input-rate').closest('.suffix-wrap').classList.add('is-invalid');
          $('#input-rate').focus();
          return;
        }

        // The amount is always qty x rate - never trust a stale field value.
        var computed = C.amountFromQtyRate(qtyKg, ratePaise);
        if (computed === null || computed <= 0) {
          showAmountError('Quantity and rate give an amount of zero');
          return;
        }
        paise = computed;
      }
    }

    // --- amount, for everything not derived from a rate ---
    if (paise === null) {
      var rawAmount = $('#input-amount').value;
      paise = C.parseAmountToPaise(rawAmount);

      if (paise === null) {
        showAmountError(rawAmount.trim() === ''
          ? 'Enter an amount'
          : 'Use numbers only, e.g. 1250 or 1250.50');
        return;
      }
      if (paise <= 0) {
        showAmountError('Amount must be more than zero');
        return;
      }
      if (paise > 100000000 * 100) { // ₹10 crore sanity ceiling
        showAmountError('That amount looks too large');
        return;
      }
    }

    // --- custom expense name ---
    var expenseType = null;
    if (state.draftType === 'expense') {
      if (state.draftExpenseType === C.CUSTOM_EXPENSE_TYPE) {
        var typed = C.sanitizeExpenseLabel($('#input-custom-name').value);
        if (!typed) {
          toast('Type a name for this expense, or pick another kind', true);
          $('#input-custom-name').focus();
          return;
        }
        expenseType = typed;
      } else {
        expenseType = state.draftExpenseType;
      }
    }

    var note = $('#input-note').value.trim().slice(0, 120);

    if (state.editingId) {
      var target = state.entries.filter(function (e) {
        return e.id === state.editingId;
      })[0];
      if (target) {
        target.type = state.draftType;
        target.paise = paise;
        target.date = date;
        target.note = note || undefined;
        if (state.draftType === 'expense') {
          target.expenseType = expenseType;
        } else {
          delete target.expenseType;
        }
        setMeasureFields(target, qtyKg, ratePaise);
      }
      saveEntries();
      toast('Record updated');
    } else {
      var entry = {
        id: makeId(),
        date: date,
        type: state.draftType,
        paise: paise,
        createdAt: Date.now()
      };
      if (state.draftType === 'expense') {
        entry.expenseType = expenseType;
      }
      setMeasureFields(entry, qtyKg, ratePaise);
      if (note) entry.note = note;

      state.entries.push(entry);
      saveEntries();
      toast(C.CATEGORY[state.draftType].short + ' saved');
    }

    closeModal();
    // refresh first, then point the month screens at what was just saved, so
    // the ledger is built for the right month in one pass
    refresh();
    revealDate(date);
    refresh();
    bumpToday();

    if (!state.storageOk) {
      toast('Saved for now, but this device could not store it', true);
    }
  }

  /**
   * Make sure a record on `date` is actually visible after saving.
   *
   * Saving a backdated entry used to leave the report period unchanged, so
   * the new record did not appear anywhere and looked lost. If the date falls
   * outside the current period, widen the period to cover it.
   */
  function revealDate(date) {
    // Point every month-scoped screen at the month just saved. This runs even
    // when the report range already covers the date: the point is that the
    // ledger the user is looking at is the one holding the new record.
    var savedMonth = C.monthKeyOf(date);
    var moved = state.statsMonth !== savedMonth;
    state.statsMonth = savedMonth;
    // a record may have landed in a month the list is not showing yet
    state.visibleMonths = Math.max(state.visibleMonths, 3);

    var r = currentRange();
    if (date >= r.from && date <= r.to) return moved;   // range already fine

    // A custom range becomes an explicit range spanning both periods, so the
    // user's own choice is respected rather than silently discarded.
    if (state.customFrom && state.customTo) {
      state.customFrom = date < r.from ? date : r.from;
      state.customTo = date > r.to ? date : r.to;
      return;
    }

    // Otherwise jump to the preset that contains the new date. "This month"
    // is preferred because it is the most useful anchor for a mill.
    var month = C.monthKeyBounds(C.monthKeyOf(date));
    var thisMonth = C.presetRange('thisMonth', C.todayIso());
    if (date >= thisMonth.from && date <= thisMonth.to) {
      state.rangeKey = 'thisMonth';
    } else if (date >= month.from && date <= month.to) {
      state.rangeKey = 'lastMonth';
    } else {
      state.rangeKey = 'all';
      state.customFrom = null;
      state.customTo = null;
    }

    // The monthly statement must follow too, or it would still show a month
    // that has nothing to do with what was just saved.
    state.statementMonth = savedMonth;
    return true;
  }

  /** Attach or clear quantity/rate on an entry, so edits never leave strays. */
  function setMeasureFields(entry, qtyKg, ratePaise) {
    if (typeof qtyKg === 'number' && isFinite(qtyKg) && qtyKg > 0) {
      entry.qtyKg = qtyKg;
    } else {
      delete entry.qtyKg;
    }

    if (typeof ratePaise === 'number' && isFinite(ratePaise) && ratePaise > 0) {
      entry.ratePaise = ratePaise;
    } else {
      delete entry.ratePaise;
    }
  }

  function bumpToday() {
    var node = $('#today-net');
    node.classList.remove('bump');
    void node.offsetWidth;
    node.classList.add('bump');
  }

  /**
   * Delete without a confirm dialog: the record goes, and the toast
   * offers Undo for a few seconds. A slip of the thumb on a phone must
   * never cost a record permanently - tapping Undo puts it back exactly
   * where it was.
   */
  function handleDelete() {
    if (!state.editingId) return;

    var id = state.editingId;
    var index = -1;
    for (var i = 0; i < state.entries.length; i++) {
      if (state.entries[i].id === id) { index = i; break; }
    }
    if (index < 0) { closeModal(); return; }

    var entry = state.entries[index];

    state.entries = state.entries.filter(function (e) { return e.id !== id; });
    saveEntries();
    closeModal();
    refresh();

    toast('Record deleted', false, {
      label: 'Undo',
      duration: 6000,
      onClick: function () {
        var copy = state.entries.slice();
        // back into its old place, clamped in case records moved since
        copy.splice(Math.min(index, copy.length), 0, entry);
        state.entries = copy;
        saveEntries();
        refresh();
        toast('Record restored');
      }
    });
  }

  /* ================================================================ *
   * Export / backup / restore
   * ================================================================ */

  function download(filename, content, mime) {
    downloadBlob(filename, new Blob([content],
      { type: mime || 'text/plain;charset=utf-8' }));
  }

  function timestamp() {
    var d = new Date();
    return d.getFullYear() +
      '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      '_' + pad(d.getHours()) + pad(d.getMinutes());
  }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function exportCurrentCsv() {
    var r = currentRange();
    var entries = C.filterByRange(state.entries, r.from, r.to);
    if (!entries.length) {
      toast('No records in this period', true);
      return;
    }
    download('madhina-rice-mill_' + r.from + '_to_' + r.to + '.csv',
      '\uFEFF' + C.toCsv(entries), 'text/csv;charset=utf-8');
    toast('CSV downloaded');
  }

  function exportAllCsv() {
    if (!state.entries.length) {
      toast('No records to export', true);
      return;
    }
    download('madhina-rice-mill_all-records.csv',
      '\uFEFF' + C.toCsv(state.entries), 'text/csv;charset=utf-8');
    toast('All records exported');
  }

  function backup() {
    if (!state.entries.length) {
      toast('No records to back up', true);
      return;
    }
    var payload = {
      app: 'madhina-rice-mill',
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      entries: state.entries
    };
    download('madhina-rice-mill_backup_' + timestamp() + '.json',
      JSON.stringify(payload, null, 2), 'application/json');
    markBackupDone();
    toast('Backup downloaded');
  }

  /* ---- the "take a backup" reminder ---- */

  var KEY_LAST_BACKUP = 'madhina-rice-mill:lastBackupAt';
  var KEY_BACKUP_NAG_UNTIL = 'madhina-rice-mill:backupNagUntil';
  var BACKUP_NAG_DAYS = 7;

  function markBackupDone() {
    if (!storageAvailable) return;
    try {
      window.localStorage.setItem(KEY_LAST_BACKUP, new Date().toISOString());
    } catch (e) { /* private mode: the banner simply stays */ }
    var nag = $('#backup-nag');
    if (nag) nag.hidden = true;
  }

  function daysSinceBackup() {
    if (!storageAvailable) return null;
    var last = null;
    try { last = window.localStorage.getItem(KEY_LAST_BACKUP); } catch (e) { return null; }
    if (!last) return null;
    var at = Date.parse(last);
    if (isNaN(at)) return null;
    return Math.max(0, Math.floor((Date.now() - at) / 86400000));
  }

  /**
   * Records live on one phone and nowhere else, so after a week without
   * a backup the app says so - once, politely, with the button right
   * there. It never shows when there is nothing to lose, and a snooze
   * holds it off for another week.
   */
  function maybeShowBackupNag() {
    var nag = $('#backup-nag');
    if (!nag) return;

    if (!state.entries.length || !state.storageOk) { nag.hidden = true; return; }

    if (storageAvailable) {
      var until = null;
      try { until = window.localStorage.getItem(KEY_BACKUP_NAG_UNTIL); } catch (e) {}
      if (until && Date.now() < Date.parse(until)) { nag.hidden = true; return; }
    }

    var days = daysSinceBackup();
    if (days !== null && days < BACKUP_NAG_DAYS) { nag.hidden = true; return; }

    $('#backup-nag-text').textContent = days === null
      ? 'These records live only on this phone. Download a backup so they can never be lost.'
      : 'It has been ' + days + (days === 1 ? ' day' : ' days') +
        ' since your last backup, and these records live only on this phone.';
    nag.hidden = false;
  }

  function snoozeBackupNag() {
    if (storageAvailable) {
      try {
        window.localStorage.setItem(KEY_BACKUP_NAG_UNTIL,
          new Date(Date.now() + BACKUP_NAG_DAYS * 86400000).toISOString());
      } catch (e) { /* ignore */ }
    }
    var nag = $('#backup-nag');
    if (nag) nag.hidden = true;
  }

  function restore(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var parsed;
      try {
        parsed = JSON.parse(String(reader.result));
      } catch (e) {
        toast('That file is not a valid backup', true);
        return;
      }

      var incoming = sanitizeEntries(
        Array.isArray(parsed) ? parsed : parsed && parsed.entries
      );
      if (!incoming.length) {
        toast('No usable records found in that file', true);
        return;
      }

      // Merge by id so restoring never silently deletes newer records.
      var byId = {};
      state.entries.forEach(function (e) { byId[e.id] = e; });
      var added = 0;
      incoming.forEach(function (e) {
        if (!byId[e.id]) { added++; }
        byId[e.id] = e;
      });

      state.entries = Object.keys(byId).map(function (k) { return byId[k]; });
      saveEntries();
      refresh();
      updateStorageStat();
      // the file just restored IS a backup holding these records
      markBackupDone();
      toast('Restored ' + added + ' new ' +
        (added === 1 ? 'record' : 'records') + ', total ' + state.entries.length);
    };
    reader.onerror = function () { toast('Could not read that file', true); };
    reader.readAsText(file);
  }

  function wipeAll() {
    if (!state.entries.length) {
      toast('There is nothing to delete', true);
      return;
    }
    var ok = window.confirm(
      'Delete ALL ' + state.entries.length + ' records?\n\n' +
      'This cannot be undone. Download a backup first if you are not sure.'
    );
    if (!ok) return;

    var confirmTwice = window.confirm('Really delete everything? This is permanent.');
    if (!confirmTwice) return;

    state.entries = [];
    saveEntries();
    refresh();
    updateStorageStat();
    closeSettings();
    toast('All records deleted');
  }

  function updateStorageStat() {
    var node = $('#storage-stat');
    if (!node) return;

    if (!storageAvailable) {
      node.textContent = 'Warning: this browser is blocking storage. ' +
        'Records will disappear when the page closes. Take a backup now.';
      return;
    }

    var total = 0;
    state.entries.forEach(function (e) { total += e.paise; });
    node.textContent = state.entries.length + ' records saved on this device' +
      ' \u00B7 last saved ' + new Date().toLocaleTimeString('en-IN');
  }

  /* ================================================================ *
   * Settings modal
   * ================================================================ */

  function openSettings() {
    updateStorageStat();
    $('#settings').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeSettings() {
    $('#settings').hidden = true;
    document.body.style.overflow = '';
    $('#input-restore').value = '';
  }

  /* A sheet is any full-screen overlay; these keep the body lock in one place. */
  function openSheet(selector) {
    var node = $(selector);
    if (!node) return;
    node.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeSheet(selector) {
    var node = $(selector);
    if (!node) return;
    node.hidden = true;
    document.body.style.overflow = '';
  }

  /* ================================================================ *
   * Range controls
   * ================================================================ */

  function setPreset(key) {
    state.rangeKey = key;
    state.customFrom = null;
    state.customTo = null;
    refresh();
  }

  function applyCustomRange() {
    var from = $('#range-from').value;
    var to = $('#range-to').value;

    if (!C.isValidIso(from) || !C.isValidIso(to)) return;

    if (from > to) {
      toast('The From date is after the To date', true);
      var tmp = from; from = to; to = tmp;
      $('#range-from').value = from;
      $('#range-to').value = to;
    }

    state.customFrom = from;
    state.customTo = to;
    refresh();
  }

  /* ================================================================ *
   * Wire up
   * ================================================================ */

  /* ================================================================ *
   * Day detail sheet - the full report for one day
   * ================================================================ */

  function openDay(date, monthKey) {
    state.openDay = date;

    // the dates to step through: every day in the month that has records
    var bounds = C.monthKeyBounds(monthKey || C.monthKeyOf(date));
    var inMonth = C.filterByRange(state.entries, bounds.from, bounds.to);
    var seen = {};
    state.dayList = [];
    inMonth.forEach(function (e) {
      if (!seen[e.date]) { seen[e.date] = true; state.dayList.push(e.date); }
    });
    state.dayList.sort();
    state.dayShift = state.dayList.indexOf(date);

    renderDaySheet();
    openSheet('#day-modal');
  }

  function renderDaySheet() {
    var date = state.openDay;
    if (!date) return;

    var entries = C.sortNewestFirst(state.entries.filter(function (e) {
      return e.date === date;
    }));
    var pnl = C.computePnl(entries);

    $('#day-modal-title').textContent = C.reportDateLabel(date);
    $('#day-modal-sub').textContent = entries.length +
      (entries.length === 1 ? ' record' : ' records');

    var body = $('#day-modal-body');
    body.textContent = '';

    // headline: net for the day
    var hero = el('div', 'day-hero' + (pnl.net < 0 ? ' is-loss' : ''));
    hero.appendChild(el('span', 'day-hero-label', 'Net for the day'));
    hero.appendChild(el('span', 'day-hero-value',
      formatMoney(pnl.net, { showPlus: true })));
    if (pnl.margin !== null) {
      hero.appendChild(el('span', 'day-hero-sub', 'Margin ' + pnl.margin.toFixed(1) + '%'));
    }
    body.appendChild(hero);

    // money in / money out, each split by kind
    var sides = el('div', 'day-sides');
    [
      ['Money in', C.categorySplit(entries, 'revenue'), 'is-in'],
      ['Money out', C.categorySplit(entries, 'costs'), 'is-out']
    ].forEach(function (side) {
      var box = el('div', 'day-side ' + side[2]);
      var head = el('div', 'day-side-head');
      head.appendChild(el('span', 'day-side-label', side[0]));
      head.appendChild(el('span', 'day-side-total', formatMoney(side[1].total)));
      box.appendChild(head);

      var list = el('ul', 'day-side-list');
      if (!side[1].rows.length) {
        list.appendChild(el('li', 'day-side-empty', 'Nothing recorded'));
      } else {
        side[1].rows.forEach(function (row) {
          var li = el('li');
          li.appendChild(el('span', 'day-side-name', row.icon + ' ' + row.label));
          li.appendChild(el('span', 'day-side-amount', formatMoney(row.paise)));
          list.appendChild(li);
        });
      }
      box.appendChild(list);
      sides.appendChild(box);
    });
    body.appendChild(sides);

    // quantities moved, if any
    var qty = C.rangeReport(state.entries, date, date);
    var qtyRows = [];
    if (qty.totals.huskSellQty) qtyRows.push(['Husk sold', qty.totals.huskSellQty]);
    if (qty.totals.huskBuyQty) qtyRows.push(['Husk bought', qty.totals.huskBuyQty]);
    if (qty.totals.oilcakeSellQty) qtyRows.push(['Oil cake sold', qty.totals.oilcakeSellQty]);

    if (qtyRows.length) {
      var qtyBox = el('div', 'day-qty');
      qtyBox.appendChild(el('h3', 'day-section', 'Quantity moved'));
      var qtyList = el('ul', 'day-qty-list');
      qtyRows.forEach(function (r) {
        var li = el('li');
        li.appendChild(el('span', 'day-qty-name', r[0]));
        li.appendChild(el('span', 'day-qty-value', C.formatQuantity(r[1]) + ' kg'));
        qtyList.appendChild(li);
      });
      qtyBox.appendChild(qtyList);
      body.appendChild(qtyBox);
    }

    // every record that day, tappable to edit
    body.appendChild(el('h3', 'day-section',
      'Records (' + entries.length + ')'));
    var list = el('ul', 'entry-list day-entry-list');
    entries.forEach(function (entry, index) {
      list.appendChild(buildEntryRow(entry, index, C.monthKeyOf(date)));
    });
    body.appendChild(list);

    // stepping
    $('#btn-day-prev').disabled = state.dayShift <= 0;
    $('#btn-day-next').disabled = state.dayShift >= state.dayList.length - 1;
  }

  function stepLinesMonth(delta) {
    var keys = C.monthKeysUpTo(state.entries, C.todayIso());
    var i = keys.indexOf(state.linesMonth);
    if (i === -1) i = 0;
    var next = keys[i - delta];
    if (!next) return;
    state.linesMonth = next;
    renderLines();
  }

  function stepDay(delta) {
    var next = state.dayShift + delta;
    if (next < 0 || next >= state.dayList.length) return;
    state.dayShift = next;
    state.openDay = state.dayList[next];
    renderDaySheet();
  }

  /** Share just the open day as a one-day PDF. */
  function shareOpenDay() {
    var date = state.openDay;
    if (!date) return;
    state.exportFrom = date;
    state.exportTo = date;
    state.exportPreset = null;
    closeSheet('#day-modal');
    showScreen('export');
    var ef = $('#export-from');
    var et = $('#export-to');
    if (ef) ef.value = date;
    if (et) et.value = date;
    renderExport();
    toast('Ready to share ' + C.reportDateLabel(date));
  }

  /** Open a statement day row as the same sheet. */
  function openStatementDay(date) {
    openDay(date, C.monthKeyOf(date));
  }

  /* ================================================================ *
   * Business lines - a P&L per line, reconciled to the total
   * ================================================================ */

  function linesRange() {
    var key = state.linesMonth || C.monthKeyOf(C.todayIso());
    var b = C.monthKeyBounds(key);
    return { key: key, from: b.from, to: b.to };
  }

  function renderLines() {
    var keys = C.monthKeysUpTo(state.entries, C.todayIso());
    if (!state.linesMonth || keys.indexOf(state.linesMonth) === -1) {
      state.linesMonth = keys[0];
    }
    var range = linesRange();
    var data = C.lineReports(state.entries, range.from, range.to);

    $('#lines-month').textContent = C.monthLabelLong(range.key);
    fillMonthSelect('#lines-month-select', keys, range.key);
    $('#btn-lines-next').disabled = range.key >= keys[0];
    $('#btn-lines-prev').disabled = range.key <= keys[keys.length - 1];

    Array.prototype.forEach.call(document.querySelectorAll('#lines-tabs .split-tab'), function (t) {
      var on = t.getAttribute('data-lines-view') === state.linesView;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    var host = $('#lines-view');
    host.textContent = '';
    var husk = huskOf(range);
    if (state.linesView === 'share') renderLineShares(host, data);
    else renderLineCompare(host, data, husk);

    renderReconciliation(data);
    renderHusk(husk);
    renderStock();
    renderLinePreview(data);
  }

  /** Revenue per line as a simple stacked bar - readable at a glance. */
  function renderLineCompare(host, data, husk) {
    var peak = Math.max.apply(null, data.lines.map(function (l) {
      return Math.max(l.moneyIn, Math.abs(l.net));
    }).concat([1]));

    data.lines.forEach(function (line) {
      var card = el('article', 'line-card' + (line.isEmpty ? ' is-empty' : ''));

      var head = el('div', 'line-head');
      var icon = el('span', 'line-icon', line.icon);
      icon.setAttribute('aria-hidden', 'true');
      head.appendChild(icon);

      var titles = el('div', 'line-titles');
      titles.appendChild(el('span', 'line-name', line.name));
      titles.appendChild(el('span', 'line-sub', line.subtitle));
      head.appendChild(titles);

      var netNode = el('span', 'line-net' + (line.net < 0 ? ' is-loss' : ''),
        formatMoney(line.net, { showPlus: true }));
      head.appendChild(netNode);
      card.appendChild(head);

      if (line.isEmpty) {
        card.appendChild(el('p', 'line-empty', 'No ' + line.name.toLowerCase() +
          ' records this month.'));
        host.appendChild(card);
        return;
      }

      // the plain reading of a P&L: money in, money out, what is left
      var rows = el('dl', 'line-rows');
      [
        ['Money in', line.moneyIn, 'is-in'],
        ['Money out', line.moneyOut, 'is-out'],
        ['Kept', line.net, line.net < 0 ? 'is-out' : 'is-in']
      ].forEach(function (r) {
        var wrap = el('div', 'line-row ' + r[2]);
        wrap.appendChild(el('dt', null, r[0]));
        wrap.appendChild(el('dd', null, formatMoney(r[1])));
        rows.appendChild(wrap);
      });
      card.appendChild(rows);

      // bars, so the comparison is visual as well as numeric
      var bars = el('div', 'line-bars');
      [
        ['in', line.moneyIn],
        ['out', line.moneyOut]
      ].forEach(function (b) {
        var track = el('div', 'line-bar-track');
        var fill = el('div', 'line-bar-fill is-' + b[0]);
        fill.style.width = Math.max(1, Math.round((b[1] / peak) * 100)) + '%';
        track.appendChild(fill);
        bars.appendChild(track);
      });
      card.appendChild(bars);

      // the one number a mill asks about a line
      var facts = el('p', 'line-facts');
      var bits = [];
      if (line.margin !== null) bits.push('Margin ' + line.margin.toFixed(1) + '%');
      if (line.quantity.huskSellQty) {
        bits.push(C.formatQuantity(line.quantity.huskSellQty) + ' kg husk sold');
      }
      if (line.quantity.huskBuyQty) {
        bits.push(C.formatQuantity(line.quantity.huskBuyQty) + ' kg husk bought');
      }
      if (line.quantity.oilcakeSellQty) {
        bits.push(C.formatQuantity(line.quantity.oilcakeSellQty) + ' kg oil cake sold');
      }
      if (line.ratePerKg !== null) {
        bits.push('about ' + C.formatRate(line.ratePerKg) + '/kg');
      }
      bits.push(line.dayCount + (line.dayCount === 1 ? ' day' : ' days'));
      facts.textContent = bits.join(' \u00B7 ');
      card.appendChild(facts);

      if (line.takesNoInput) {
        card.appendChild(el('p', 'line-note', 'Money out: ' + line.takesNoInput + '.'));
      }

      // the husk line states its per-kilo profit, the figure a trade runs on
      if (line.key === 'husk' && husk && husk.profitPerKgPaise !== null) {
        card.appendChild(el('p', 'line-profit',
          'Profit ' + C.formatRate(husk.profitPerKgPaise) + ' per kg \u00B7 ' +
          formatMoney(husk.profitOnSoldPaise, { showPlus: true }) + ' on ' +
          C.formatQuantity(husk.sell.qtyKg) + ' kg sold'));
      }

      var openIt = el('button', 'btn btn-ghost btn-small btn-block', 'See the days');
      openIt.type = 'button';
      openIt.addEventListener('click', function () {
        // jump to that line's detail by opening the Share screen for it
        state.linePick = line.key;
        renderLines();
        var target = $('#line-preview');
        if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth' });
      });
      card.appendChild(openIt);

      host.appendChild(card);
    });
  }

  /** Who is carrying the profit - a share of the total, as bars. */
  function renderLineShares(host, data) {
    var totalNet = data.total.net;

    if (totalNet === 0) {
      host.appendChild(el('p', 'empty-note',
        'The three lines cancel out this month, so there is no share to show.'));
      return;
    }

    var list = el('ul', 'share-list');
    data.lines.forEach(function (line) {
      var pct = totalNet !== 0 ? (line.net / totalNet) * 100 : 0;
      var li = el('li', 'share-row');

      var top = el('div', 'share-top');
      top.appendChild(el('span', 'share-name', line.icon + ' ' + line.name));
      top.appendChild(el('span', 'share-pct' + (pct < 0 ? ' is-loss' : ''),
        (pct >= 0 ? '' : '\u2212') + Math.abs(pct).toFixed(1) + '%'));
      li.appendChild(top);

      var track = el('div', 'share-track');
      var fill = el('div', 'share-fill' + (line.net < 0 ? ' is-loss' : ''));
      fill.style.width = Math.max(1, Math.min(100, Math.abs(pct))) + '%';
      track.appendChild(fill);
      li.appendChild(track);

      li.appendChild(el('span', 'share-amount',
        formatMoney(line.net, { showPlus: true }) + ' of ' +
        formatMoney(totalNet, { showPlus: true })));
      list.appendChild(li);
    });
    host.appendChild(list);

    host.appendChild(el('p', 'share-note',
      'Share of the ' + formatMoney(totalNet, { showPlus: true }) +
      ' the three lines made between them - before shared expenses.'));
  }

  /**
   * The reconciliation. This is the part that makes a per-line report
   * trustworthy: it shows the lines adding up to the same net figure the rest
   * of the app reports.
   */
  function renderReconciliation(data) {
    var host = $('#recon-body');
    host.textContent = '';

    var pill = $('#recon-pill');
    pill.textContent = data.balanced ? 'adds up' : 'does not add up';
    pill.className = 'pill' + (data.balanced ? '' : ' is-warning');

    var table = el('table', 'recon-table');
    var thead = el('thead');
    var hr = el('tr');
    ['', 'Money in', 'Money out', 'Kept'].forEach(function (label, i) {
      var th = el('th', i === 0 ? 'recon-label' : 'num', label);
      th.scope = 'col';
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    var tbody = el('tbody');
    data.lines.forEach(function (line) {
      var tr = el('tr');
      var name = el('th', 'recon-label');
      name.scope = 'row';
      name.appendChild(el('span', 'recon-icon', line.icon));
      name.appendChild(document.createTextNode(' ' + line.name));
      tr.appendChild(name);
      tr.appendChild(el('td', 'num', formatMoney(line.moneyIn)));
      tr.appendChild(el('td', 'num', formatMoney(line.moneyOut)));
      tr.appendChild(el('td', 'num' + (line.net < 0 ? ' is-loss' : ''),
        formatMoney(line.net, { showPlus: true })));
      tbody.appendChild(tr);
    });

    // expenses are shared - no single line owns them
    var expTr = el('tr', 'is-shared');
    var expName = el('th', 'recon-label');
    expName.scope = 'row';
    expName.appendChild(el('span', 'recon-icon', '\uD83E\uDDFE'));
    expName.appendChild(document.createTextNode(' Expenses'));
    expName.appendChild(el('span', 'recon-tag', 'shared'));
    expTr.appendChild(expName);
    expTr.appendChild(el('td', 'num', '\u2014'));
    expTr.appendChild(el('td', 'num', formatMoney(data.expenses)));
    expTr.appendChild(el('td', 'num is-loss', '\u2212 ' + formatMoney(data.expenses)));
    tbody.appendChild(expTr);

    table.appendChild(tbody);

    var tfoot = el('tfoot');
    var tr = el('tr', 'row-total');
    tr.appendChild(el('th', 'recon-label', 'Net for the month'));
    tr.appendChild(el('td', 'num', formatMoney(data.overall.revenue.total)));
    tr.appendChild(el('td', 'num', formatMoney(data.overall.costs.total)));
    tr.appendChild(el('td', 'num' + (data.overall.net < 0 ? ' is-loss' : ''),
      formatMoney(data.overall.net, { showPlus: true })));
    tfoot.appendChild(tr);
    table.appendChild(tfoot);

    host.appendChild(table);
    host.appendChild(el('p', 'recon-note',
      'The three lines kept ' + formatMoney(data.total.net, { showPlus: true }) +
      '. Take away the shared expenses of ' + formatMoney(data.expenses) +
      ' and you get ' + formatMoney(data.overall.net, { showPlus: true }) +
      ' - the same net the Records and Sheet tabs show.'));

    if (!data.balanced) {
      host.appendChild(el('p', 'field-error',
        'These figures do not reconcile. Please send a backup file so this can be checked.'));
    }
  }

  /** The husk trade for a range, ready for the screen. */
  function huskOf(range) {
    return C.huskDetail(state.entries, range.from, range.to);
  }

  /**
   * Husk bought vs sold: three figures side by side, then a day-by-day table
   * with both directions as their own columns. Nothing is netted.
   */
  function renderHusk(husk) {
    var cards = $('#husk-cards');
    cards.textContent = '';

    $('#husk-pill').textContent = husk.isEmpty ? 'no husk yet' : husk.dayCount +
      (husk.dayCount === 1 ? ' day' : ' days');

    var figures = [
      {
        label: 'Bought',
        paise: husk.buy.paise,
        qty: husk.buy.qtyKg,
        rate: husk.buy.avgRatePaise,
        count: husk.buy.count,
        cls: 'is-out'
      },
      {
        label: 'Sold',
        paise: husk.sell.paise,
        qty: husk.sell.qtyKg,
        rate: husk.sell.avgRatePaise,
        count: husk.sell.count,
        cls: 'is-in'
      },
      {
        label: 'Kept',
        paise: husk.netPaise,
        qty: husk.qtyBalance,
        rate: husk.spreadPaise,
        count: null,
        cls: husk.netPaise < 0 ? 'is-out' : 'is-in',
        isSpread: true
      }
    ];

    figures.forEach(function (f) {
      var box = el('div', 'husk-card ' + f.cls);
      box.appendChild(el('span', 'husk-card-label', f.label));
      box.appendChild(el('span', 'husk-card-money', formatMoney(f.paise)));

      var bits = [];
      if (f.isSpread) {
        if (f.rate !== null) bits.push(C.formatRate(f.rate) + '/kg spread');
        if (f.qty !== 0) {
          bits.push((f.qty > 0 ? '+' : '') + C.formatQuantity(f.qty) + ' kg');
        }
      } else {
        if (f.qty) bits.push(C.formatQuantity(f.qty) + ' kg');
        if (f.rate !== null) bits.push(C.formatRate(f.rate) + '/kg');
        if (!f.qty && f.count) bits.push(f.count + (f.count === 1 ? ' entry' : ' entries'));
      }
      box.appendChild(el('span', 'husk-card-sub', bits.join(' \u00B7 ') || '\u2014'));
      cards.appendChild(box);
    });

    // ---- the profit: buying rate, selling rate, profit per kilo ----
    var profitBox = $('#husk-profit');
    if (profitBox) {
      profitBox.textContent = '';
      if (!husk.isEmpty) {
        var profitFigs = [
          ['Buying rate',
            husk.buy.avgRatePaise !== null
              ? C.formatRate(husk.buy.avgRatePaise) + '/kg' : '\u2014', ''],
          ['Selling rate',
            husk.sell.avgRatePaise !== null
              ? C.formatRate(husk.sell.avgRatePaise) + '/kg' : '\u2014', ''],
          ['Profit per 1 kg',
            husk.profitPerKgPaise !== null
              ? C.formatRate(husk.profitPerKgPaise) + '/kg' : '\u2014',
            husk.profitPerKgPaise !== null && husk.profitPerKgPaise < 0
              ? 'is-loss' : 'is-profit'],
          ['On ' + (husk.sell.qtyKg ? C.formatQuantity(husk.sell.qtyKg) : '0') + ' kg sold',
            husk.profitOnSoldPaise !== null
              ? formatMoney(husk.profitOnSoldPaise, { showPlus: true }) : '\u2014',
            husk.profitOnSoldPaise !== null && husk.profitOnSoldPaise < 0
              ? 'is-loss' : 'is-profit']
        ];
        profitFigs.forEach(function (f) {
          var box = el('div', 'husk-profit-cell ' + f[2]);
          box.appendChild(el('span', 'husk-profit-label', f[0]));
          box.appendChild(el('span', 'husk-profit-value', f[1]));
          profitBox.appendChild(box);
        });
        profitBox.hidden = false;
      } else {
        profitBox.hidden = true;
      }
    }

    // ---- the table ----
    var head = $('#husk-head');
    var body = $('#husk-body');
    var foot = $('#husk-foot');
    head.textContent = '';
    body.textContent = '';
    foot.textContent = '';

    var COLS = [
      { key: 'date', label: 'Date', align: 'left' },
      { key: 'buyQty', label: 'Bought kg', align: 'right' },
      { key: 'buyPaise', label: 'Bought Rs', align: 'right' },
      { key: 'buyRate', label: 'Buy rate', align: 'right' },
      { key: 'sellQty', label: 'Sold kg', align: 'right' },
      { key: 'sellPaise', label: 'Sold Rs', align: 'right' },
      { key: 'sellRate', label: 'Sell rate', align: 'right' },
      { key: 'netPaise', label: 'Kept Rs', align: 'right' }
    ];

    var hr = el('tr');
    COLS.forEach(function (c) {
      var th = el('th', c.align === 'right' ? 'num' : 'husk-col-date', c.label);
      th.scope = 'col';
      hr.appendChild(th);
    });
    head.appendChild(hr);

    if (!husk.days.length) {
      var tr = el('tr');
      var td = el('td', 'doc-empty', 'No husk bought or sold in ' + husk.label + '.');
      td.colSpan = COLS.length;
      tr.appendChild(td);
      body.appendChild(tr);
    } else {
      husk.days.forEach(function (d) {
        var tr = el('tr');

        var dateTd = el('td', 'husk-col-date', d.dateShort);
        dateTd.setAttribute('data-label', 'Date');
        tr.appendChild(dateTd);

        function cell(label, text, cls) {
          var td = el('td', 'num' + (cls ? ' ' + cls : ''), text);
          td.setAttribute('data-label', label);
          return td;
        }

        tr.appendChild(cell('Bought kg', d.buyQty ? C.formatQuantity(d.buyQty) : '\u2014'));
        tr.appendChild(cell('Bought Rs', d.buyPaise ? formatMoney(d.buyPaise) : '\u2014'));
        tr.appendChild(cell('Buy rate', d.buyQty ? C.formatRate(Math.round(d.buyPaise / d.buyQty)) : '\u2014'));
        tr.appendChild(cell('Sold kg', d.sellQty ? C.formatQuantity(d.sellQty) : '\u2014'));
        tr.appendChild(cell('Sold Rs', d.sellPaise ? formatMoney(d.sellPaise) : '\u2014'));
        tr.appendChild(cell('Sell rate', d.sellQty ? C.formatRate(Math.round(d.sellPaise / d.sellQty)) : '\u2014'));
        var keptTd = cell('Kept Rs', formatMoney(d.netPaise, { showPlus: true }),
          d.netPaise < 0 ? 'is-loss' : '');
        keptTd.classList.add('husk-kept');
        tr.appendChild(keptTd);

        body.appendChild(tr);
      });
    }

    // totals row - both sides summed, kept as the difference
    var ttr = el('tr', 'row-total');
    var totalLabel = el('td', 'husk-col-date', 'TOTAL');
    ttr.appendChild(totalLabel);
    ttr.appendChild(el('td', 'num', husk.buy.qtyKg ? C.formatQuantity(husk.buy.qtyKg) : '\u2014'));
    ttr.appendChild(el('td', 'num', formatMoney(husk.buy.paise)));
    ttr.appendChild(el('td', 'num',
      husk.buy.avgRatePaise !== null ? C.formatRate(husk.buy.avgRatePaise) : '\u2014'));
    ttr.appendChild(el('td', 'num', husk.sell.qtyKg ? C.formatQuantity(husk.sell.qtyKg) : '\u2014'));
    ttr.appendChild(el('td', 'num', formatMoney(husk.sell.paise)));
    ttr.appendChild(el('td', 'num',
      husk.sell.avgRatePaise !== null ? C.formatRate(husk.sell.avgRatePaise) : '\u2014'));
    var footKept = el('td', 'num husk-kept' + (husk.netPaise < 0 ? ' is-loss' : ''),
      formatMoney(husk.netPaise, { showPlus: true }));
    ttr.appendChild(footKept);
    foot.appendChild(ttr);

    // a plain-language reading, so the numbers are not left to interpretation
    var bits = [];
    if (husk.isEmpty) {
      bits.push('No husk bought or sold in ' + husk.label + '.');
    } else {
      if (husk.buy.qtyKg) {
        bits.push('Bought ' + C.formatQuantity(husk.buy.qtyKg) + ' kg for ' +
          formatMoney(husk.buy.paise) + ' at about ' +
          C.formatRate(husk.buy.avgRatePaise) + '/kg');
      }
      if (husk.sell.qtyKg) {
        bits.push('sold ' + C.formatQuantity(husk.sell.qtyKg) + ' kg for ' +
          formatMoney(husk.sell.paise) + ' at about ' +
          C.formatRate(husk.sell.avgRatePaise) + '/kg');
      }
      var sentence = bits.join(', ');
      sentence += '. The husk trade kept ' + formatMoney(husk.netPaise, { showPlus: true });
      if (husk.spreadPaise !== null) {
        sentence += ', a spread of ' + C.formatRate(husk.spreadPaise) + '/kg between buying and selling';
      }
      sentence += '.';
      if (husk.profitPerKgPaise !== null && husk.sell.qtyKg) {
        sentence += ' Every kilo sold earned ' + C.formatRate(husk.profitPerKgPaise) +
          ', so the ' + C.formatQuantity(husk.sell.qtyKg) + ' kg sold earned ' +
          formatMoney(husk.profitOnSoldPaise) + '.';
      }
      if (husk.qtyBalance > 0) {
        sentence += ' ' + C.formatQuantity(husk.qtyBalance) +
          ' kg more was bought than sold, so it is still in stock.';
      } else if (husk.qtyBalance < 0) {
        sentence += ' ' + C.formatQuantity(Math.abs(husk.qtyBalance)) +
          ' kg more was sold than bought, so it came from stock held from an earlier month.';
      }
      $('#husk-note').textContent = sentence;
      return;
    }
    $('#husk-note').textContent = bits.join(' ');
  }

  /**
   * All-time husk stock: bought, sold, what is still in the godown.
   * Deliberately not month-scoped - stock carries across months, so the
   * only honest number is the one over every record.
   */
  function renderStock() {
    var host = $('#stock-body');
    if (!host) return;
    host.textContent = '';

    var st = C.huskStock(state.entries);
    var pill = $('#stock-pill');

    if (st.isEmpty) {
      if (pill) { pill.textContent = 'no husk yet'; pill.className = 'pill'; }
      host.appendChild(el('p', 'empty-note',
        'No husk bought or sold yet, so there is no stock to show.'));
      return;
    }

    var left = st.leftKg;
    if (pill) {
      pill.textContent = left > 0 ? 'in stock' : (left < 0 ? 'from stock' : 'all sold');
      pill.className = 'pill' + (left < 0 ? ' is-warning' : '');
    }

    var grid = el('div', 'stock-figures');
    [
      ['Bought', st.boughtKg, ''],
      ['Sold', st.soldKg, ''],
      [left < 0 ? 'Shortfall' : 'Still in stock', left,
        left < 0 ? 'is-out' : 'is-in']
    ].forEach(function (f) {
      var box = el('div', 'stock-figure ' + f[2]);
      box.appendChild(el('span', 'stock-label', f[0]));
      box.appendChild(el('span', 'stock-value',
        (f[1] > 0 && f[0] !== 'Bought' && f[0] !== 'Sold' ? '+' : '') +
        C.formatQuantity(f[1]) + ' kg'));
      grid.appendChild(box);
    });
    host.appendChild(grid);

    var note;
    if (left > 0) {
      note = C.formatQuantity(left) + ' kg is still in the godown - ' +
        C.formatQuantity(st.boughtKg) + ' kg bought, ' +
        C.formatQuantity(st.soldKg) + ' kg sold, across every record.';
    } else if (left < 0) {
      note = C.formatQuantity(Math.abs(left)) + ' kg more was sold than bought, ' +
        'so that came out of stock held from earlier periods.';
    } else {
      note = 'Everything bought has been sold - nothing left in the godown.';
    }
    host.appendChild(el('p', 'stock-note', note));
  }

  /** Preview of whichever line report is selected for sharing. */
  function renderLinePreview(data) {
    var host = $('#line-preview');
    if (!host) return;
    host.textContent = '';

    $$('#line-pick .filter-chip').forEach(function (chip) {
      chip.classList.toggle('is-active',
        chip.getAttribute('data-line') === state.linePick);
    });

    var head = el('div', 'export-preview-head');
    if (state.linePick === 'all') {
      head.appendChild(el('span', 'export-preview-label',
        'All three lines \u00B7 ' + C.monthLabelLong(state.linesMonth)));
      head.appendChild(el('span', 'export-preview-days', 'one PDF each'));
      host.appendChild(head);
      data.lines.forEach(function (line) {
        var row = el('div', 'preview-line');
        row.appendChild(el('span', 'preview-line-name', line.icon + ' ' + line.name));
        row.appendChild(el('span', 'preview-line-net' + (line.net < 0 ? ' is-loss' : ''),
          formatMoney(line.net, { showPlus: true })));
        host.appendChild(row);
      });
      return;
    }

    if (state.linePick === 'huskdetail') {
      var husk = huskOf(linesRange());
      head.appendChild(el('span', 'export-preview-label', 'Husk detail \u00B7 ' + husk.label));
      head.appendChild(el('span', 'export-preview-days',
        husk.dayCount + (husk.dayCount === 1 ? ' day' : ' days')));
      host.appendChild(head);

      if (husk.isEmpty) {
        host.appendChild(el('p', 'empty-note', 'No husk bought or sold this month.'));
        $('#btn-line-pdf').disabled = true;
        return;
      }
      $('#btn-line-pdf').disabled = false;

      var hg = el('dl', 'export-figures');
      [
        ['Bought', formatMoney(husk.buy.paise), 'is-out'],
        ['Sold', formatMoney(husk.sell.paise), 'is-in'],
        ['Kept', formatMoney(husk.netPaise, { showPlus: true }),
          husk.netPaise < 0 ? 'is-out' : 'is-in'],
        ['Profit / kg',
          husk.profitPerKgPaise !== null
            ? C.formatRate(husk.profitPerKgPaise) + '/kg' : '\u2014',
          husk.profitPerKgPaise !== null && husk.profitPerKgPaise < 0
            ? 'is-out' : 'is-in'],
        ['Profit on sold',
          husk.profitOnSoldPaise !== null
            ? formatMoney(husk.profitOnSoldPaise, { showPlus: true }) : '\u2014',
          husk.profitOnSoldPaise !== null && husk.profitOnSoldPaise < 0
            ? 'is-out' : 'is-in']
      ].forEach(function (r) {
        var wrap = el('div', 'export-figure ' + r[2]);
        wrap.appendChild(el('dt', null, r[0]));
        wrap.appendChild(el('dd', null, r[1]));
        hg.appendChild(wrap);
      });
      host.appendChild(hg);
      return;
    }

    var line = data.lines.filter(function (l) { return l.key === state.linePick; })[0];
    head.appendChild(el('span', 'export-preview-label', line.name + ' \u00B7 ' + data.label));
    head.appendChild(el('span', 'export-preview-days',
      line.dayCount + (line.dayCount === 1 ? ' day' : ' days')));
    host.appendChild(head);

    if (line.isEmpty) {
      host.appendChild(el('p', 'empty-note', 'Nothing recorded for ' + line.name +
        ' this month.'));
      $('#btn-line-pdf').disabled = true;
      return;
    }
    $('#btn-line-pdf').disabled = false;

    var grid = el('dl', 'export-figures');
    [
      ['Money in', formatMoney(line.moneyIn), 'is-in'],
      ['Money out', formatMoney(line.moneyOut), 'is-out'],
      ['Kept', formatMoney(line.net, { showPlus: true }), line.net < 0 ? 'is-out' : 'is-in']
    ].forEach(function (r) {
      var wrap = el('div', 'export-figure ' + r[2]);
      wrap.appendChild(el('dt', null, r[0]));
      wrap.appendChild(el('dd', null, r[1]));
      grid.appendChild(wrap);
    });
    host.appendChild(grid);
  }

  /* ================================================================ *
   * Share a report (PDF / CSV over any date range)
   * ================================================================ */

  /** The range currently chosen on the Share screen, clamped to real dates. */
  function exportRange() {
    var today = C.todayIso();
    var from = state.exportFrom || C.monthBounds(today).from;
    var to = state.exportTo || today;

    // A reversed range is a slip, not a request: swap it rather than
    // silently producing an empty report.
    if (from > to) { var t = from; from = to; to = t; }
    return { from: from, to: to };
  }

  /** Preset windows for the Share screen, using the real calendar. */
  function exportPresetRange(key) {
    var today = C.todayIso();
    var preset = C.presetRange(key, today);

    if (key === 'last30') {
      return { from: C.addDaysIso(today, -29), to: today };
    }
    if (!preset || key === 'all') {
      // everything ever recorded
      var bounds = C.boundsOf(state.entries) || { from: today, to: today };
      return { from: bounds.from, to: bounds.to };
    }
    return { from: preset.from, to: preset.to };
  }

  function setExportRange(from, to, presetKey) {
    state.exportFrom = from;
    state.exportTo = to;
    state.exportPreset = presetKey || null;
    $('#export-from').value = from;
    $('#export-to').value = to;
    renderExport();
  }

  function renderExport() {
    var range = exportRange();
    var report = C.rangeReport(state.entries, range.from, range.to);
    state.lastPdf = null;   // preview changed, so any built file is stale

    $('#export-error').textContent = '';

    // presets reflect what is actually selected
    $$('#export-presets .filter-chip').forEach(function (chip) {
      chip.classList.toggle('is-active',
        chip.getAttribute('data-export-range') === state.exportPreset);
    });

    renderExportPreview(report);
  }

  function renderExportPreview(report) {
    var host = $('#export-preview');
    host.textContent = '';

    var head = el('div', 'export-preview-head');
    head.appendChild(el('span', 'export-preview-label', report.label));
    head.appendChild(el('span', 'export-preview-days',
      report.dayCount + (report.dayCount === 1 ? ' day' : ' days')));
    host.appendChild(head);

    if (report.isEmpty) {
      host.appendChild(el('p', 'empty-note',
        'No records between those dates. Choose a wider range.'));
      $('#btn-share-pdf').disabled = true;
      $('#export-note').textContent = '';
      return;
    }

    var pnl = report.pnl;
    var grid = el('dl', 'export-figures');
    [
      ['Money in', formatMoney(pnl.revenue.total), 'is-in'],
      ['Money out', formatMoney(pnl.costs.total), 'is-out'],
      ['Net result', formatMoney(pnl.net, { showPlus: true }), pnl.net < 0 ? 'is-out' : 'is-in']
    ].forEach(function (row) {
      var wrap = el('div', 'export-figure ' + row[2]);
      wrap.appendChild(el('dt', null, row[0]));
      wrap.appendChild(el('dd', null, row[1]));
      grid.appendChild(wrap);
    });
    host.appendChild(grid);

    // a short table of the busiest days, so the user can sanity-check the PDF
    var sample = report.rows.slice(0, 3);
    if (sample.length) {
      var list = el('ul', 'export-sample');
      sample.forEach(function (row) {
        var li = el('li');
        li.appendChild(el('span', 'export-sample-date', row.dateLabel));
        li.appendChild(el('span', 'export-sample-net' + (row.net < 0 ? ' is-loss' : ''),
          formatMoney(row.net, { showPlus: true })));
        list.appendChild(li);
      });
      if (report.rows.length > sample.length) {
        list.appendChild(el('li', 'export-sample-more',
          '+ ' + (report.rows.length - sample.length) + ' more days in the PDF'));
      }
      host.appendChild(list);
    }

    $('#btn-share-pdf').disabled = false;
    $('#export-note').textContent =
      'The PDF will list ' + report.dayCount +
      (report.dayCount === 1 ? ' day' : ' days') + ' with totals.';
  }

  /** Build the PDF bytes for the current range. */
  function buildPdfFor(range) {
    var report = C.rangeReport(state.entries, range.from, range.to);

    // quantities are summed across the range for the summary block
    var breakdown = { revenue: [], costs: [] };
    var revSplit = C.categorySplit(
      C.filterByRange(state.entries, range.from, range.to), 'revenue');
    var costSplit = C.categorySplit(
      C.filterByRange(state.entries, range.from, range.to), 'costs');

    revSplit.rows.forEach(function (r) {
      breakdown.revenue.push({ label: r.label, paise: r.paise });
    });
    costSplit.rows.forEach(function (r) {
      breakdown.costs.push({ label: r.label, paise: r.paise });
    });

    var rows = report.rows.map(function (r, i) {
      var copy = {};
      Object.keys(r).forEach(function (k) { copy[k] = r[k]; });
      copy.zebra = i % 2 === 1;
      return copy;
    });

    var husk = C.huskDetail(state.entries, range.from, range.to);

    var bytes = root0().RiceMillPdf.buildReport({
      millName: 'Madhina Rice Mill',
      title: 'Daily record and Profit & Loss',
      period: { label: report.label, from: range.from, to: range.to },
      days: rows,
      dayCount: report.dayCount,
      daysWorked: report.dayCount,
      avgNet: report.dayCount > 0
        ? Math.round(report.pnl.net / report.dayCount) : 0,
      pnl: report.pnl,
      totals: report.totals,
      husk: husk.isEmpty ? null : husk,
      breakdown: breakdown,
      generatedAt: prettyDate(C.todayIso())
    });

    return { bytes: bytes, report: report };
  }

  function root0() { return typeof globalThis !== 'undefined' ? globalThis : window; }

  /**
   * Hand a file to the phone's share sheet, or download it where that is not
   * supported. Returns a promise; a user cancelling the sheet is not an error.
   */
  async function shareOrDownload(blob, filename, title) {
    var file = null;
    try {
      file = new File([blob], filename, { type: blob.type });
    } catch (e) { file = null; }

    var nav = navigator;
    var canShareFiles = !!(file && nav.canShare && nav.canShare({ files: [file] }));

    if (canShareFiles && typeof nav.share === 'function') {
      await nav.share({ files: [file], title: title });
      toast('Shared');
      return 'shared';
    }

    downloadBlob(filename, blob);
    toast('Saved to downloads');
    return 'downloaded';
  }

  function pdfFilename(range) {
    var tag = range.from === range.to
      ? range.from
      : range.from + '_to_' + range.to;
    return 'Madhina-Rice-Mill_' + tag + '.pdf';
  }

  /**
   * Share the PDF. On a phone this opens the real share sheet (WhatsApp,
   * mail, Drive). Where file sharing is unavailable it falls back to a
   * download, and where even that fails, it says why rather than failing
   * silently.
   */
  async function sharePdf() {
    var range = exportRange();
    var button = $('#btn-share-pdf');
    var label = button.textContent;
    button.disabled = true;
    button.textContent = 'Preparing...';

    try {
      var built = buildPdfFor(range);

      if (built.report.isEmpty) {
        $('#export-error').textContent = 'There is nothing to share in that range.';
        return;
      }

      var blob = new Blob([built.bytes], { type: 'application/pdf' });
      var filename = pdfFilename(range);
      var file = null;
      try {
        file = new File([blob], filename, { type: 'application/pdf' });
      } catch (e) { file = null; }

      var nav = navigator;
      var canShareFiles = !!(file && nav.canShare && nav.canShare({ files: [file] }));

      if (canShareFiles && typeof nav.share === 'function') {
        await nav.share({
          files: [file],
          title: 'Madhina Rice Mill - ' + built.report.label,
          text: built.report.label + ': net ' + formatMoney(built.report.pnl.net)
        });
        toast('PDF shared');
        return;
      }

      // No share sheet: hand the file to the browser as a download.
      downloadBlob(filename, blob);
      toast('PDF saved to downloads');
    } catch (err) {
      // A user closing the share sheet is not an error worth shouting about.
      if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) {
        return;
      }
      $('#export-error').textContent =
        'Could not build the PDF: ' + (err && err.message ? err.message : 'unknown error');
      if (typeof console !== 'undefined') console.error(err);
    } finally {
      button.disabled = false;
      button.innerHTML = label;
    }
  }

  function downloadBlob(filename, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // revoke a little later so the download reliably starts on iOS
    setTimeout(function () { URL.revokeObjectURL(url); }, 2500);
  }

  /**
   * Build the PDF for one business line (or all three). Reuses the same
   * writer as every other report, so the alignment guarantees hold here too.
   */
  function buildLinePdf(lineKey) {
    var range = linesRange();
    var data = C.lineReports(state.entries, range.from, range.to);
    var mill = 'Madhina Rice Mill';

    function toPdfDays(line) {
      return line.days.map(function (r, i) {
        var copy = {};
        Object.keys(r).forEach(function (k) { copy[k] = r[k]; });
        copy.zebra = i % 2 === 1;
        return copy;
      });
    }

    if (lineKey === 'huskdetail') {
      var husk = C.huskDetail(state.entries, range.from, range.to);
      return {
        bytes: root0().RiceMillPdf.buildHuskReport({
          millName: mill,
          period: { label: husk.label, from: range.from, to: range.to },
          husk: husk,
          generatedAt: prettyDate(C.todayIso())
        }),
        label: 'Husk - ' + husk.label
      };
    }

    if (lineKey === 'all') {
      // a comparison sheet: each line as a summary block, then the total
      var rows = data.lines.map(function (line) {
        return {
          date: line.key,
          dateLabel: line.name,
          dateShort: line.name,
          sale: line.moneyIn,
          huskSell: line.moneyOut,
          oilcakeSell: 0,
          huskBuy: 0,
          expense: 0,
          net: line.net,
          zebra: false
        };
      });

      var revenue = { sale: data.total.moneyIn, huskSell: 0, oilcakeSell: 0,
                      total: data.total.moneyIn };
      var costs = { huskBuy: data.total.moneyOut, expense: data.expenses,
                    total: data.total.moneyOut + data.expenses };

      return {
        bytes: root0().RiceMillPdf.buildReport({
          millName: mill,
          title: 'Profit by line - Rice, Husk and Oil cake',
          period: { label: data.label, from: range.from, to: range.to },
          days: rows,
          dayCount: data.lines.reduce(function (a, l) { return a + l.dayCount; }, 0),
          pnl: { revenue: revenue, costs: costs,
                 net: revenue.total - costs.total, margin: null },
          totals: { huskSellQty: 0, huskBuyQty: 0, oilcakeSellQty: 0 },
          breakdown: {
            revenue: data.lines.map(function (l) {
              return { label: l.name + ' kept', paise: l.net };
            }),
            costs: Object.keys(data.expensesByType).map(function (k) {
              return { label: k, paise: data.expensesByType[k] };
            })
          },
          generatedAt: prettyDate(C.todayIso())
        }),
        label: data.label
      };
    }

    var line = data.lines.filter(function (l) { return l.key === lineKey; })[0];

    var lineRevenue = { sale: 0, huskSell: 0, oilcakeSell: 0, total: line.moneyIn };
    if (line.key === 'rice') lineRevenue.sale = line.moneyIn;
    else if (line.key === 'husk') lineRevenue.huskSell = line.moneyIn;
    else lineRevenue.oilcakeSell = line.moneyIn;

    var lineCosts = { huskBuy: line.moneyOut, expense: 0, total: line.moneyOut };
    var lineHusk = line.key === 'husk'
      ? C.huskDetail(state.entries, range.from, range.to) : null;

    return {
      bytes: root0().RiceMillPdf.buildReport({
        millName: mill,
        title: line.name + ' - profit and loss',
        period: { label: line.label, from: range.from, to: range.to },
        days: toPdfDays(line),
        dayCount: line.dayCount,
        pnl: {
          revenue: lineRevenue,
          costs: lineCosts,
          net: line.net,
          margin: line.margin
        },
        totals: line.quantity,
        husk: lineHusk && !lineHusk.isEmpty ? lineHusk : null,
        breakdown: {
          revenue: [{ label: line.name + ' sold', paise: line.moneyIn }],
          costs: line.moneyOut > 0
            ? [{ label: 'Husk bought', paise: line.moneyOut }]
            : []
        },
        generatedAt: prettyDate(C.todayIso())
      }),
      label: line.name + ' - ' + line.label
    };
  }

  async function shareLinePdf() {
    var range = linesRange();
    var data = C.lineReports(state.entries, range.from, range.to);

    if (state.linePick === 'huskdetail') {
      var huskCheck = huskOf(range);
      if (huskCheck.isEmpty) {
        toast('No husk bought or sold in ' + huskCheck.label, true);
        return;
      }
    } else if (data.total.count === 0) {
      toast('Nothing recorded in ' + data.label, true);
      return;
    }

    var button = $('#btn-line-pdf');
    var label = button.textContent;
    button.disabled = true;
    button.textContent = 'Preparing...';

    try {
      var built = buildLinePdf(state.linePick);
      var name = 'Madhina-Rice-Mill_' +
        (state.linePick === 'all' ? 'by-line' : state.linePick) + '_' +
        range.key + '.pdf';
      await shareOrDownload(new Blob([built.bytes], { type: 'application/pdf' }),
        name, 'Madhina Rice Mill - ' + built.label);
    } catch (err) {
      if (!err || (err.name !== 'AbortError' && err.name !== 'NotAllowedError')) {
        toast('Could not build the PDF', true);
        if (typeof console !== 'undefined') console.error(err);
      }
    } finally {
      button.disabled = false;
      button.innerHTML = label;
    }
  }

  /** CSV for whatever dates are on the Share screen. */
  function exportRangeCsv() {
    var range = exportRange();
    var report = C.rangeReport(state.entries, range.from, range.to);

    if (report.isEmpty) {
      toast('No records in that range', true);
      return;
    }

    var lines = ['Date,Sales,Husk sold,Oil cake sold,Husk bought,Expenses,Net,' +
                 'Husk sold (kg),Husk bought (kg),Oil cake sold (kg)'];

    report.rows.forEach(function (r) {
      lines.push([
        r.date,
        (r.sale / 100).toFixed(2),
        (r.huskSell / 100).toFixed(2),
        (r.oilcakeSell / 100).toFixed(2),
        (r.huskBuy / 100).toFixed(2),
        (r.expense / 100).toFixed(2),
        (r.net / 100).toFixed(2),
        r.huskSellQty ? r.huskSellQty.toFixed(3) : '',
        r.huskBuyQty ? r.huskBuyQty.toFixed(3) : '',
        r.oilcakeSellQty ? r.oilcakeSellQty.toFixed(3) : ''
      ].join(','));
    });

    var p = report.pnl;
    lines.push([
      'TOTAL',
      (p.revenue.sale / 100).toFixed(2),
      (p.revenue.huskSell / 100).toFixed(2),
      (p.revenue.oilcakeSell / 100).toFixed(2),
      (p.costs.huskBuy / 100).toFixed(2),
      (p.costs.expense / 100).toFixed(2),
      (p.net / 100).toFixed(2),
      report.totals.huskSellQty.toFixed(3),
      report.totals.huskBuyQty.toFixed(3),
      report.totals.oilcakeSellQty.toFixed(3)
    ].join(','));

    download('Madhina-Rice-Mill_' + range.from + '_to_' + range.to + '.csv',
      lines.join('\r\n'), 'text/csv');
    toast('CSV downloaded');
  }

  /* ================================================================ *
   * Screens (Records / Stats / Month sheet + Share)
   * ================================================================ */

  function showScreen(name) {
    if (['ledger', 'stats', 'statement', 'lines', 'export'].indexOf(name) === -1) return;
    state.screen = name;

    $$('.screen').forEach(function (node) {
      var on = node.getAttribute('data-screen') === name;
      node.classList.toggle('is-active', on);
      node.hidden = !on;
    });

    $$('.screen-tab').forEach(function (tab) {
      var on = tab.getAttribute('data-screen') === name;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    if (name === 'stats') renderStats();
    if (name === 'statement') renderStatement();
    if (name === 'ledger') renderLedger();
    if (name === 'lines') renderLines();
    if (name === 'export') renderExport();

    // a fresh screen should start at the top, not mid-scroll. Guarded: some
    // embedded browsers (and test DOMs) do not implement scrolling.
    if (typeof window.scrollTo === 'function') {
      try { window.scrollTo(0, 0); } catch (e) { /* not scrollable */ }
    }
  }

  /* ================================================================ *
   * Getting a new version onto the phone
   *
   * A deploy used to reach GitHub while the phone kept serving the old
   * files from cache, which reads exactly like "the push did not work".
   * This button is the escape hatch: it unregisters the service worker,
   * empties every cache and loads the page again from the network. Data
   * is never touched.
   * ================================================================ */

  function refreshApp() {
    var button = $('#btn-refresh-app');
    var label = button ? button.textContent : '';
    if (button) { button.disabled = true; button.textContent = 'Checking...'; }

    var done = function (message, isError) {
      toast(message, isError);
      if (button) { button.disabled = false; button.textContent = label; }
    };

    if (!('serviceWorker' in navigator)) {
      done('This browser cannot refresh the app itself - close and reopen it', true);
      return;
    }

    navigator.serviceWorker.getRegistrations()
      .then(function (regs) {
        return Promise.all(regs.map(function (r) { return r.unregister(); }));
      })
      .then(function () {
        return ('caches' in window) ? caches.keys() : [];
      })
      .then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches.delete(k); }));
      })
      .then(function () {
        // data lives in localStorage, which is untouched by any of this
        done('Reloading the newest version...');
        setTimeout(function () { location.reload(); }, 700);
      })
      .catch(function (err) {
        done('Could not refresh: ' + (err && err.message ? err.message : 'unknown'), true);
      });
  }

  /** Show which build this phone is actually running. */
  function renderAppVersion() {
    var node = $('#app-version');
    if (!node) return;
    var build = (typeof APP_BUILD !== 'undefined') ? APP_BUILD : 'unknown';
    node.textContent = 'Version ' + build;
  }

  function stepMonth(field, delta) {
    // keys are newest-first, so a later month is a LOWER index
    var keys = C.monthKeysUpTo(state.entries, C.todayIso());
    var i = keys.indexOf(state[field]);
    if (i === -1) i = 0;
    var next = keys[i - delta];
    if (!next) return;               // already at an end
    state[field] = next;

    if (field === 'ledgerMonth') renderLedger();
    else if (field === 'statsMonth') renderStats();
  }

  function init() {
    state.entries = loadEntries();

    // Exposed for the test suite and for support: build exactly the PDF the
    // Share button would build, without touching the DOM.
    if (typeof window !== 'undefined') {
      window.RiceMillDebug = {
        buildPdfFor: buildPdfFor,
        exportRange: exportRange,
        sharePdf: sharePdf,
        filterEntries: filterEntries,
        buildLinePdf: buildLinePdf,
        huskOf: huskOf,
        linesRange: linesRange
      };
    }

    // Today's date chip uses the device clock, so the mill's day is correct.
    $('#today-date').textContent = prettyDate(C.todayIso());

    buildTypeGrid();
    buildExpenseChips();
    renderQuickGrid();

    // primary buttons
    addRippleTo($('#btn-add-today'));
    addRippleTo($('#fab'));
    $('#btn-add-today').addEventListener('click', function () { openModal('sale'); });
    $('#btn-show-all').addEventListener('click', function () {
      // The ledger holds every month, so jump to it rather than changing the
      // report period - the range must never decide what is visible.
      showScreen('ledger');
      var target = $('#entries-heading');
      if (target && target.scrollIntoView) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    $('#fab').addEventListener('click', function () { openModal('sale'); });

    $('#btn-export').addEventListener('click', exportCurrentCsv);
    $('#btn-settings').addEventListener('click', openSettings);

    // modal close
    $$('#modal [data-close]').forEach(function (n) {
      n.addEventListener('click', closeModal);
    });
    $$('#settings [data-close]').forEach(function (n) {
      n.addEventListener('click', closeSettings);
    });

    // form
    $('#entry-form').addEventListener('submit', handleSubmit);
    $('#btn-delete').addEventListener('click', handleDelete);

    // clear the error as soon as the user starts fixing the amount
    $('#input-amount').addEventListener('input', function () {
      if ($('#amount-error').textContent) clearAmountError();
    });

    // quantity/rate drive the amount live for husk entries
    $('#input-qty').addEventListener('input', function () {
      $('#qty-error').textContent = '';
      this.closest('.suffix-wrap').classList.remove('is-invalid');
      recalculateAmount();
    });
    $('#input-rate').addEventListener('input', function () {
      $('#rate-error').textContent = '';
      this.closest('.suffix-wrap').classList.remove('is-invalid');
      recalculateAmount();
    });

    // remember a typed custom name so it survives chip switching
    $('#input-custom-name').addEventListener('input', function () {
      state.draftCustomName = this.value;
    });

    // range tabs
    $$('.range-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        setPreset(tab.getAttribute('data-range'));
      });
    });
    $('#range-from').addEventListener('change', applyCustomRange);
    $('#range-to').addEventListener('change', applyCustomRange);

    // monthly statement
    state.statementMonth = initialMonthKey();
    $('#btn-prev-month').addEventListener('click', function () { shiftStatementMonth(-1); });
    $('#btn-next-month').addEventListener('click', function () { shiftStatementMonth(1); });
    $('#month-select').addEventListener('change', function (evt) {
      state.statementMonth = evt.target.value;
      renderStatement();
    });
    $('#btn-print').addEventListener('click', printStatement);
    $('#btn-month-csv').addEventListener('click', exportMonthCsv);

    // settings actions
    $('#btn-refresh-app').addEventListener('click', refreshApp);
    renderAppVersion();
    $('#btn-backup').addEventListener('click', backup);

    // the backup reminder banner
    var nagDo = $('#backup-nag-do');
    if (nagDo) nagDo.addEventListener('click', backup);
    var nagLater = $('#backup-nag-later');
    if (nagLater) nagLater.addEventListener('click', snoozeBackupNag);
    $('#btn-export-all').addEventListener('click', exportAllCsv);
    $('#btn-wipe').addEventListener('click', wipeAll);
    $('#input-restore').addEventListener('change', function (evt) {
      var file = evt.target.files && evt.target.files[0];
      if (file) restore(file);
    });

    // Escape closes whichever sheet is open
    document.addEventListener('keydown', function (evt) {
      if (evt.key !== 'Escape') return;
      if (!$('#day-modal').hidden) closeSheet('#day-modal');
      else if (!$('#modal').hidden) closeModal();
      else if (!$('#settings').hidden) closeSettings();
    });

    // Warn if the browser could not persist anything at all
    if (!storageAvailable) {
      setTimeout(function () {
        toast('Storage is blocked - take a backup after entering records', true);
      }, 1200);
    }

    // screens
    $$('.screen-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        showScreen(tab.getAttribute('data-screen'));
      });
    });

    // records: search, quick filters and "show older"
    var searchInput = $('#search-input');
    searchInput.addEventListener('input', function () {
      state.search = this.value;
      $('#search-clear').hidden = !this.value;
      renderLedger();
    });
    $('#search-clear').addEventListener('click', function () {
      state.search = '';
      searchInput.value = '';
      this.hidden = true;
      renderLedger();
      searchInput.focus();
    });

    $$('#filter-row .filter-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        state.filter = chip.getAttribute('data-filter');
        $$('#filter-row .filter-chip').forEach(function (c) {
          c.classList.toggle('is-active', c === chip);
        });
        renderLedger();
      });
    });

    $('#btn-load-more').addEventListener('click', function () {
      state.visibleMonths += 3;
      renderLedger();
    });

    // share screen
    $('#export-from').addEventListener('change', function () {
      state.exportFrom = this.value;
      state.exportPreset = null;
      renderExport();
    });
    $('#export-to').addEventListener('change', function () {
      state.exportTo = this.value;
      state.exportPreset = null;
      renderExport();
    });
    // business lines
    $('#btn-lines-prev').addEventListener('click', function () {
      stepLinesMonth(-1);
    });
    $('#btn-lines-next').addEventListener('click', function () {
      stepLinesMonth(1);
    });
    $('#lines-month-select').addEventListener('change', function (evt) {
      state.linesMonth = evt.target.value;
      renderLines();
    });
    $$('#lines-tabs .split-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        state.linesView = tab.getAttribute('data-lines-view');
        renderLines();
      });
    });
    $$('#line-pick .filter-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        state.linePick = chip.getAttribute('data-line');
        renderLines();
      });
    });
    $('#btn-line-pdf').addEventListener('click', shareLinePdf);

    // day detail sheet
    $$('#day-modal [data-close]').forEach(function (n) {
      n.addEventListener('click', function () { closeSheet('#day-modal'); });
    });
    $('#btn-day-prev').addEventListener('click', function () { stepDay(-1); });
    $('#btn-day-next').addEventListener('click', function () { stepDay(1); });
    $('#btn-day-pdf').addEventListener('click', shareOpenDay);

    // share the month currently shown on the Sheet
    var shareMonthBtn = $('#btn-share-month');
    if (shareMonthBtn) shareMonthBtn.addEventListener('click', shareStatementMonth);

    $$('#export-presets .filter-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var key = chip.getAttribute('data-export-range');
        var range = exportPresetRange(key);
        setExportRange(range.from, range.to, key);
      });
    });
    $('#btn-share-pdf').addEventListener('click', sharePdf);
    $('#btn-export-range-csv').addEventListener('click', exportRangeCsv);

    // stats month switcher and side picker
    $('#btn-stats-prev').addEventListener('click', function () { stepMonth('statsMonth', -1); });
    $('#btn-stats-next').addEventListener('click', function () { stepMonth('statsMonth', 1); });
    $('#stats-month-select').addEventListener('change', function (evt) {
      state.statsMonth = evt.target.value;
      renderStats();
    });
    $$('.split-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        state.statsSide = tab.getAttribute('data-split');
        renderStats();
      });
    });

    // Register the service worker so the app opens without internet.
    // Needs https (or localhost); silently skipped on file:// .
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function (err) {
          console.warn('Offline mode unavailable', err);
        });
      });
    }

    refresh();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
