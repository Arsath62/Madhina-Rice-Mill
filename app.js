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
    screen: 'ledger',       // 'ledger' | 'stats' | 'statement'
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

  function toast(message, isError) {
    var node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.toggle('is-error', !!isError);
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
    toastTimer = setTimeout(function () {
      node.classList.remove('is-visible');
      setTimeout(function () {
        if (!node.classList.contains('is-visible')) node.hidden = true;
      }, 260);
    }, isError ? 3600 : 2200);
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
    var months = C.monthsWithData(state.entries);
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
    renderStatementSummary(report);
    renderStatementTable(report);
    renderStatementBreakdown(report);
  }

  function renderMonthSelect(currentKey) {
    var select = $('#month-select');
    if (!select) return;

    var months = C.monthsWithData(state.entries);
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
        var row = el('tr');
        if (day.net === 0) row.className = 'is-quiet';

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

    var keys = C.monthKeysUpTo(state.entries, C.todayIso());
    if (!state.ledgerMonth || keys.indexOf(state.ledgerMonth) === -1) {
      state.ledgerMonth = keys[0];   // newest month
    }

    var ledger = C.monthLedger(state.entries, state.ledgerMonth);

    $('#entries-heading').textContent = ledger.label;
    $('#ledger-income').textContent = formatMoney(ledger.pnl.revenue.total);
    $('#ledger-costs').textContent = formatMoney(ledger.pnl.costs.total);

    var netNode = $('#ledger-net');
    netNode.textContent = formatMoney(ledger.pnl.net, { showPlus: true });
    netNode.classList.toggle('is-loss', ledger.pnl.net < 0);

    var count = ledger.entries.length;
    var countNode = $('#entries-hint');
    if (countNode) {
      countNode.textContent = count
        ? count + (count === 1 ? ' record' : ' records') + ' in ' + ledger.label +
          ' \u00B7 tap one to edit or delete it.'
        : 'No records in ' + ledger.label + ' yet.';
    }

    fillMonthSelect('#ledger-month-select', keys, state.ledgerMonth);

    // can't go past the newest month (that is "this month"); can go back to
    // the oldest month that has any data
    var newest = keys[0];
    $('#btn-ledger-next').disabled = state.ledgerMonth >= newest;
    $('#btn-ledger-prev').disabled = state.ledgerMonth <= keys[keys.length - 1];

    if (ledger.isEmpty) {
      host.appendChild(el('p', 'list-empty',
        'Nothing recorded in ' + ledger.label + '. Tap + to add a record.'));
      return;
    }

    ledger.days.forEach(function (day) {
      host.appendChild(buildDayGroup(day));
    });
  }

  /** One day: a header strip with the date and the day's totals, then rows. */
  function buildDayGroup(day) {
    var wrap = el('section', 'day-group');

    var head = el('div', 'day-head');
    var dateBits = C.dateParts(day.date);

    var dateBox = el('div', 'day-date');
    dateBox.appendChild(el('span', 'day-num', String(parseInt(day.date.slice(8, 10), 10))));
    var dow = el('span', 'day-dow', dateBits.dowShort);
    if (day.date === C.todayIso()) dow.classList.add('is-today');
    dateBox.appendChild(dow);
    head.appendChild(dateBox);

    // income and expense for the day, right-aligned like a money app
    var inNode = el('span', 'day-in',
      day.pnl.revenue.total ? formatMoney(day.pnl.revenue.total) : '\u2014');
    var outNode = el('span', 'day-out',
      day.pnl.costs.total ? formatMoney(day.pnl.costs.total) : '\u2014');
    head.appendChild(inNode);
    head.appendChild(outNode);

    var netNode = el('span', 'day-net' + (day.pnl.net < 0 ? ' is-loss' : ''),
      formatMoney(day.pnl.net, { showPlus: true }));
    head.appendChild(netNode);

    wrap.appendChild(head);

    var list = el('ul', 'entry-list');
    var LIMIT = 40;   // a single day with more than this is already unusual
    day.entries.slice(0, LIMIT).forEach(function (entry, index) {
      list.appendChild(buildEntryRow(entry, index));
    });
    if (day.entries.length > LIMIT) {
      list.appendChild(el('li', 'list-empty',
        'Showing ' + LIMIT + ' of ' + day.entries.length + '. Export to CSV for the rest.'));
    }
    wrap.appendChild(list);

    return wrap;
  }

  /** One tappable record row. */
  function buildEntryRow(entry, index) {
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
    renderChart(ledger.entries, { from: ledger.from, to: ledger.to });
    renderBestDays(ledger);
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
    // custom expense names are derived from the data, so rebuild the chips
    buildExpenseChips();
    // Keep the statement month valid: if its records were all deleted,
    // fall back to the newest month that still has data.
    if (!state.statementMonth) state.statementMonth = initialMonthKey();
    renderStatement();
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
    var moved = state.ledgerMonth !== savedMonth;
    state.ledgerMonth = savedMonth;
    state.statsMonth = savedMonth;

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

  function handleDelete() {
    if (!state.editingId) return;

    var entry = state.entries.filter(function (e) { return e.id === state.editingId; })[0];
    if (!entry) { closeModal(); return; }

    var ok = window.confirm(
      'Delete this record?\n\n' +
      C.CATEGORY[entry.type].short +
      (entry.expenseType ? ' - ' + entry.expenseType : '') +
      '\n' + formatMoney(entry.paise) + '\n' + prettyDate(entry.date)
    );
    if (!ok) return;

    state.entries = state.entries.filter(function (e) {
      return e.id !== state.editingId;
    });
    saveEntries();
    closeModal();
    refresh();
    toast('Record deleted');
  }

  /* ================================================================ *
   * Export / backup / restore
   * ================================================================ */

  function download(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // revoke a little later so the download reliably starts on iOS
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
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
    toast('Backup downloaded');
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
   * Screens (Records / Stats / Month sheet)
   * ================================================================ */

  function showScreen(name) {
    if (['ledger', 'stats', 'statement'].indexOf(name) === -1) return;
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

    // a fresh screen should start at the top, not mid-scroll. Guarded: some
    // embedded browsers (and test DOMs) do not implement scrolling.
    if (typeof window.scrollTo === 'function') {
      try { window.scrollTo(0, 0); } catch (e) { /* not scrollable */ }
    }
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
    $('#btn-backup').addEventListener('click', backup);
    $('#btn-export-all').addEventListener('click', exportAllCsv);
    $('#btn-wipe').addEventListener('click', wipeAll);
    $('#input-restore').addEventListener('change', function (evt) {
      var file = evt.target.files && evt.target.files[0];
      if (file) restore(file);
    });

    // Escape closes whichever sheet is open
    document.addEventListener('keydown', function (evt) {
      if (evt.key !== 'Escape') return;
      if (!$('#modal').hidden) closeModal();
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

    // ledger month switcher
    $('#btn-ledger-prev').addEventListener('click', function () { stepMonth('ledgerMonth', -1); });
    $('#btn-ledger-next').addEventListener('click', function () { stepMonth('ledgerMonth', 1); });
    $('#ledger-month-select').addEventListener('change', function (evt) {
      state.ledgerMonth = evt.target.value;
      renderLedger();
    });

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
