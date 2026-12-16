/*
 * Tests for the money/P&L engine. Run with:  node --test tests/
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import calc from '../calc.js';

const { parseAmountToPaise, formatPaise, computePnl, dailySeries, presetRange,
        filterByRange, addDaysIso, monthBounds, toCsv } = calc;

const R = (rupees) => rupees * 100; // helper: rupees -> paise

/* ---------------------------------------------------------------- *
 * Money parsing
 * ---------------------------------------------------------------- */

test('parses plain and decorated amounts', () => {
  assert.equal(parseAmountToPaise('1250'), R(1250));
  assert.equal(parseAmountToPaise('1,250'), R(1250));
  assert.equal(parseAmountToPaise(' 1250.5 '), 125050);
  assert.equal(parseAmountToPaise('1250.50'), 125050);
  assert.equal(parseAmountToPaise('\u20B91,250.50'), 125050);
  assert.equal(parseAmountToPaise('0'), 0);
  assert.equal(parseAmountToPaise('0.01'), 1);
});

test('rejects junk, negatives and over-precision', () => {
  for (const bad of ['', '   ', 'abc', '-5', '1.234', '1..2', '12x', null, undefined, NaN]) {
    assert.equal(parseAmountToPaise(bad), null, 'should reject ' + String(bad));
  }
});

test('integer paise never drifts (the 0.1 + 0.2 problem)', () => {
  // Adding 10000 amounts of 0.10 must be exactly 1000.00, not 999.9999...
  const one = parseAmountToPaise('0.10');
  let total = 0;
  for (let i = 0; i < 10000; i++) total += one;
  assert.equal(total, 100000);
  assert.equal(formatPaise(total), '\u20B91,000.00');
});

/* ---------------------------------------------------------------- *
 * Formatting
 * ---------------------------------------------------------------- */

test('formats with Indian digit grouping', () => {
  assert.equal(formatPaise(R(0)), '\u20B90.00');
  assert.equal(formatPaise(R(999)), '\u20B9999.00');
  assert.equal(formatPaise(R(12345)), '\u20B912,345.00');
  assert.equal(formatPaise(R(1234567)), '\u20B912,34,567.00');
  assert.equal(formatPaise(123456789), '\u20B912,34,567.89');
});

test('formats negatives and signed values', () => {
  assert.equal(formatPaise(-R(500)), '-\u20B9500.00');
  assert.equal(formatPaise(R(500), { showPlus: true }), '+\u20B9500.00');
  assert.equal(formatPaise(R(500)), '\u20B9500.00');
  assert.equal(formatPaise(R(500), { withSymbol: false }), '500.00');
});

/* ---------------------------------------------------------------- *
 * P&L correctness - the part that must never be wrong
 * ---------------------------------------------------------------- */

test('computes a full P&L across all five categories', () => {
  const entries = [
    { date: '2026-11-01', type: 'sale',        paise: R(10000) },
    { date: '2026-11-01', type: 'husk-sell',   paise: R(2000)  },
    { date: '2026-11-01', type: 'oilcake-sell',paise: R(1500)  },
    { date: '2026-11-01', type: 'husk-buy',    paise: R(800)   },
    { date: '2026-11-01', type: 'expense',     paise: R(700), expenseType: 'Electricity' }
  ];
  const p = computePnl(entries);

  assert.equal(p.revenue.sale, R(10000));
  assert.equal(p.revenue.huskSell, R(2000));
  assert.equal(p.revenue.oilcakeSell, R(1500));
  assert.equal(p.revenue.total, R(13500));

  assert.equal(p.costs.huskBuy, R(800));
  assert.equal(p.costs.expense, R(700));
  assert.equal(p.costs.total, R(1500));

  assert.equal(p.net, R(12000));
  assert.equal(p.count, 5);
});

test('husk buy and husk sell are NOT netted against each other', () => {
  // Selling husk is revenue; buying husk is a cost. Gross figures stay visible.
  const p = computePnl([
    { date: '2026-11-01', type: 'husk-sell', paise: R(5000) },
    { date: '2026-11-01', type: 'husk-buy',  paise: R(3000) }
  ]);
  assert.equal(p.revenue.huskSell, R(5000));
  assert.equal(p.costs.huskBuy, R(3000));
  assert.equal(p.net, R(2000));
});

test('groups expenses by type and keeps the breakdown', () => {
  const p = computePnl([
    { date: '2026-11-01', type: 'expense', paise: R(300), expenseType: 'Electricity' },
    { date: '2026-11-01', type: 'expense', paise: R(200), expenseType: 'Electricity' },
    { date: '2026-11-01', type: 'expense', paise: R(450), expenseType: 'Mechanic' },
    { date: '2026-11-01', type: 'expense', paise: R(100), expenseType: 'Travel' }
  ]);
  assert.equal(p.costs.expense, R(1050));
  assert.equal(p.costs.byExpenseType.Electricity, R(500));
  assert.equal(p.costs.byExpenseType.Mechanic, R(450));
  assert.equal(p.costs.byExpenseType.Travel, R(100));
});

test('an expense with no type is counted as Other, never lost', () => {
  const p = computePnl([{ date: '2026-11-01', type: 'expense', paise: R(250) }]);
  assert.equal(p.costs.expense, R(250));
  assert.equal(p.costs.byExpenseType.Other, R(250));
});

test('unknown entry types are ignored rather than corrupting the P&L', () => {
  const p = computePnl([
    { date: '2026-11-01', type: 'sale', paise: R(1000) },
    { date: '2026-11-01', type: 'garbage', paise: R(999999) }
  ]);
  assert.equal(p.revenue.total, R(1000));
  assert.equal(p.net, R(1000));
});

test('empty input gives a zeroed report, not NaN', () => {
  const p = computePnl([]);
  assert.equal(p.revenue.total, 0);
  assert.equal(p.costs.total, 0);
  assert.equal(p.net, 0);
  assert.equal(p.margin, null); // undefined margin, not Infinity/NaN
});

test('a loss day is negative, not absolute', () => {
  const p = computePnl([
    { date: '2026-11-01', type: 'sale', paise: R(500) },
    { date: '2026-11-01', type: 'expense', paise: R(900), expenseType: 'Mechanic' }
  ]);
  assert.equal(p.net, -R(400));
  assert.ok(p.margin < 0);
});

/* ---------------------------------------------------------------- *
 * Date handling
 * ---------------------------------------------------------------- */

test('day arithmetic crosses month and year boundaries', () => {
  assert.equal(addDaysIso('2026-11-30', 1), '2026-12-01');
  assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysIso('2026-03-01', -1), '2026-02-28');
  assert.equal(addDaysIso('2024-03-01', -1), '2024-02-29'); // leap year
});

test('month bounds handle leap Februaries', () => {
  assert.deepEqual(monthBounds('2026-12-15'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(monthBounds('2024-02-10'), { from: '2024-02-01', to: '2024-02-29' });
  assert.deepEqual(monthBounds('2026-02-10'), { from: '2026-02-01', to: '2026-02-28' });
});

test('preset ranges are correct relative to a fixed today', () => {
  const t = '2026-12-01';
  assert.deepEqual(presetRange('today', t), { from: t, to: t });
  assert.deepEqual(presetRange('yesterday', t), { from: '2026-11-30', to: '2026-11-30' });
  assert.deepEqual(presetRange('last7', t), { from: '2026-11-25', to: t });
  assert.deepEqual(presetRange('thisMonth', t), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(presetRange('lastMonth', t), { from: '2026-11-01', to: '2026-11-30' });
  assert.equal(presetRange('all', t), null);
});

test('range filtering is inclusive on both ends', () => {
  const entries = [
    { date: '2026-11-30', type: 'sale', paise: 100 },
    { date: '2026-12-01', type: 'sale', paise: 200 },
    { date: '2026-12-02', type: 'sale', paise: 300 }
  ];
  const got = filterByRange(entries, '2026-11-30', '2026-12-01');
  assert.equal(got.length, 2);
  assert.equal(computePnl(got).revenue.total, 300);
});

/* ---------------------------------------------------------------- *
 * Daily series
 * ---------------------------------------------------------------- */

test('daily series fills empty days so the chart has no gaps', () => {
  const series = dailySeries(
    [
      { date: '2026-12-01', type: 'sale', paise: R(1000) },
      { date: '2026-12-03', type: 'sale', paise: R(3000) },
      { date: '2026-12-03', type: 'expense', paise: R(500), expenseType: 'Travel' }
    ],
    '2026-12-01', '2026-12-03'
  );
  assert.equal(series.length, 3);
  assert.equal(series[0].net, R(1000));
  assert.equal(series[1].net, 0);
  assert.equal(series[1].count, 0);
  assert.equal(series[2].net, R(2500));
});

test('daily series respects the cap by keeping the most recent days', () => {
  const series = dailySeries([], '2026-01-01', '2026-12-31', 10);
  assert.equal(series.length, 10);
  assert.equal(series[series.length - 1].date, '2026-12-31');
});

/* ---------------------------------------------------------------- *
 * CSV export
 * ---------------------------------------------------------------- */

test('CSV escapes commas and quotes in notes', () => {
  const csv = toCsv([
    { date: '2026-12-01', type: 'expense', paise: R(250), expenseType: 'Travel',
      note: 'Bus, auto "return"' }
  ]);
  const lines = csv.split('\r\n');
  assert.equal(lines[0],
    'Date,Type,Expense Type,Quantity (kg),Rate (Rs/kg),Amount (Rs),Note');
  assert.ok(lines[1].includes('"Bus, auto ""return"""'));
  assert.ok(lines[1].startsWith('2026-12-01,Expense,Travel,,,250.00,'));
});

/* ---------------------------------------------------------------- *
 * Monthly statement
 * ---------------------------------------------------------------- */

test('month keys shift across year boundaries', () => {
  assert.equal(calc.shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(calc.shiftMonthKey('2026-01', -1), '2025-12');
  assert.equal(calc.shiftMonthKey('2026-06', 0), '2026-06');
  assert.equal(calc.shiftMonthKey('2026-06', 13), '2027-07');
  assert.equal(calc.shiftMonthKey('2026-06', -14), '2025-04');
});

test('month key labels read naturally', () => {
  assert.equal(calc.monthLabelLong('2026-12'), 'December 2026');
  assert.equal(calc.monthLabelLong('2026-01'), 'January 2026');
  assert.equal(calc.monthKeyOf('2026-12-01'), '2026-12');
});

test('lists only months that actually contain records, newest first', () => {
  const months = calc.monthsWithData([
    { date: '2026-10-04' }, { date: '2026-12-01' },
    { date: '2026-10-30' }, { date: '2025-01-15' }
  ]);
  assert.deepEqual(months, ['2026-12', '2026-10', '2025-01']);
});

test('monthly report totals only that month', () => {
  const entries = [
    { date: '2026-12-01', type: 'sale', paise: R(1000) },
    { date: '2026-12-31', type: 'sale', paise: R(2000) },
    { date: '2027-01-01', type: 'sale', paise: R(9999) },  // next month
    { date: '2026-11-30', type: 'sale', paise: R(7777) }   // prior month
  ];
  const rep = calc.monthlyReport(entries, '2026-12');
  assert.equal(rep.pnl.revenue.total, R(3000));
  assert.equal(rep.from, '2026-12-01');
  assert.equal(rep.to, '2026-12-31');
  assert.equal(rep.label, 'December 2026');
});

test('monthly report counts worked days and averages per worked day', () => {
  const entries = [
    { date: '2026-12-01', type: 'sale', paise: R(1000) },
    { date: '2026-12-02', type: 'sale', paise: R(1000) },
    { date: '2026-12-03', type: 'sale', paise: R(2000) },
    { date: '2026-12-05', type: 'expense', paise: R(200), expenseType: 'Travel' }
  ];
  const rep = calc.monthlyReport(entries, '2026-12');
  // 4 distinct days have records
  assert.equal(rep.daysWorked, 4);
  assert.equal(rep.pnl.net, R(3800));
  // 3800 / 4 worked days = 950
  assert.equal(rep.avgNetPerWorkedDay, R(950));
});

test('monthly report finds the best and worst day', () => {
  const entries = [
    { date: '2026-12-01', type: 'sale', paise: R(1000) },
    { date: '2026-12-02', type: 'sale', paise: R(5000) },
    { date: '2026-12-03', type: 'expense', paise: R(800), expenseType: 'Mechanic' }
  ];
  const rep = calc.monthlyReport(entries, '2026-12');
  assert.equal(rep.bestDay.date, '2026-12-02');
  assert.equal(rep.bestDay.net, R(5000));
  assert.equal(rep.worstDay.date, '2026-12-03');
  assert.equal(rep.worstDay.net, -R(800));
});

test('an empty month is reported as empty, with no NaN', () => {
  const rep = calc.monthlyReport([], '2026-12');
  assert.equal(rep.isEmpty, true);
  assert.equal(rep.daysWorked, 0);
  assert.equal(rep.avgNetPerWorkedDay, 0);
  assert.equal(rep.bestDay, null);
  assert.equal(rep.pnl.net, 0);
});

test('monthly CSV has one row per day plus totals', () => {
  const entries = [
    { date: '2026-12-01', type: 'sale', paise: R(1000) },
    { date: '2026-12-01', type: 'husk-buy', paise: R(200) },
    { date: '2026-12-02', type: 'oilcake-sell', paise: R(300) }
  ];
  const rep = calc.monthlyReport(entries, '2026-12');
  const lines = calc.monthlyReportCsv(rep).split('\r\n');
  assert.equal(lines[0],
    'Date,Sales,Husk sold,Oil cake sold,Husk bought,Expenses,Net,' +
    'Husk sold (kg),Husk bought (kg),Oil cake sold (kg)');
  assert.equal(lines.length, rep.days.length + 2); // header + days + total
  assert.ok(lines[1].startsWith('2026-12-01,1000.00,0.00,0.00,200.00,0.00,800.00'));
  assert.ok(lines[lines.length - 1]
    .startsWith('TOTAL,1000.00,0.00,300.00,200.00,0.00,1100.00'));
  // every row must have the same number of columns
  const width = lines[0].split(',').length;
  lines.forEach((l) => assert.equal(l.split(',').length, width,
    'ragged CSV row: ' + l));
});

/* ---------------------------------------------------------------- *
 * Quantity, rate and custom expense names
 * ---------------------------------------------------------------- */

const R2 = (rupees) => rupees * 100;

test('parses quantities with up to 3 decimals, rejects more', () => {
  assert.equal(calc.parseQuantity('1250'), 1250);
  assert.equal(calc.parseQuantity('1250.5'), 1250.5);
  assert.equal(calc.parseQuantity('0.75'), 0.75);
  assert.equal(calc.parseQuantity('1,250.25'), 1250.25);
  for (const bad of ['', 'abc', '-5', '1.2345', '1..2', null]) {
    assert.equal(calc.parseQuantity(bad), null, 'should reject ' + String(bad));
  }
});

test('parses rates into integer paise per kg', () => {
  assert.equal(calc.parseRatePaise('12.50'), R2(12.5));
  assert.equal(calc.parseRatePaise('1250'), R2(1250));
  assert.equal(calc.parseRatePaise('0.05'), 5);
  assert.equal(calc.parseRatePaise('12.505'), null); // 3 decimals not allowed
  assert.equal(calc.parseRatePaise('abc'), null);
});

test('amount = quantity x rate, rounded once to whole paise', () => {
  assert.equal(calc.amountFromQtyRate(3, R2(12.5)), R2(37.5));
  assert.equal(calc.amountFromQtyRate(1250, R2(12.5)), R2(15625));
  // 0.333 kg x 100.00 = 33.30 exactly (one rounding, not accumulated)
  assert.equal(calc.amountFromQtyRate(0.333, R2(100)), 3330);
  // guard rails
  assert.equal(calc.amountFromQtyRate(0, 1000), null);
  assert.equal(calc.amountFromQtyRate(-5, 1000), null);
  assert.equal(calc.amountFromQtyRate(null, 1000), null);
});

test('a day of husk trades reconciles to the paisa', () => {
  // 1250 kg sold at 12.50, 600 kg bought at 12.50, 2500 kg oil cake
  const entries = [
    { date: '2026-12-01', type: 'husk-sell', paise: calc.amountFromQtyRate(1250, R2(12.5)),
      qtyKg: 1250, ratePaise: R2(12.5) },
    { date: '2026-12-01', type: 'husk-buy', paise: calc.amountFromQtyRate(600, R2(12.5)),
      qtyKg: 600, ratePaise: R2(12.5) },
    { date: '2026-12-01', type: 'oilcake-sell', paise: R2(5000), qtyKg: 2500 }
  ];
  const p = calc.computePnl(entries);
  assert.equal(p.revenue.huskSell, R2(15625));
  assert.equal(p.costs.huskBuy, R2(7500));
  assert.equal(p.net, R2(13125));
});

test('formats quantities without trailing zeros', () => {
  assert.equal(calc.formatQuantity(1250), '1,250');
  assert.equal(calc.formatQuantity(1250.5), '1,250.5');
  assert.equal(calc.formatQuantity(0.75), '0.75');
  assert.equal(calc.formatQuantity(12345.25), '12,345.25');
});

test('measures are declared per category', () => {
  assert.deepEqual(calc.measureFor('husk-sell'), {
    qty: true, rate: true, unit: 'kg', qtyLabel: 'Quantity of husk sold'
  });
  assert.equal(calc.measureFor('husk-buy').rate, true);
  assert.equal(calc.measureFor('oilcake-sell').rate, false); // qty only
  assert.equal(calc.measureFor('sale'), null);
  assert.equal(calc.measureFor('expense'), null);
});

test('custom expense names are sanitised', () => {
  assert.equal(calc.sanitizeExpenseLabel('  tractor   repair '), 'tractor repair');
  assert.equal(calc.sanitizeExpenseLabel('Diesel:'), 'Diesel');
  assert.equal(calc.sanitizeExpenseLabel(''), '');
  assert.equal(calc.sanitizeExpenseLabel('   '), '');
  assert.equal(calc.sanitizeExpenseLabel(null), '');
  assert.equal(calc.sanitizeExpenseLabel('x'.repeat(80)).length,
    calc.MAX_CUSTOM_EXPENSE_LEN);
});

test('a custom expense name groups its own line in the P&L', () => {
  const p = calc.computePnl([
    { date: '2026-12-01', type: 'expense', paise: R2(500), expenseType: 'Diesel' },
    { date: '2026-12-01', type: 'expense', paise: R2(250), expenseType: 'Diesel' },
    { date: '2026-12-01', type: 'expense', paise: R2(100), expenseType: 'Electricity' }
  ]);
  assert.equal(p.costs.byExpenseType.Diesel, R2(750));
  assert.equal(p.costs.byExpenseType.Electricity, R2(100));
  assert.equal(p.costs.expense, R2(850));
});

test('monthly report totals the quantities', () => {
  const entries = [
    { date: '2026-12-01', type: 'husk-sell', paise: 100, qtyKg: 1250 },
    { date: '2026-12-02', type: 'husk-sell', paise: 100, qtyKg: 750.5 },
    { date: '2026-12-01', type: 'husk-buy', paise: 100, qtyKg: 600 },
    { date: '2026-12-01', type: 'oilcake-sell', paise: 100, qtyKg: 2500 }
  ];
  const rep = calc.monthlyReport(entries, '2026-12');
  assert.equal(rep.totals.huskSellQty, 2000.5);
  assert.equal(rep.totals.huskBuyQty, 600);
  assert.equal(rep.totals.oilcakeSellQty, 2500);
});

test('entries without a quantity do not break totals', () => {
  const rep = calc.monthlyReport([
    { date: '2026-12-01', type: 'husk-sell', paise: R2(500) } // no qtyKg
  ], '2026-12');
  assert.equal(rep.totals.huskSellQty, 0);
  assert.equal(rep.pnl.revenue.huskSell, R2(500));
  assert.ok(!/NaN/.test(calc.monthlyReportCsv(rep)));
});

/* ------------------------------------------------------------------
 * Monthly ledger and stats helpers
 * ------------------------------------------------------------------ */

test('dateParts gives the weekday from the calendar', () => {
  assert.equal(calc.dateParts('2026-12-02').dowShort, 'Wed');
  assert.equal(calc.dateParts('2026-12-02').day, 2);
  assert.equal(calc.dateParts('2026-11-30').dowShort, 'Mon');
  assert.equal(calc.dateParts('2026-11-01').dowShort, 'Sun');
  assert.equal(calc.dateParts('2026-11-01').monthKey, '2026-11');
});

test('monthKeysUpTo always includes this month and every month with data', () => {
  const entries = [{ date: '2026-09-15' }, { date: '2026-12-02' }];
  const keys = calc.monthKeysUpTo(entries, '2026-12-02');
  assert.deepEqual(keys, ['2026-12', '2026-11', '2026-10', '2026-09']);
});

test('monthKeysUpTo still offers this month when there is no data', () => {
  assert.deepEqual(calc.monthKeysUpTo([], '2026-12-02'), ['2026-12']);
});

test('a future-dated record cannot stretch the month list', () => {
  const keys = calc.monthKeysUpTo([{ date: '2027-03-01' }], '2026-12-02');
  assert.equal(keys[0], '2026-12');
  assert.equal(keys.indexOf('2027-03'), -1);
});

test('monthLedger groups one block per day, newest day first', () => {
  const entries = [
    { id: 'a', date: '2026-11-05', type: 'sale', paise: 100000, createdAt: 1 },
    { id: 'b', date: '2026-11-30', type: 'sale', paise: 175000, createdAt: 2 },
    { id: 'c', date: '2026-11-30', type: 'expense', paise: 50000, createdAt: 3 },
    { id: 'd', date: '2026-10-31', type: 'sale', paise: 999900, createdAt: 4 }
  ];
  const ledger = calc.monthLedger(entries, '2026-11');

  assert.equal(ledger.days.length, 2, 'two days in November');
  assert.equal(ledger.days[0].date, '2026-11-30');
  assert.equal(ledger.days[0].entries.length, 2);
  assert.equal(ledger.days[0].pnl.net, R(1250));
  assert.equal(ledger.days[1].pnl.net, R(1000));

  // October's record is excluded from this month's ledger
  assert.equal(ledger.entries.length, 3);
  assert.equal(ledger.pnl.net, R(2250));
});

test('an empty month is reported empty, not as a crash', () => {
  const ledger = calc.monthLedger([], '2026-12');
  assert.equal(ledger.isEmpty, true);
  assert.deepEqual(ledger.days, []);
  assert.equal(ledger.pnl.net, 0);
});

test('categorySplit ranks costs and adds up to 100%', () => {
  const entries = [
    { date: '2026-12-02', type: 'expense', paise: 60000, expenseType: 'Electricity' },
    { date: '2026-12-02', type: 'expense', paise: 30000, expenseType: 'Diesel' },
    { date: '2026-12-02', type: 'husk-buy', paise: 10000 },
    { date: '2026-12-02', type: 'sale', paise: 500000 }
  ];
  const split = calc.categorySplit(entries, 'costs');

  assert.equal(split.total, 100000);
  assert.deepEqual(split.rows.map((r) => r.label),
    ['Electricity', 'Diesel', 'Husk bought']);
  assert.equal(split.rows[0].pct, 60);
  assert.equal(split.rows[2].pct, 10);
  const sum = split.rows.reduce((a, r) => a + r.pct, 0);
  assert.equal(Math.round(sum), 100);
});

test('categorySplit drops empty buckets so the ring has no phantom slices', () => {
  const entries = [{ date: '2026-12-02', type: 'sale', paise: 100000 }];
  assert.deepEqual(calc.categorySplit(entries, 'costs').rows, []);
  assert.equal(calc.categorySplit(entries, 'revenue').rows.length, 1);
  assert.equal(calc.categorySplit([], 'revenue').total, 0);
});

/* ------------------------------------------------------------------
 * Business lines: three separate P&Ls that must reconcile
 * ------------------------------------------------------------------ */

const lineEntries = [
  { date: '2026-12-02', type: 'sale', paise: R(25000) },
  { date: '2026-12-02', type: 'husk-sell', paise: R(400), qtyKg: 80 },
  { date: '2026-12-02', type: 'oilcake-sell', paise: R(300), qtyKg: 20 },
  { date: '2026-12-02', type: 'husk-buy', paise: R(200), qtyKg: 50 },
  { date: '2026-12-02', type: 'expense', paise: R(420), expenseType: 'Electricity' },
  { date: '2026-12-01', type: 'sale', paise: R(21000) },
  { date: '2026-12-01', type: 'expense', paise: R(250), expenseType: 'Mechanic' },
  { date: '2026-11-30', type: 'sale', paise: R(17500) }
];

test('each line reports only its own record types', () => {
  const rice = calc.lineReport(lineEntries, 'rice', '2026-12-01', '2026-12-31');
  assert.equal(rice.moneyIn, R(46000), 'rice sales only');
  assert.equal(rice.moneyOut, 0, 'rice is the milling side alone');
  assert.equal(rice.net, R(46000));

  // buying AND selling husk both belong to the husk trade
  const husk = calc.lineReport(lineEntries, 'husk', '2026-12-01', '2026-12-31');
  assert.equal(husk.moneyIn, R(400));
  assert.equal(husk.moneyOut, R(200), 'the husk purchase is a husk cost');
  assert.equal(husk.net, R(200));

  const cake = calc.lineReport(lineEntries, 'cake', '2026-12-01', '2026-12-31');
  assert.equal(cake.moneyIn, R(300));
  assert.equal(cake.net, R(300));
});

test('a line never includes another line\'s money', () => {
  const rice = calc.lineReport(lineEntries, 'rice', '2026-12-01', '2026-12-31');
  const husk = calc.lineReport(lineEntries, 'husk', '2026-12-01', '2026-12-31');
  const cake = calc.lineReport(lineEntries, 'cake', '2026-12-01', '2026-12-31');

  // no record can appear in two lines
  const ids = [rice, husk, cake].map(function (l) {
    return l.entries.map(function (e) { return e.type; }).sort().join(',');
  });
  assert.equal(new Set(ids).size, 3);
  // every in-range record belongs to exactly one line:
  // rice = 2 sales, husk = 1 sale + 1 purchase, cake = 1 delivery
  assert.equal(rice.count, 2);
  assert.equal(husk.count, 2);
  assert.equal(cake.count, 1);
  assert.equal(rice.count + husk.count + cake.count, 5,
    'no record may be counted twice or dropped');
});

test('the three lines plus expenses equal the overall P&L, exactly', () => {
  const all = calc.lineReports(lineEntries, '2026-12-01', '2026-12-31');

  assert.equal(all.lines.length, 3);
  assert.equal(all.balanced, true, 'the report must reconcile');

  // money in across the lines is the whole revenue side
  assert.equal(all.total.moneyIn, all.overall.revenue.total);

  // lines keep their money, then shared expenses come off
  assert.equal(all.total.net - all.expenses, all.overall.net);

  // rice 46,000 kept, husk 400 - 200, cake 300
  assert.equal(all.total.net, R(46000) + R(200) + R(300));
  assert.equal(all.expenses, R(670));
  assert.equal(all.overall.net, R(46000) + R(200) + R(300) - R(670));
});

test('the date range is honoured per line', () => {
  const dec = calc.lineReports(lineEntries, '2026-12-01', '2026-12-31');
  assert.equal(dec.lines[0].moneyIn, R(46000), 'the 30 Nov sale is excluded');

  const nov = calc.lineReports(lineEntries, '2026-11-01', '2026-11-30');
  assert.equal(nov.lines[0].moneyIn, R(17500));
  assert.equal(nov.balanced, true);
});

test('a line with no records is empty, not a crash', () => {
  const only = [{ date: '2026-12-02', type: 'sale', paise: R(1000) }];
  const report = calc.lineReport(only, 'cake', '2026-12-01', '2026-12-31');
  assert.equal(report.isEmpty, true);
  assert.equal(report.moneyIn, 0);
  assert.equal(report.margin, null);
  assert.equal(report.ratePerKg, null);
});

test('an unknown line key returns null rather than guessing', () => {
  assert.equal(calc.lineReport(lineEntries, 'nonsense', '2026-12-01', '2026-12-31'), null);
});

test('a line reports the quantity it moved and the rate it got', () => {
  const husk = calc.lineReport(lineEntries, 'husk', '2026-12-01', '2026-12-31');
  assert.equal(husk.quantity.huskSellQty, 80);
  assert.equal(husk.ratePerKg, R(400) / 80, 'rate per kg from money over quantity');

  // the husk purchase is a husk quantity now
  const rice2 = calc.lineReport(lineEntries, 'rice', '2026-12-01', '2026-12-31');
  assert.equal(rice2.quantity.huskBuyQty, 0);

  const husk2 = calc.lineReport(lineEntries, 'husk', '2026-12-01', '2026-12-31');
  assert.equal(husk2.quantity.huskBuyQty, 50);
  assert.equal(husk2.quantity.huskSellQty, 80);
});

test('the reconciliation keeps adding up when a line runs at a loss', () => {
  const entries = [
    { date: '2026-12-02', type: 'sale', paise: R(100) },
    { date: '2026-12-02', type: 'husk-buy', paise: R(900) },
    { date: '2026-12-02', type: 'expense', paise: R(50), expenseType: 'Travel' }
  ];
  const all = calc.lineReports(entries, '2026-12-01', '2026-12-31');

  // bought 900 of husk and sold none: the husk line is down 900
  assert.equal(all.lines[0].net, R(100), 'rice only kept its sales');
  assert.equal(all.lines[1].net, R(-900), 'husk line carries the loss');
  assert.equal(all.balanced, true);
  assert.equal(all.total.net - all.expenses, all.overall.net);
});

test('lines always sum to the overall figures for any range', () => {
  // fuzz the range over the sample data; the identity must never break
  const from = '2026-11-01';
  const to = '2026-12-31';
  for (let day = 1; day <= 30; day++) {
    const d = '2026-12-' + String(day).padStart(2, '0');
    const all = calc.lineReports(lineEntries, from, d);
    assert.equal(all.balanced, true, 'broke on ' + d);
    assert.equal(all.total.net - all.expenses, all.overall.net,
      'net identity broke on ' + d);
  }
});

/* ------------------------------------------------------------------
 * Husk: buying and selling judged separately, and never netted
 * ------------------------------------------------------------------ */

const huskEntries = [
  { date: '2026-12-01', type: 'husk-sell', paise: R(350), qtyKg: 70, ratePaise: R(5) },
  { date: '2026-12-01', type: 'husk-buy', paise: R(160), qtyKg: 40, ratePaise: R(4) },
  { date: '2026-12-02', type: 'husk-sell', paise: R(400), qtyKg: 80, ratePaise: R(5) },
  { date: '2026-12-02', type: 'husk-buy', paise: R(240), qtyKg: 60, ratePaise: R(4) },
  { date: '2026-12-02', type: 'sale', paise: R(25000) }
];

test('husk-buy belongs to the Husk line, not Rice', () => {
  const reports = calc.lineReports(huskEntries, '2026-12-01', '2026-12-31');
  const rice = reports.lines[0];
  const husk = reports.lines[1];

  assert.equal(rice.moneyIn, R(25000));
  assert.equal(rice.moneyOut, 0, 'rice no longer carries the husk purchase');

  assert.equal(husk.moneyIn, R(750), 'both husk sales');
  assert.equal(husk.moneyOut, R(400), 'both husk purchases');
  assert.equal(husk.net, R(350));
});

test('moving husk-buy to Husk keeps the report reconciled', () => {
  const reports = calc.lineReports(huskEntries, '2026-12-01', '2026-12-31');
  assert.equal(reports.balanced, true);
  assert.equal(reports.total.net - reports.expenses, reports.overall.net);
  assert.equal(reports.total.moneyOut, R(400), 'the husk purchase is counted once');
});

test('husk detail separates buying from selling', () => {
  const h = calc.huskDetail(huskEntries, '2026-12-01', '2026-12-31');

  assert.equal(h.buy.paise, R(400));
  assert.equal(h.buy.qtyKg, 100);
  assert.equal(h.buy.avgRatePaise, R(4));

  assert.equal(h.sell.paise, R(750));
  assert.equal(h.sell.qtyKg, 150);
  assert.equal(h.sell.avgRatePaise, R(5));

  // never netted: both sides keep their own quantity and rate
  assert.notEqual(h.buy.qtyKg, h.sell.qtyKg);
  assert.equal(h.net, R(350));
});

test('husk detail reports the spread between buying and selling rate', () => {
  const h = calc.huskDetail(huskEntries, '2026-12-01', '2026-12-31');
  assert.equal(h.spreadPaise, R(1), 'sold at 5, bought at 4');
  assert.equal(h.margin, (350 / 750) * 100);
});

test('the average rate is money over kilos, not an average of rates', () => {
  // one big cheap load and one tiny dear load: the average of the two recorded
  // rates would say 5.50, but the truth is what was actually paid per kg
  const entries = [
    { date: '2026-12-01', type: 'husk-buy', paise: R(1000), qtyKg: 100, ratePaise: R(10) },
    { date: '2026-12-01', type: 'husk-buy', paise: R(100), qtyKg: 1, ratePaise: R(100) }
  ];
  const h = calc.huskDetail(entries, '2026-12-01', '2026-12-31');
  assert.equal(h.buy.qtyKg, 101);
  assert.equal(h.buy.avgRatePaise, Math.round(R(1100) / 101));
  assert.notEqual(h.buy.avgRatePaise, R(55), 'must not average the rates themselves');
});

test('husk detail tracks the day-by-day balance in kg', () => {
  const h = calc.huskDetail(huskEntries, '2026-12-01', '2026-12-31');
  assert.equal(h.days.length, 2);

  // newest day first
  assert.equal(h.days[0].date, '2026-12-02');
  assert.equal(h.days[0].buyQty, 60);
  assert.equal(h.days[0].sellQty, 80);
  assert.equal(h.days[0].netPaise, R(160));

  // 150 kg sold against 100 kg bought, so 50 kg came out of stock:
  // the balance is bought minus sold - negative means stock went down
  assert.equal(h.sell.qtyKg, 150);
  assert.equal(h.buy.qtyKg, 100);
  assert.equal(h.qtyBalance, -50, 'bought minus sold, in kg');

  // and the other way round: buying more than selling leaves stock
  const stockLeft = calc.huskDetail(
    [{ date: '2026-12-03', type: 'husk-buy', paise: R(500), qtyKg: 125, ratePaise: R(4) }],
    '2026-12-01', '2026-12-31');
  assert.equal(stockLeft.qtyBalance, 125, 'all bought, none sold = still in stock');
});

test('husk detail states the profit for one kilo and for the sold kilos', () => {
  const h = calc.huskDetail(huskEntries, '2026-12-01', '2026-12-31');

  // bought 100 kg at 4.00, sold 150 kg at 5.00
  assert.equal(h.profitPerKgPaise, R(1), 'one kilo earned 1.00');

  // the sold kilos cost 150 x 4.00 = 600.00 to buy
  assert.equal(h.cogsPaise, R(600));
  assert.equal(h.profitOnSoldPaise, R(150), '750 received - 600 cost');
});

test('husk detail has no per-kilo profit when one side is missing', () => {
  const onlyBuy = calc.huskDetail(
    [{ date: '2026-12-01', type: 'husk-buy', paise: R(400), qtyKg: 100, ratePaise: R(4) }],
    '2026-12-01', '2026-12-31');
  assert.equal(onlyBuy.profitPerKgPaise, null);
  assert.equal(onlyBuy.profitOnSoldPaise, null);

  const onlySell = calc.huskDetail(
    [{ date: '2026-12-01', type: 'husk-sell', paise: R(500), qtyKg: 100, ratePaise: R(5) }],
    '2026-12-01', '2026-12-31');
  assert.equal(onlySell.profitPerKgPaise, null);
  assert.equal(onlySell.profitOnSoldPaise, null);
});

test('husk stock adds up across all time: bought, sold, left', () => {
  const st = calc.huskStock(huskEntries);
  // the fixture buys 100 kg and sells 150 kg overall
  assert.equal(st.boughtKg, 100);
  assert.equal(st.soldKg, 150);
  assert.equal(st.leftKg, -50, 'sold more than bought:50 kg out of stock');
  assert.equal(st.buyCount, 2);
  assert.equal(st.sellCount, 2);
  assert.equal(st.isEmpty, false);

  // buying more than selling leaves stock on hand
  const holding = calc.huskStock([
    { date: '2026-12-01', type: 'husk-buy', paise: R(400), qtyKg: 100 },
    { date: '2026-12-02', type: 'husk-sell', paise: R(150), qtyKg: 30 }
  ]);
  assert.equal(holding.leftKg, 70, '100 bought, 30 sold = 70 still in stock');
});

test('husk stock with no husk at all is empty, not broken', () => {
  const st = calc.huskStock([{ date: '2026-12-01', type: 'sale', paise: R(100) }]);
  assert.equal(st.isEmpty, true);
  assert.equal(st.leftKg, 0);
});

test('husk detail is empty rather than broken when there is no husk', () => {
  const h = calc.huskDetail(
    [{ date: '2026-12-01', type: 'sale', paise: R(1000) }],
    '2026-12-01', '2026-12-31');
  assert.equal(h.isEmpty, true);
  assert.equal(h.net, 0);
  assert.equal(h.spreadPaise, null);
  assert.equal(h.buy.avgRatePaise, null);
  assert.deepEqual(h.days, []);
});

test('a husk loss is reported as a loss, not as zero', () => {
  const entries = [
    { date: '2026-12-01', type: 'husk-sell', paise: R(200), qtyKg: 50, ratePaise: R(4) },
    { date: '2026-12-01', type: 'husk-buy', paise: R(300), qtyKg: 50, ratePaise: R(6) }
  ];
  const h = calc.huskDetail(entries, '2026-12-01', '2026-12-31');
  assert.equal(h.net, R(-100));
  assert.ok(h.spreadPaise < 0, 'sold cheaper than bought');
  assert.equal(h.margin, (R(-100) / R(200)) * 100);
});

test('husk entries without a quantity still count their money', () => {
  const entries = [
    { date: '2026-12-01', type: 'husk-buy', paise: R(500) },
    { date: '2026-12-01', type: 'husk-sell', paise: R(700), qtyKg: 100 }
  ];
  const h = calc.huskDetail(entries, '2026-12-01', '2026-12-31');
  assert.equal(h.buy.paise, R(500));
  assert.equal(h.buy.qtyKg, 0, 'no quantity recorded');
  assert.equal(h.buy.recordsWithNoQuantity, 1);
  assert.equal(h.buy.avgRatePaise, null, 'cannot divide by zero kilos');
  assert.equal(h.net, R(200));
  assert.equal(h.spreadPaise, null, 'no buy rate to compare');
});
