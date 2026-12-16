/*
 * Madhina Rice Mill - calculation engine
 * ---------------------------------------
 * Pure functions only: no DOM, no storage. This makes the money maths
 * independently testable (see tests/calc.test.mjs).
 *
 * MONEY RULE: every amount is stored and computed as an INTEGER number of
 * paise (1 rupee = 100 paise). Rupees are only converted at the edges, for
 * input parsing and display. This is why totals never drift by a paisa
 * (0.1 + 0.2 !== 0.3 in floating point; 10 + 20 === 30 in integers).
 */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Categories
   * ------------------------------------------------------------------ */

  var EXPENSE_TYPES = ['Electricity', 'Mechanic', 'Service', 'Travel', 'Other'];

  // The chip that unlocks a free-text name of the user's own.
  var CUSTOM_EXPENSE_TYPE = 'Other';

  // Longest custom expense label we accept, so a chip never breaks the layout.
  var MAX_CUSTOM_EXPENSE_LEN = 24;

  var CATEGORY = {
    'sale': {
      key: 'sale', label: 'Rice Mill Sales', short: 'Sales',
      kind: 'revenue', icon: '\uD83C\uDF3E', hint: 'Total amount taken for the day'
    },
    'husk-sell': {
      key: 'husk-sell', label: 'Husk Sold', short: 'Husk sale',
      kind: 'revenue', icon: '\uD83E\uDD5C', hint: 'Money received for rice husk'
    },
    'oilcake-sell': {
      key: 'oilcake-sell', label: 'Oil Cake Sold', short: 'Oil cake',
      kind: 'revenue', icon: '\uD83E\uDD65', hint: 'Money received for coconut oil cake'
    },
    'husk-buy': {
      key: 'husk-buy', label: 'Husk Bought', short: 'Husk buy',
      kind: 'cost', icon: '\uD83E\uDDFA', hint: 'Money paid for rice husk'
    },
    'expense': {
      key: 'expense', label: 'Expense', short: 'Expense',
      kind: 'cost', icon: '\uD83E\uDDFE', hint: 'Electricity, mechanic, service, travel'
    }
  };

  var CATEGORY_ORDER = ['sale', 'husk-sell', 'oilcake-sell', 'husk-buy', 'expense'];

  /**
   * Which entry types ask for a quantity, and whether a rate is needed.
   *
   *   husk-sell / husk-buy -> quantity + rate  (amount = qty x rate)
   *   oilcake-sell         -> quantity only    (amount entered directly)
   *   everything else      -> amount only
   *
   * Quantities are kilograms. Rates are paise per kg.
   */
  var MEASURE = {
    'husk-sell':    { qty: true, rate: true,  unit: 'kg', qtyLabel: 'Quantity of husk sold' },
    'husk-buy':     { qty: true, rate: true,  unit: 'kg', qtyLabel: 'Quantity of husk bought' },
    'oilcake-sell': { qty: true, rate: false, unit: 'kg', qtyLabel: 'Quantity of oil cake sold' }
  };

  function measureFor(type) {
    return MEASURE[type] || null;
  }

  /* ------------------------------------------------------------------ *
   * Money parsing / formatting
   * ------------------------------------------------------------------ */

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /**
   * Parse user input into an exact integer paise value.
   * Accepts: "1250", "1,250", " 1250.5 ", "₹1,250.50"
   * Rejects: empty, negative, non-numeric, more than 2 decimals.
   * Returns null when invalid (caller decides how to complain).
   */
  function parseAmountToPaise(input) {
    if (input === null || input === undefined) return null;

    if (typeof input === 'number') {
      if (!isFinite(input) || input < 0) return null;
      // Round only at the boundary; stored value is an integer afterwards.
      return Math.round(input * 100);
    }

    var s = String(input).trim().replace(/[\u20B9,\s]/g, '');
    if (s === '') return null;
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;

    var parts = s.split('.');
    var rupees = parseInt(parts[0], 10);
    var paise = parts.length > 1 ? parseInt((parts[1] + '00').slice(0, 2), 10) : 0;
    return rupees * 100 + paise;
  }

  /* ------------------------------------------------------------------ *
   * Quantity and rate
   * ------------------------------------------------------------------ */

  /**
   * Parse a quantity (kilograms) or a rate (rupees per kg).
   *
   * Quantities accept up to 3 decimals (grams); rates up to 2 (paise).
   * Returns a NUMBER in the stored base unit:
   *   quantity -> kilograms, as a float (3dp)
   *   rate     -> paise per kg, as an integer
   * Returns null when invalid.
   *
   * Multiplication by 1000 then rounding avoids binary-float error at the
   * boundary (0.1 kg must be exactly 100 g, not 99.99999 g).
   */
  function parseDecimalInput(input, maxDecimals) {
    if (input === null || input === undefined) return null;

    var s = String(input).trim().replace(/[\u20B9,\s]/g, '');
    if (s === '') return null;

    var re = maxDecimals === 3 ? /^\d+(\.\d{1,3})?$/ : /^\d+(\.\d{1,2})?$/;
    if (!re.test(s)) return null;

    var parts = s.split('.');
    var whole = parseInt(parts[0], 10);
    var fracStr = (parts[1] || '');
    var denom = Math.pow(10, maxDecimals);
    var frac = fracStr === ''
      ? 0
      : parseInt((fracStr + new Array(maxDecimals + 1).join('0')).slice(0, maxDecimals), 10);

    if (!isFinite(whole) || !isFinite(frac)) return null;
    return whole + frac / denom;
  }

  /** Quantity in kilograms, up to 3 decimal places. */
  function parseQuantity(input) {
    return parseDecimalInput(input, 3);
  }

  /** Rate in whole paise per kg (integers, like every other money value). */
  function parseRatePaise(input) {
    var v = parseDecimalInput(input, 2);
    if (v === null) return null;
    return Math.round(v * 100);
  }

  /** 125000 paise/kg -> "₹1,250.00" */
  function formatRate(paisePerKg) {
    return formatPaise(paisePerKg);
  }

  /**
   * Quantity in kg -> human string with no trailing zeros.
   *   1250     -> "1,250"
   *   1250.5   -> "1,250.5"
   *   0.75     -> "0.75"
   */
  function formatQuantity(kg) {
    if (kg === null || kg === undefined || !isFinite(kg)) return '';
    var rounded = Math.round(kg * 1000) / 1000;
    var s = String(rounded);
    if (s.indexOf('.') > -1) {
      s = s.replace(/0+$/, '').replace(/\.$/, '');
    }
    var parts = s.split('.');
    parts[0] = groupIndian(parts[0]);
    return parts.join('.');
  }

  /**
   * amount = quantity_kg x rate_paise_per_kg
   *
   * The product is rounded exactly once, to whole paise. ratePaise is an
   * integer and qtyKg has at most 3 decimals, so the only imprecision is the
   * unavoidable sub-paisa remainder, which is rounded rather than truncated.
   */
  function amountFromQtyRate(qtyKg, ratePaise) {
    if (qtyKg === null || qtyKg === undefined || !isFinite(qtyKg) || qtyKg <= 0) return null;
    if (ratePaise === null || ratePaise === undefined || !isFinite(ratePaise) || ratePaise < 0) return null;
    return Math.round(qtyKg * ratePaise);
  }

  /** Indian digit grouping: 1234567 -> "12,34,567" */
  function groupIndian(intStr) {
    if (intStr.length <= 3) return intStr;
    var last3 = intStr.slice(-3);
    var rest = intStr.slice(0, -3);
    rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    return rest + ',' + last3;
  }

  /**
   * Format integer paise for display.
   * opts.withSymbol = false -> no rupee sign
   * opts.showPlus    = true  -> prefix positive values with "+"
   */
  function formatPaise(paise, opts) {
    opts = opts || {};
    var n = Math.round(paise) || 0;
    var neg = n < 0;
    var abs = Math.abs(n);
    var rupees = Math.floor(abs / 100);
    var frac = abs % 100;

    var s = groupIndian(String(rupees)) + '.' + pad2(frac);
    if (opts.withSymbol !== false) s = '\u20B9' + s;
    if (neg) return '-' + s;
    if (opts.showPlus && n > 0) return '+' + s;
    return s;
  }

  /* ------------------------------------------------------------------ *
   * Dates (all dates are plain "YYYY-MM-DD" strings -> no timezone bugs)
   * ------------------------------------------------------------------ */

  function isoFromLocalDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function todayIso(now) {
    return isoFromLocalDate(now ? new Date(now) : new Date());
  }

  function isValidIso(iso) {
    return typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) &&
      !isNaN(Date.parse(iso + 'T00:00:00Z'));
  }

  function addDaysIso(iso, days) {
    var d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function daysBetweenIso(from, to) {
    return Math.round(
      (Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000
    );
  }

  function monthBounds(iso) {
    var y = parseInt(iso.slice(0, 4), 10);
    var m = parseInt(iso.slice(5, 7), 10);
    var first = y + '-' + pad2(m) + '-01';
    var lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from: first, to: y + '-' + pad2(m) + '-' + pad2(lastDay) };
  }

  /**
   * Named report ranges. `all` returns null: the UI derives it from the data.
   */
  function presetRange(key, today) {
    var t = today || todayIso();
    switch (key) {
      case 'today':      return { from: t, to: t };
      case 'yesterday':  return { from: addDaysIso(t, -1), to: addDaysIso(t, -1) };
      case 'last7':      return { from: addDaysIso(t, -6), to: t };
      case 'thisMonth':  return monthBounds(t);
      case 'lastMonth':  return monthBounds(addDaysIso(t.slice(0, 8) + '01', -1));
      case 'all':        return null;
      default:           return null;
    }
  }

  /* ------------------------------------------------------------------ *
   * Filtering
   * ------------------------------------------------------------------ */

  /** Inclusive on both ends. Entries outside [from, to] are dropped. */
  function filterByRange(entries, from, to) {
    return entries.filter(function (e) {
      return e.date >= from && e.date <= to;
    });
  }

  function boundsOf(entries) {
    if (!entries.length) return null;
    var min = entries[0].date;
    var max = entries[0].date;
    for (var i = 1; i < entries.length; i++) {
      if (entries[i].date < min) min = entries[i].date;
      if (entries[i].date > max) max = entries[i].date;
    }
    return { from: min, to: max };
  }

  /* ------------------------------------------------------------------ *
   * Custom expense names
   * ------------------------------------------------------------------ */

  /**
   * Clean a user-typed expense name so it cannot break a chip or a CSV:
   * collapse whitespace, cap the length, and drop a trailing colon.
   * Returns '' when there is nothing usable, which the caller treats as
   * "fall back to Other".
   */
  function sanitizeExpenseLabel(input) {
    if (input === null || input === undefined) return '';
    var s = String(input).replace(/\s+/g, ' ').trim().replace(/:+$/, '').trim();
    if (s === '') return '';
    return s.slice(0, MAX_CUSTOM_EXPENSE_LEN);
  }

  /* ------------------------------------------------------------------ *
   * The P&L itself
   * ------------------------------------------------------------------ */

  /**
   * Revenue = mill sales + husk sold + oil cake sold
   * Costs   = husk bought + all expenses
   * Net     = revenue - costs
   *
   * Nothing is double counted and husk buy/sell are kept on separate sides,
   * so the report shows true gross figures as well as the net result.
   */
  function computePnl(entries) {
    var revenue = { sale: 0, huskSell: 0, oilcakeSell: 0, total: 0 };
    var costs = { huskBuy: 0, expense: 0, byExpenseType: {}, total: 0 };

    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      var p = e.paise | 0; // integer paise, already validated on entry

      switch (e.type) {
        case 'sale':
          revenue.sale += p;
          break;
        case 'husk-sell':
          revenue.huskSell += p;
          break;
        case 'oilcake-sell':
          revenue.oilcakeSell += p;
          break;
        case 'husk-buy':
          costs.huskBuy += p;
          break;
        case 'expense':
          costs.expense += p;
          // A custom name (typed by the user) is used as-is; otherwise the
          // standard chip name, defaulting to Other.
          var t = sanitizeExpenseLabel(e.expenseType) || CUSTOM_EXPENSE_TYPE;
          costs.byExpenseType[t] = (costs.byExpenseType[t] || 0) + p;
          break;
        default:
          // Unknown type: ignore rather than silently miscount the P&L.
          break;
      }
    }

    revenue.total = revenue.sale + revenue.huskSell + revenue.oilcakeSell;
    costs.total = costs.huskBuy + costs.expense;

    var net = revenue.total - costs.total;
    var margin = revenue.total > 0 ? (net / revenue.total) * 100 : null;

    return {
      revenue: revenue,
      costs: costs,
      net: net,
      margin: margin,
      count: entries.length
    };
  }

  /* ------------------------------------------------------------------ *
   * Daily series
   * ------------------------------------------------------------------ */

  /**
   * Day-by-day breakdown with empty days filled in, so the report has no
   * confusing gaps. `cap` guards against an "all time" range exploding.
   */
  function dailySeries(entries, from, to, cap) {
    var limit = cap || 400;
    var span = daysBetweenIso(from, to) + 1;
    if (span <= 0) return [];

    var buckets = {};
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (e.date < from || e.date > to) continue;
      if (!buckets[e.date]) buckets[e.date] = [];
      buckets[e.date].push(e);
    }

    var out = [];
    var start = Math.max(0, span - limit); // keep the most recent days
    for (var d = 0; d < span; d++) {
      if (d < start) continue;
      var date = addDaysIso(from, d);
      var rows = buckets[date] || [];
      var pnl = computePnl(rows);

      // quantities are summed separately from money
      var qty = { huskSellQty: 0, huskBuyQty: 0, oilcakeSellQty: 0 };
      for (var r = 0; r < rows.length; r++) {
        var row = rows[r];
        if (typeof row.qtyKg !== 'number') continue;
        if (row.type === 'husk-sell') qty.huskSellQty += row.qtyKg;
        else if (row.type === 'husk-buy') qty.huskBuyQty += row.qtyKg;
        else if (row.type === 'oilcake-sell') qty.oilcakeSellQty += row.qtyKg;
      }

      out.push({
        date: date,
        revenue: pnl.revenue.total,
        costs: pnl.costs.total,
        net: pnl.net,
        count: rows.length,
        // per-category detail, so a printed statement needs no extra pass
        sale: pnl.revenue.sale,
        huskSell: pnl.revenue.huskSell,
        oilcakeSell: pnl.revenue.oilcakeSell,
        huskBuy: pnl.costs.huskBuy,
        expense: pnl.costs.expense,
        huskSellQty: Math.round(qty.huskSellQty * 1000) / 1000,
        huskBuyQty: Math.round(qty.huskBuyQty * 1000) / 1000,
        oilcakeSellQty: Math.round(qty.oilcakeSellQty * 1000) / 1000
      });
    }
    return out;
  }

  /* ------------------------------------------------------------------ *
   * CSV export
   * ------------------------------------------------------------------ */

  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  /** Raw, audit-friendly export of every line in the range. */
  function toCsv(entries) {
    var header = ['Date', 'Type', 'Expense Type', 'Quantity (kg)',
                  'Rate (Rs/kg)', 'Amount (Rs)', 'Note'];
    var lines = [header.map(csvCell).join(',')];

    var sorted = entries.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });

    for (var i = 0; i < sorted.length; i++) {
      var e = sorted[i];
      var cat = CATEGORY[e.type];
      lines.push([
        e.date,
        cat ? cat.label : e.type,
        e.expenseType || '',
        typeof e.qtyKg === 'number' ? (Math.round(e.qtyKg * 1000) / 1000).toFixed(3) : '',
        typeof e.ratePaise === 'number' ? (e.ratePaise / 100).toFixed(2) : '',
        (e.paise / 100).toFixed(2),
        e.note || ''
      ].map(csvCell).join(','));
    }
    return lines.join('\r\n');
  }

  /* ------------------------------------------------------------------ *
   * Monthly statement
   * ------------------------------------------------------------------ */

  /** 'YYYY-MM-DD' -> 'YYYY-MM' */
  function monthKeyOf(iso) {
    return typeof iso === 'string' ? iso.slice(0, 7) : '';
  }

  /** 'YYYY-MM' -> { from, to } covering the whole month */
  function monthKeyBounds(key) {
    return monthBounds(key + '-01');
  }

  var MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June',
                    'July', 'August', 'September', 'October', 'November', 'December'];

  var DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /**
   * Split an ISO date into the bits a day header needs. Computed from the
   * calendar, not from Date parsing quirks: 'YYYY-MM-DD' is parsed as UTC
   * midnight, so getUTCDay() is the correct weekday everywhere.
   *
   * dateParts('2026-12-02') -> { day: 2, dow: 3, dowShort: 'Wed', monthKey }
   */
  function dateParts(iso) {
    var t = Date.parse(iso + 'T00:00:00Z');
    var dow = isNaN(t) ? 0 : new Date(t).getUTCDay();
    return {
      day: parseInt(iso.slice(8, 10), 10),
      dow: dow,
      dowShort: DOW_SHORT[dow],
      monthKey: iso.slice(0, 7)
    };
  }

  /** 'YYYY-MM' -> 'December 2026' */
  function monthLabelLong(key) {
    var y = key.slice(0, 4);
    var m = parseInt(key.slice(5, 7), 10);
    return MONTH_LONG[m - 1] + ' ' + y;
  }

  function shiftMonthKey(key, delta) {
    var y = parseInt(key.slice(0, 4), 10);
    var m = parseInt(key.slice(5, 7), 10) - 1 + delta;
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    return y + '-' + pad2(m + 1);
  }

  /**
   * The months a ledger can be shown for, newest first.
   *
   * Deliberately NOT derived from the data alone: a month with no records yet
   * must still be reachable, otherwise "this month" would be missing from the
   * switcher until the first entry was saved. So the span runs from the oldest
   * record (or today) up to today, always including today's month.
   */
  function monthKeysUpTo(entries, today) {
    var t = today || todayIso();
    var newest = monthKeyOf(t);
    var keys = monthsWithData(entries);
    var oldest = keys.length ? keys[keys.length - 1] : newest;
    if (oldest > newest) oldest = newest;          // future-dated record
    var out = [];
    var key = newest;
    var guard = 0;
    while (key >= oldest && guard < 600) {          // 50 years is plenty
      out.push(key);
      key = shiftMonthKey(key, -1);
      guard++;
    }
    return out;
  }

  /**
   * Group entries into a month ledger: one block per day that has records,
   * newest day first. Each day carries its own P&L plus the entries in it,
   * which is exactly what the daily ledger screen renders.
   */
  function monthLedger(entries, key) {
    var bounds = monthKeyBounds(key);
    var inMonth = filterByRange(entries, bounds.from, bounds.to).slice();

    inMonth = sortNewestFirst(inMonth);

    var days = [];
    var byDate = {};
    for (var i = 0; i < inMonth.length; i++) {
      var e = inMonth[i];
      if (!byDate[e.date]) {
        byDate[e.date] = { date: e.date, entries: [], pnl: null };
        days.push(byDate[e.date]);
      }
      byDate[e.date].entries.push(e);
    }
    for (var j = 0; j < days.length; j++) {
      days[j].pnl = computePnl(days[j].entries);
    }

    return {
      monthKey: key,
      label: monthLabelLong(key),
      from: bounds.from,
      to: bounds.to,
      days: days,
      entries: inMonth,
      pnl: computePnl(inMonth),
      isEmpty: inMonth.length === 0
    };
  }

  /**
   * Newest first: by date, then by when it was entered.
   *
   * Two records saved in the same millisecond used to tie on createdAt and
   * fall back to insertion order, so the list could show an older entry at
   * the top. The index in `source` breaks the tie, so the result is stable
   * and always points the same way.
   */
  function newestFirst(a, b) {
    if (a.entry.date !== b.entry.date) return a.entry.date < b.entry.date ? 1 : -1;
    var ca = a.entry.createdAt || 0;
    var cb = b.entry.createdAt || 0;
    if (ca !== cb) return cb - ca;
    return b.index - a.index;
  }

  /** Sort entries newest-first (non-destructive). */
  function sortNewestFirst(entries) {
    return entries
      .map(function (entry, index) { return { entry: entry, index: index }; })
      .sort(newestFirst)
      .map(function (w) { return w.entry; });
  }

  /** Short label for a date inside a report: 'Mon, 02 Nov 2026'. */
  var DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MON_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                   'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function reportDateLabel(iso) {
    var p = dateParts(iso);
    return p.dowShort + ', ' + iso.slice(8, 10) + ' ' + MON_SHORT[parseInt(iso.slice(5, 7), 10) - 1] +
      ' ' + iso.slice(0, 4);
  }

  /**
   * Same date without the year - for a table whose heading already says
   * which year it is. Keeps the Date column from being truncated.
   */
  function reportDateShort(iso) {
    var p = dateParts(iso);
    return p.dowShort + ', ' + iso.slice(8, 10) + ' ' + MON_SHORT[parseInt(iso.slice(5, 7), 10) - 1];
  }

  /**
   * Everything a report needs for an arbitrary date range: the same shape
   * monthlyReport() produces, so the screen and the PDF share one code path
   * instead of two that can drift apart.
   *
   * `cap` guards against a pathological range (say ten years) building
   * hundreds of rows in a phone's memory.
   */
  function rangeReport(entries, from, to, cap) {
    var limit = cap || 400;
    var inRange = filterByRange(entries, from, to);
    var pnl = computePnl(inRange);

    var series = dailySeries(inRange, from, to, limit);
    var days = series.filter(function (d) { return d.count > 0; });

    // one label per day, built once - the PDF draws it in every row
    var rows = days.map(function (d) {
      return {
        date: d.date,
        dateLabel: reportDateLabel(d.date),
        dateShort: reportDateShort(d.date),
        sale: d.sale,
        huskSell: d.huskSell,
        oilcakeSell: d.oilcakeSell,
        huskBuy: d.huskBuy,
        expense: d.expense,
        net: d.net,
        huskSellQty: d.huskSellQty,
        huskBuyQty: d.huskBuyQty,
        oilcakeSellQty: d.oilcakeSellQty
      };
    });

    var totals = { huskSellQty: 0, huskBuyQty: 0, oilcakeSellQty: 0 };
    for (var i = 0; i < rows.length; i++) {
      totals.huskSellQty += rows[i].huskSellQty;
      totals.huskBuyQty += rows[i].huskBuyQty;
      totals.oilcakeSellQty += rows[i].oilcakeSellQty;
    }
    totals.huskSellQty = Math.round(totals.huskSellQty * 1000) / 1000;
    totals.huskBuyQty = Math.round(totals.huskBuyQty * 1000) / 1000;
    totals.oilcakeSellQty = Math.round(totals.oilcakeSellQty * 1000) / 1000;

    return {
      from: from,
      to: to,
      label: rangeLabel(from, to),
      rows: rows,
      pnl: pnl,
      totals: totals,
      dayCount: rows.length,
      isEmpty: inRange.length === 0
    };
  }

  /** 'November 2026', or '02 Nov 2026 - 14 Nov 2026' for a custom range. */
  function rangeLabel(from, to) {
    var sameMonth = monthKeyOf(from) === monthKeyOf(to);

    if (sameMonth) {
      var name = monthLabelLong(monthKeyOf(from));

      // the whole month
      if (from === monthBounds(from).from && to === monthBounds(to).to) return name;

      // the month so far - the common case when sharing this month's figures
      if (from === monthBounds(from).from) {
        return name + ' (to ' + to.slice(8, 10) + ' ' +
          MON_SHORT[parseInt(to.slice(5, 7), 10) - 1] + ')';
      }
    }

    if (from === to) return reportDateLabel(from);
    return reportDateLabel(from) + ' to ' + reportDateLabel(to);
  }

  /* ---------------- the three business lines ---------------- */

  /**
   * The mill earns in three separate businesses, and a single net figure hides
   * which of them is working. Each line is defined by which record types feed
   * it, so a record can never be counted twice or dropped:
   *
   *   Rice  : sale (money in)          - nothing
   *   Husk  : husk-sell (money in)     - husk-buy (money out)
   *   Cake  : oilcake-sell (money in)  - nothing
   *
   * Husk buying and selling are both on the Husk line, because that is the one
   * place where the trade in husk can be judged on its own: what came in, what
   * went out, and what was kept. Rice then shows the milling side alone.
   *
   * Because husk-buy is still counted exactly once, the three lines continue to
   * add up to the overall P&L - huskDetail() and lineReports() both check it.
   */
  var LINES = [
    {
      key: 'rice',
      name: 'Rice',
      subtitle: 'Paddy milled and sold',
      icon: '\uD83C\uDF3E',
      inTypes: ['sale'],
      outTypes: [],
      takesNoInput: null
    },
    {
      key: 'husk',
      name: 'Husk',
      subtitle: 'Rice husk sold',
      icon: '\uD83E\uDD5C',
      inTypes: ['husk-sell'],
      outTypes: ['husk-buy'],
      takesNoInput: null
    },
    {
      key: 'cake',
      name: 'Oil cake',
      subtitle: 'Coconut oil cake sold',
      icon: '\uD83E\uDD65',
      inTypes: ['oilcake-sell'],
      outTypes: [],
      takesNoInput: 'no money is paid out for oil cake on its own'
    }
  ];

  var LINE_BY_KEY = {};
  LINES.forEach(function (l) { LINE_BY_KEY[l.key] = l; });

  /**
   * One business line over a date range: money in, money out, net, margin,
   * quantities moved, and the day-by-day series so a report can chart it.
   */
  function lineReport(entries, lineKey, from, to) {
    var line = LINE_BY_KEY[lineKey];
    if (!line) return null;

    var inRange = filterByRange(entries, from, to);
    var mine = [];

    for (var i = 0; i < inRange.length; i++) {
      var e = inRange[i];
      if (line.inTypes.indexOf(e.type) !== -1 || line.outTypes.indexOf(e.type) !== -1) {
        mine.push(e);
      }
    }

    var pnl = computePnl(mine);

    var moneyIn = pnl.revenue.total;
    var moneyOut = pnl.costs.total;
    var net = moneyIn - moneyOut;
    var margin = moneyIn > 0 ? (net / moneyIn) * 100 : null;

    // quantities, for the lines that move things
    var qty = { huskSellQty: 0, huskBuyQty: 0, oilcakeSellQty: 0 };
    var unitsSold = 0;
    for (var j = 0; j < mine.length; j++) {
      var m = mine[j];
      if (typeof m.qtyKg !== 'number') continue;
      if (m.type === 'husk-sell') { qty.huskSellQty += m.qtyKg; unitsSold += m.qtyKg; }
      else if (m.type === 'husk-buy') qty.huskBuyQty += m.qtyKg;
      else if (m.type === 'oilcake-sell') { qty.oilcakeSellQty += m.qtyKg; unitsSold += m.qtyKg; }
    }

    var report = rangeReport(mine, from, to);

    return {
      key: line.key,
      name: line.name,
      subtitle: line.subtitle,
      icon: line.icon,
      takesNoInput: line.takesNoInput,
      from: from,
      to: to,
      label: rangeLabel(from, to),
      moneyIn: moneyIn,
      moneyOut: moneyOut,
      net: net,
      margin: margin,
      entries: mine,
      count: mine.length,
      days: report.rows,
      dayCount: report.rows.length,
      isEmpty: mine.length === 0,
      ratePerKg: unitsSold > 0 ? Math.round(moneyIn / unitsSold) : null,
      quantity: {
        huskSellQty: Math.round(qty.huskSellQty * 1000) / 1000,
        huskBuyQty: Math.round(qty.huskBuyQty * 1000) / 1000,
        oilcakeSellQty: Math.round(qty.oilcakeSellQty * 1000) / 1000
      }
    };
  }

  /**
   * The husk trade in full: what was bought, what was sold, and what was kept.
   *
   * Buying and selling husk are deliberately NOT netted into a single figure
   * anywhere in this app, because the two tell you different things: buying at
   * a low rate is good, selling at a high rate is good, and only seeing both
   * lets you judge the trade. This report puts them side by side, with the
   * quantities and the rate achieved on each side, plus the spread between the
   * average buying rate and the average selling rate.
   */
  function huskDetail(entries, from, to) {
    var inRange = filterByRange(entries, from, to);
    var bought = [];
    var sold = [];

    for (var i = 0; i < inRange.length; i++) {
      if (inRange[i].type === 'husk-buy') bought.push(inRange[i]);
      else if (inRange[i].type === 'husk-sell') sold.push(inRange[i]);
    }

    function side(rows) {
      var paise = 0;
      var qty = 0;
      var withRate = 0;
      var noQty = 0;

      for (var j = 0; j < rows.length; j++) {
        var r = rows[j];
        paise += (r.paise | 0);
        if (typeof r.qtyKg === 'number' && r.qtyKg > 0) {
          qty += r.qtyKg;
          if (typeof r.ratePaise === 'number') withRate++;
        } else {
          noQty++;
        }
      }

      qty = Math.round(qty * 1000) / 1000;

      return {
        count: rows.length,
        paise: paise,
        qtyKg: qty,
        // money actually divided by kilos actually moved - never an average of
        // the recorded rates, which would be thrown off by one odd delivery
        avgRatePaise: qty > 0 ? Math.round(paise / qty) : null,
        recordsWithNoQuantity: noQty
      };
    }

    var buy = side(bought);
    var sell = side(sold);

    // the spread only means something when both sides moved husk
    var spreadPaise = (buy.avgRatePaise !== null && sell.avgRatePaise !== null)
      ? sell.avgRatePaise - buy.avgRatePaise
      : null;

    // The profit the trade actually earned, in two readable pieces:
    //   profit per 1 kg  = selling rate - buying rate
    //   profit on sold   = money received - what those kilos cost to buy
    // Both need a buy rate and a sold quantity; otherwise there is no
    // honest per-kilo figure to print.
    var profitPerKgPaise = spreadPaise;
    var cogsPaise = null;
    var profitOnSoldPaise = null;
    if (profitPerKgPaise !== null && sell.qtyKg > 0) {
      cogsPaise = Math.round(sell.qtyKg * buy.avgRatePaise);
      profitOnSoldPaise = sell.paise - cogsPaise;
    }

    var dayMap = {};
    function addDay(rows, field) {
      for (var k = 0; k < rows.length; k++) {
        var r = rows[k];
        if (!dayMap[r.date]) {
          dayMap[r.date] = {
            date: r.date,
            dateLabel: reportDateLabel(r.date),
            dateShort: reportDateShort(r.date),
            buyPaise: 0, buyQty: 0,
            sellPaise: 0, sellQty: 0
          };
        }
        var day = dayMap[r.date];
        day[field + 'Paise'] += (r.paise | 0);
        if (typeof r.qtyKg === 'number' && r.qtyKg > 0) day[field + 'Qty'] += r.qtyKg;
      }
    }
    addDay(bought, 'buy');
    addDay(sold, 'sell');

    var days = Object.keys(dayMap).sort().reverse().map(function (date) {
      var d = dayMap[date];
      d.buyQty = Math.round(d.buyQty * 1000) / 1000;
      d.sellQty = Math.round(d.sellQty * 1000) / 1000;
      d.netPaise = d.sellPaise - d.buyPaise;
      // what is still in stock: bought minus sold. Positive means bought
      // more than sold (still holding), negative means the shortfall came
      // out of stock held from an earlier period.
      d.qtyBalance = Math.round((d.buyQty - d.sellQty) * 1000) / 1000;
      return d;
    });

    return {
      from: from,
      to: to,
      label: rangeLabel(from, to),
      buy: buy,
      sell: sell,
      netPaise: sell.paise - buy.paise,
      // friendly aliases so this reads like the rest of the report family
      moneyIn: sell.paise,
      moneyOut: buy.paise,
      net: sell.paise - buy.paise,
      margin: sell.paise > 0 ? ((sell.paise - buy.paise) / sell.paise) * 100 : null,
      spreadPaise: spreadPaise,
      // what one kilo earned, and what the sold kilos earned in total
      profitPerKgPaise: profitPerKgPaise,
      cogsPaise: cogsPaise,
      profitOnSoldPaise: profitOnSoldPaise,
      // positive = still in stock, negative = sold more than bought
      qtyBalance: Math.round((buy.qtyKg - sell.qtyKg) * 1000) / 1000,
      days: days,
      dayCount: days.length,
      isEmpty: bought.length === 0 && sold.length === 0,
      allEntries: bought.concat(sold)
    };
  }

  /**
   * All-time husk stock: what was bought, what was sold, what is still
   * in the godown. Quantity only - the money lives on the Lines screen.
   * leftKg is bought minus sold: positive is stock on hand, negative is
   * the shortfall that came out of stock held from earlier periods.
   */
  function huskStock(entries) {
    var boughtKg = 0;
    var soldKg = 0;
    var buyCount = 0;
    var sellCount = 0;

    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      var kg = (typeof e.qtyKg === 'number' && e.qtyKg > 0) ? e.qtyKg : 0;
      if (e.type === 'husk-buy') { boughtKg += kg; buyCount++; }
      else if (e.type === 'husk-sell') { soldKg += kg; sellCount++; }
    }

    boughtKg = Math.round(boughtKg * 1000) / 1000;
    soldKg = Math.round(soldKg * 1000) / 1000;

    return {
      boughtKg: boughtKg,
      soldKg: soldKg,
      leftKg: Math.round((boughtKg - soldKg) * 1000) / 1000,
      buyCount: buyCount,
      sellCount: sellCount,
      isEmpty: buyCount === 0 && sellCount === 0
    };
  }

  /** All three lines at once, plus a reconciliation against the overall P&L. */
  function lineReports(entries, from, to) {
    var lines = LINES.map(function (l) { return lineReport(entries, l.key, from, to); });

    var total = {
      moneyIn: 0,
      moneyOut: 0,
      net: 0,
      count: 0
    };
    lines.forEach(function (l) {
      total.moneyIn += l.moneyIn;
      total.moneyOut += l.moneyOut;
      total.net += l.net;
      total.count += l.count;
    });

    // Expenses are the one thing no single line owns, so they are shown
    // separately. If the three lines plus expenses do not equal the overall
    // P&L, something is being double-counted or dropped, and `balanced` says so.
    var overall = computePnl(filterByRange(entries, from, to));
    var counted = filterByRange(entries, from, to).length;

    return {
      from: from,
      to: to,
      label: rangeLabel(from, to),
      lines: lines,
      total: total,
      overall: overall,
      expenses: overall.costs.expense,
      expensesByType: overall.costs.byExpenseType,
      balanced: total.moneyIn === overall.revenue.total &&
                total.moneyOut + overall.costs.expense === overall.costs.total,
      accountedEntries: counted
    };
  }

  /**
   * Money split into named buckets, largest first, for a pie/donut chart.
   * Returns integer paise with `pct` already worked out (0 when empty), so
   * the renderer never divides by zero.
   */
  function categorySplit(entries, side) {
    var pnl = computePnl(entries);
    var rows = [];

    if (side === 'costs') {
      rows.push({ key: 'husk-buy', label: 'Husk bought', icon: CATEGORY['husk-buy'].icon,
                  paise: pnl.costs.huskBuy });
      var byType = pnl.costs.byExpenseType;
      var names = Object.keys(byType).sort(function (a, b) { return byType[b] - byType[a]; });
      for (var i = 0; i < names.length; i++) {
        rows.push({ key: 'expense:' + names[i], label: names[i], icon: CATEGORY.expense.icon,
                    paise: byType[names[i]] });
      }
    } else {
      rows.push({ key: 'sale', label: 'Rice mill sales', icon: CATEGORY.sale.icon,
                  paise: pnl.revenue.sale });
      rows.push({ key: 'husk-sell', label: 'Husk sold', icon: CATEGORY['husk-sell'].icon,
                  paise: pnl.revenue.huskSell });
      rows.push({ key: 'oilcake-sell', label: 'Oil cake sold', icon: CATEGORY['oilcake-sell'].icon,
                  paise: pnl.revenue.oilcakeSell });
    }

    rows = rows.filter(function (r) { return r.paise > 0; });
    rows.sort(function (a, b) { return b.paise - a.paise; });

    var total = 0;
    for (var k = 0; k < rows.length; k++) total += rows[k].paise;
    for (var m = 0; m < rows.length; m++) {
      rows[m].pct = total > 0 ? (rows[m].paise / total) * 100 : 0;
    }

    return { rows: rows, total: total };
  }

  /** All 'YYYY-MM' keys that contain at least one entry, newest first. */
  function monthsWithData(entries) {
    var seen = {};
    for (var i = 0; i < entries.length; i++) {
      seen[monthKeyOf(entries[i].date)] = true;
    }
    return Object.keys(seen).sort().reverse();
  }

  /**
   * Everything needed to render or print one month:
   * per-category totals, expense split by type, day-by-day rows, and a few
   * figures a person actually asks about ("how many days did we run?").
   */
  function monthlyReport(entries, key) {
    var bounds = monthKeyBounds(key);
    var inMonth = filterByRange(entries, bounds.from, bounds.to);
    var pnl = computePnl(inMonth);

    var series = dailySeries(inMonth, bounds.from, bounds.to, 31);
    var days = series.filter(function (d) { return d.count > 0; });

    var bestDay = null;
    var worstDay = null;
    for (var i = 0; i < days.length; i++) {
      if (!bestDay || days[i].net > bestDay.net) bestDay = days[i];
      if (!worstDay || days[i].net < worstDay.net) worstDay = days[i];
    }

    var daysWorked = days.length;
    var avgNet = daysWorked > 0 ? Math.round(pnl.net / daysWorked) : 0;

    var totals = { huskSellQty: 0, huskBuyQty: 0, oilcakeSellQty: 0 };
    for (var j = 0; j < series.length; j++) {
      totals.huskSellQty += series[j].huskSellQty;
      totals.huskBuyQty += series[j].huskBuyQty;
      totals.oilcakeSellQty += series[j].oilcakeSellQty;
    }
    totals.huskSellQty = Math.round(totals.huskSellQty * 1000) / 1000;
    totals.huskBuyQty = Math.round(totals.huskBuyQty * 1000) / 1000;
    totals.oilcakeSellQty = Math.round(totals.oilcakeSellQty * 1000) / 1000;

    return {
      monthKey: key,
      label: monthLabelLong(key),
      totals: totals,
      from: bounds.from,
      to: bounds.to,
      pnl: pnl,
      days: days,
      daysWorked: daysWorked,
      bestDay: bestDay,
      worstDay: worstDay,
      avgNetPerWorkedDay: avgNet,
      isEmpty: inMonth.length === 0
    };
  }

  /**
   * CSV shaped like the printed statement: one row per day, then a totals
   * row. Useful for an accountant who works in a spreadsheet.
   */
  function monthlyReportCsv(report) {
    var header = ['Date', 'Sales', 'Husk sold', 'Oil cake sold',
                  'Husk bought', 'Expenses', 'Net',
                  'Husk sold (kg)', 'Husk bought (kg)', 'Oil cake sold (kg)'];
    var lines = [header.map(csvCell).join(',')];

    for (var i = 0; i < report.days.length; i++) {
      var d = report.days[i];
      lines.push([
        d.date,
        (d.sale / 100).toFixed(2),
        (d.huskSell / 100).toFixed(2),
        (d.oilcakeSell / 100).toFixed(2),
        (d.huskBuy / 100).toFixed(2),
        (d.expense / 100).toFixed(2),
        (d.net / 100).toFixed(2),
        d.huskSellQty ? (Math.round(d.huskSellQty * 1000) / 1000).toFixed(3) : '',
        d.huskBuyQty ? (Math.round(d.huskBuyQty * 1000) / 1000).toFixed(3) : '',
        d.oilcakeSellQty ? (Math.round(d.oilcakeSellQty * 1000) / 1000).toFixed(3) : ''
      ].map(csvCell).join(','));
    }

    // Totals row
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
    ].map(csvCell).join(','));

    return lines.join('\r\n');
  }

  /* ------------------------------------------------------------------ *
   * Export surface
   * ------------------------------------------------------------------ */

  var api = {
    EXPENSE_TYPES: EXPENSE_TYPES,
    CATEGORY: CATEGORY,
    CATEGORY_ORDER: CATEGORY_ORDER,

    MEASURE: MEASURE,
    CUSTOM_EXPENSE_TYPE: CUSTOM_EXPENSE_TYPE,
    MAX_CUSTOM_EXPENSE_LEN: MAX_CUSTOM_EXPENSE_LEN,

    measureFor: measureFor,
    parseAmountToPaise: parseAmountToPaise,
    parseQuantity: parseQuantity,
    parseRatePaise: parseRatePaise,
    amountFromQtyRate: amountFromQtyRate,
    formatRate: formatRate,
    formatQuantity: formatQuantity,
    sanitizeExpenseLabel: sanitizeExpenseLabel,
    formatPaise: formatPaise,
    groupIndian: groupIndian,

    isoFromLocalDate: isoFromLocalDate,
    todayIso: todayIso,
    isValidIso: isValidIso,
    addDaysIso: addDaysIso,
    daysBetweenIso: daysBetweenIso,
    monthBounds: monthBounds,
    presetRange: presetRange,

    filterByRange: filterByRange,
    boundsOf: boundsOf,
    computePnl: computePnl,
    dailySeries: dailySeries,
    toCsv: toCsv,

    monthKeyOf: monthKeyOf,
    monthKeyBounds: monthKeyBounds,
    monthLabelLong: monthLabelLong,
    shiftMonthKey: shiftMonthKey,
    monthsWithData: monthsWithData,
    dateParts: dateParts,
    monthKeysUpTo: monthKeysUpTo,
    monthLedger: monthLedger,
    categorySplit: categorySplit,
    rangeReport: rangeReport,
    LINES: LINES,
    lineReport: lineReport,
    lineReports: lineReports,
    huskDetail: huskDetail,
    huskStock: huskStock,
    sortNewestFirst: sortNewestFirst,
    rangeLabel: rangeLabel,
    reportDateLabel: reportDateLabel,
    reportDateShort: reportDateShort,
    monthlyReport: monthlyReport,
    monthlyReportCsv: monthlyReportCsv
  };

  root.RiceMillCalc = api;

  // Also expose for plain `require()` if someone ever wants it server-side.
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
