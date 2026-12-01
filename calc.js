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
          var t = e.expenseType || 'Other';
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
        expense: pnl.costs.expense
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
    var header = ['Date', 'Type', 'Expense Type', 'Amount (Rs)', 'Note'];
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

    return {
      monthKey: key,
      label: monthLabelLong(key),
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
                  'Husk bought', 'Expenses', 'Net'];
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
        (d.net / 100).toFixed(2)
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
      (p.net / 100).toFixed(2)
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

    parseAmountToPaise: parseAmountToPaise,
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
    monthlyReport: monthlyReport,
    monthlyReportCsv: monthlyReportCsv
  };

  root.RiceMillCalc = api;

  // Also expose for plain `require()` if someone ever wants it server-side.
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
