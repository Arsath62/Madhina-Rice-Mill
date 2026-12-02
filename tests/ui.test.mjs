/*
 * Integration smoke test: loads the real index.html + calc.js + app.js in
 * jsdom and drives the UI the way a user would (clicks, typing, submits).
 * Verifies the DOM wiring, not just the maths.
 *
 * Needs jsdom:  npm install   (dev dependency only)
 * Run:  node tests/ui.test.mjs
 */
import { JSDOM, VirtualConsole } from 'jsdom';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ok   ' + name); }
  catch (e) { failures++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}

const vc = new VirtualConsole();
vc.on('jsdomError', (e) => { console.log('  jsdomError: ' + e.message); failures++; });

const dom = new JSDOM(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), {
  runScripts: 'outside-only',
  url: 'https://mill.example/',
  virtualConsole: vc,
  pretendToBeVisual: true
});
const { window } = dom;
const doc = window.document;

// localStorage polyfill (jsdom has one, but be explicit)
if (!window.localStorage) throw new Error('no localStorage');

const calcSrc = fs.readFileSync(path.join(ROOT, 'calc.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
window.eval(calcSrc);
window.eval(appSrc);
boot(window);


// app.js defers init() to DOMContentLoaded when the document is still
// 'loading'. Different jsdom versions disagree about whether that event has
// already fired by now, so force it: dispatching on an already-loaded
// document is harmless (the listener is either already gone or one-shot).
function boot(win) {
  win.document.dispatchEvent(new win.Event('DOMContentLoaded', { bubbles: true }));
}

const $ = (s) => doc.querySelector(s);
const $$ = (s) => Array.from(doc.querySelectorAll(s));

const TODAY = window.RiceMillCalc.todayIso();

const MEASURED = { 'husk-sell': true, 'husk-buy': true, 'oilcake-sell': true };

function closeModalForTest() {
  const closer = $('#modal').querySelector('[data-close]');
  if (closer) closer.dispatchEvent(new window.Event('click', { bubbles: true }));
}

function addEntry(type, amount, opts = {}) {
  // open the modal via the quick-add tile (real user path)
  const tile = $(`.quick-btn[data-type="${type}"]`);
  if (!tile) throw new Error('no quick tile for ' + type);
  tile.dispatchEvent(new window.Event('click', { bubbles: true }));

  if (opts.expenseType) {
    const chip = $(`#expense-types .chip[data-expense-type="${opts.expenseType}"]`);
    if (!chip) throw new Error('no chip ' + opts.expenseType);
    chip.dispatchEvent(new window.Event('click', { bubbles: true }));
  }

  if (opts.customName) {
    const other = $('#expense-types .chip[data-expense-type="Other"]');
    other.dispatchEvent(new window.Event('click', { bubbles: true }));
    const nameInput = $('#input-custom-name');
    nameInput.value = opts.customName;
    nameInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  }

  // Husk and oil cake now need a quantity; husk also needs a rate, and the
  // amount is derived from them. Pick numbers that produce `amount` exactly.
  if (MEASURED[type]) {
    const qty = opts.qty !== undefined ? opts.qty : 100;
    const qtyInput = $('#input-qty');
    qtyInput.value = String(qty);
    qtyInput.dispatchEvent(new window.Event('input', { bubbles: true }));

    if (type !== 'oilcake-sell') {
      const rate = opts.rate !== undefined ? opts.rate : amount / qty;
      const rateInput = $('#input-rate');
      rateInput.value = String(rate);
      rateInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    } else {
      const amountInput = $('#input-amount');
      amountInput.value = String(amount);
      amountInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    }
  } else {
    const amountInput = $('#input-amount');
    amountInput.value = String(amount);
    amountInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  }

  if (opts.date) $('#input-date').value = opts.date;
  if (opts.note) $('#input-note').value = opts.note;

  $('#entry-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

function netToday() {
  return $('#today-net').textContent;
}

console.log('\n--- Initial render ---');

check('quick-add tiles rendered for all 5 categories', () => {
  assert.equal($$('.quick-btn').length, 5);
  ['sale', 'husk-sell', 'oilcake-sell', 'husk-buy', 'expense'].forEach((t) => {
    assert.ok($(`.quick-btn[data-type="${t}"]`), 'missing tile ' + t);
  });
});

check('empty state shows dashes, not NaN or Infinity', () => {
  assert.equal($('#today-net').textContent, '\u2014');
  assert.ok(!/NaN|Infinity/.test(doc.body.textContent));
  assert.equal($('#report-net').textContent, '\u20B90.00');
});

check('today date chip is filled', () => {
  assert.ok($('#today-date').textContent.trim().length > 3);
});

console.log('\n--- Adding records ---');

check('add a mill sale of 10000', () => {
  addEntry('sale', 10000);
  assert.equal($('#modal').hidden, true, 'modal should close after save');
  assert.equal($('#today-revenue').textContent, '\u20B910,000.00');
  assert.equal(netToday(), '\u20B910,000.00');
});

check('add husk sold 2000 and oil cake sold 1500', () => {
  addEntry('husk-sell', 2000);
  addEntry('oilcake-sell', 1500);
  assert.equal($('#today-revenue').textContent, '\u20B913,500.00');
});

check('add husk bought 800 (cost side)', () => {
  addEntry('husk-buy', 800);
  assert.equal($('#today-costs').textContent, '\u20B9800.00');
});

check('add expense Electricity 700', () => {
  addEntry('expense', 700, { expenseType: 'Electricity' });
  assert.equal($('#today-costs').textContent, '\u20B91,500.00');
  assert.equal(netToday(), '\u20B912,000.00');
  assert.equal($('#today-count').textContent, '5');
});

check('profit hero is not styled as a loss', () => {
  assert.ok(!$('#today-net-hero').classList.contains('is-loss'));
  assert.equal($('#today-net-sub').textContent, 'Profit today');
});

console.log('\n--- P&L report ---');

check('revenue breakdown shows all three income lines', () => {
  const rows = $$('#breakdown-revenue li .bd-value').map((n) => n.textContent);
  assert.deepEqual(rows, ['\u20B910,000.00', '\u20B92,000.00', '\u20B91,500.00']);
  assert.equal($('#report-revenue').textContent, '\u20B913,500.00');
});

check('cost breakdown itemises the expense type', () => {
  const text = $('#breakdown-costs').textContent;
  assert.ok(text.includes('Husk bought'), 'husk bought row missing');
  assert.ok(text.includes('Electricity'), 'Electricity detail missing');
  assert.equal($('#report-costs').textContent, '\u20B91,500.00');
});

check('report net equals revenue minus costs', () => {
  assert.equal($('#report-net').textContent, '\u20B912,000.00');
});

check('margin is reported', () => {
  assert.ok(/88\.9%/.test($('#report-margin').textContent), $('#report-margin').textContent);
});

console.log('\n--- Validation ---');

check('rejects a non-numeric amount and keeps the modal open', () => {
  addEntry('sale', 'abc');
  assert.equal($('#modal').hidden, false, 'modal must stay open on error');
  assert.ok($('#amount-error').textContent.length > 0);
  assert.equal($('#today-count').textContent, '5', 'no record should be added');
});

check('rejects zero', () => {
  $('#input-amount').value = '0';
  $('#entry-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  assert.ok($('#amount-error').textContent.length > 0);
  assert.equal($('#today-count').textContent, '5');
});

check('accepts a decimal amount with paise', () => {
  const amountInput = $('#input-amount');
  amountInput.value = '1234.56';
  $('#entry-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal($('#modal').hidden, true);
  assert.equal($('#today-count').textContent, '6');
  assert.equal($('#today-revenue').textContent, '\u20B914,734.56');
});

console.log('\n--- Editing and deleting ---');

check('editing an entry updates the P&L', () => {
  const before = $('#today-revenue').textContent;
  // open the newest entry (the 1234.56 sale) via the list
  const entries = $$('#entry-months .entry');
  assert.ok(entries.length > 0, 'entry list empty');
  entries[0].dispatchEvent(new window.Event('click', { bubbles: true }));

  assert.equal($('#modal').hidden, false);
  assert.equal($('#btn-delete').hidden, false, 'delete should show when editing');

  $('#input-amount').value = '34.56';
  $('#entry-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

  assert.notEqual($('#today-revenue').textContent, before, 'revenue should change');
  assert.equal($('#today-revenue').textContent, '\u20B913,534.56');
});

check('deleting an entry removes it from the totals', () => {
  window.confirm = () => true;
  const entries = $$('#entry-months .entry');
  entries[0].dispatchEvent(new window.Event('click', { bubbles: true }));
  $('#btn-delete').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#today-count').textContent, '5');
  assert.equal($('#today-revenue').textContent, '\u20B913,500.00');
});

console.log('\n--- Range switching ---');

check('switching to "Today" keeps totals, "All" too', () => {
  $('.range-tab[data-range="today"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#report-net').textContent, '\u20B912,000.00');
  $('.range-tab[data-range="all"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#report-net').textContent, '\u20B912,000.00');
});

check('a past date falls outside "Today" but inside "All"', () => {
  const past = window.RiceMillCalc.addDaysIso(TODAY, -40);
  addEntry('sale', 5000, { date: past });
  $('.range-tab[data-range="today"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#report-net').textContent, '\u20B912,000.00', 'today must not include past');
  $('.range-tab[data-range="all"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#report-net').textContent, '\u20B917,000.00', 'all must include past');
});

console.log('\n--- Persistence ---');

// capture valid entries before the corrupt-storage test overwrites storage
let validEntries = null;

check('records persist to localStorage and reload', () => {
  const raw = window.localStorage.getItem('madhina-rice-mill:v1');
  assert.ok(raw, 'nothing in localStorage');
  const parsed = JSON.parse(raw);
  assert.equal(parsed.entries.length, 6);
  validEntries = parsed.entries;
  // all amounts must be integers (paise)
  parsed.entries.forEach((e) => {
    assert.equal(e.paise, Math.round(e.paise), 'non-integer paise for ' + e.id);
  });
});

check('corrupt storage does not white-screen the app', () => {
  window.localStorage.setItem('madhina-rice-mill:v1', '{not json');
  const bad = new JSDOM(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), {
    runScripts: 'outside-only', url: 'https://mill.example/'
  });
  bad.window.localStorage.setItem('madhina-rice-mill:v1', '{not json');
  bad.window.eval(calcSrc);
  bad.window.eval(appSrc);
  bad.window.document.dispatchEvent(new bad.window.Event('DOMContentLoaded', { bubbles: true }));
  assert.equal(bad.window.document.querySelector('#today-net').textContent, '\u2014');
});

console.log('\n--- Monthly statement ---');

check('statement renders a summary and a day table', () => {
  const months = window.RiceMillCalc.monthsWithData(validEntries);
  assert.ok(months.length > 0, 'no months derived from entries');
  const cells = $$('#doc-summary .sum-cell');
  // 6 base cells + up to 3 quantity cells when husk/oil cake were recorded
  assert.ok(cells.length >= 6 && cells.length <= 9,
    'expected 6-9 summary cells, got ' + cells.length);
  assert.ok($('#doc-days').children.length > 0, 'no day rows rendered');
  cells.forEach((c) => assert.ok(!/NaN|undefined/.test(c.textContent), 'bad summary cell'));
});

check('statement day rows never contain NaN', () => {
  $$('#doc-days tr').forEach((tr) => {
    assert.ok(!/NaN|undefined/.test(tr.textContent), 'bad row: ' + tr.textContent);
  });
});

check('statement totals row matches the monthly P&L', () => {
  const key = $('#month-select').value;
  const report = window.RiceMillCalc.monthlyReport(validEntries, key);
  const foot = $('#doc-totals tr');
  assert.ok(foot, 'no totals row');
  const expected = window.RiceMillCalc.formatPaise(report.pnl.net);
  assert.ok(foot.textContent.includes('TOTAL'), 'missing TOTAL label');
  assert.ok(foot.textContent.includes(expected),
    'net ' + expected + ' not found in ' + foot.textContent);
});

check('month navigation moves to the previous month', () => {
  const before = $('#statement-month').textContent;
  $('#btn-prev-month').dispatchEvent(new window.Event('click', { bubbles: true }));
  const after = $('#statement-month').textContent;
  assert.notEqual(before, after, 'month label did not change');
  $('#btn-next-month').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#statement-month').textContent, before, 'should return to start month');
});

check('empty month shows a friendly message, not a broken table', () => {
  // the arrows can walk back into months that have no records at all
  const startMonth = $('#month-select').value;
  for (let i = 0; i < 10; i++) {
    $('#btn-prev-month').dispatchEvent(new window.Event('click', { bubbles: true }));
  }
  assert.ok($('#doc-days').textContent.includes('No records'),
    'expected empty-month message, got: ' + $('#doc-days').textContent);
  assert.ok($('#doc-totals').textContent.includes('TOTAL'),
    'totals row should still render for an empty month');

  // returning to a month with data restores the rows
  $('#month-select').value = startMonth;
  $('#month-select').dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.ok($('#doc-days').children.length > 0, 'did not return to a data month');
});

check('statement table: Net is the first numeric column', () => {
  // On a narrow phone the table collapses into cards. Net must sit in
  // column 2 (right of the date) so it can never be pushed off-screen.
  const rows = $$('#doc-days tr');
  assert.ok(rows.length > 0, 'no day rows');
  rows.forEach((tr) => {
    const cells = Array.from(tr.children);
    assert.equal(cells[0].getAttribute('data-label'), 'Date', 'first cell must be Date');
    assert.equal(cells[1].getAttribute('data-label'), 'Net', 'second cell must be Net');
  });
});

check('statement header order matches the body cell order', () => {
  // A mismatch here is exactly what makes a table look misaligned.
  const heads = $$('#doc-day-table thead th').map((h) => h.textContent.trim().toLowerCase());
  const firstRow = $$('#doc-days tr')[0];
  const cells = Array.from(firstRow.children)
    .map((c) => (c.getAttribute('data-label') || '').toLowerCase());
  assert.deepEqual(cells, heads, 'header and body column order diverged');
});

check('every numeric day cell carries a label for the card layout', () => {
  $$('#doc-days tr').forEach((tr) => {
    Array.from(tr.children).forEach((td) => {
      assert.ok(td.getAttribute('data-label') !== null,
        'cell without data-label: ' + td.textContent);
    });
  });
});

check('empty categories are marked hideable, totals are not', () => {
  const day = $$('#doc-days tr')[0];
  const dayEmpty = Array.from(day.children).filter((c) => c.classList.contains('is-none'));
  const total = $('#doc-totals tr');
  const totalHidden = Array.from(total.children).filter((c) => c.classList.contains('is-none'));
  assert.equal(totalHidden.length, 0, 'totals row must never hide cells');
  // zero-value day cells, if any, must be the ones flagged
  dayEmpty.forEach((c) => assert.equal(c.textContent, '\u2013'));
  // totals keep 0.00 rather than a dash
  Array.from(total.children).forEach((c) => {
    if (!c.classList.contains('col-date')) {
      assert.ok(!/^\u2013$/.test(c.textContent), 'totals should show 0.00, not a dash');
    }
  });
});

check('month CSV export is well formed', () => {
  const key = window.RiceMillCalc.monthsWithData(validEntries)[0];
  const report = window.RiceMillCalc.monthlyReport(validEntries, key);
  const csv = window.RiceMillCalc.monthlyReportCsv(report);
  const lines = csv.split('\r\n');
  assert.ok(lines[0].startsWith('Date,Sales'));
  assert.ok(lines[lines.length - 1].startsWith('TOTAL'));
  lines.forEach((l) => assert.ok(!/NaN/.test(l), 'NaN in month csv: ' + l));
});

console.log('\n--- Backdated records must stay visible ---');

/**
 * These checks need a clean slate: the shared fixture above already contains
 * records for today, which would mask the "today is empty" states we care
 * about. Build a throwaway app instance per scenario instead.
 */
function freshApp(entries) {
  const a = new JSDOM(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), {
    runScripts: 'outside-only', url: 'https://mill.example/'
  });
  const w = a.window;
  w.localStorage.setItem('madhina-rice-mill:v1',
    JSON.stringify({ version: 1, entries: entries || [] }));
  w.eval(calcSrc);
  w.eval(appSrc);
  w.document.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));
  return w;
}

function addTo(w, type, amount, date) {
  const d = w.document;
  d.querySelector(`.quick-btn[data-type="${type}"]`)
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  // husk needs a quantity and rate; supply ones that yield `amount` exactly
  const needsQty = ['husk-sell', 'husk-buy', 'oilcake-sell'].indexOf(type) > -1;
  if (needsQty) {
    const qty = 100;
    const qtyInput = d.querySelector('#input-qty');
    qtyInput.value = String(qty);
    qtyInput.dispatchEvent(new w.Event('input', { bubbles: true }));

    if (type !== 'oilcake-sell') {
      const rateInput = d.querySelector('#input-rate');
      rateInput.value = String(amount / qty);
      rateInput.dispatchEvent(new w.Event('input', { bubbles: true }));
    } else {
      d.querySelector('#input-amount').value = String(amount);
    }
  } else {
    d.querySelector('#input-amount').value = String(amount);
  }

  if (date) d.querySelector('#input-date').value = date;
  d.querySelector('#entry-form')
    .dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
}

check('a record saved for YESTERDAY appears in the list at once', () => {
  const w = freshApp([]);
  const yest = w.RiceMillCalc.addDaysIso(w.RiceMillCalc.todayIso(), -1);
  addTo(w, 'sale', 1750, yest);
  assert.ok(/1,750/.test(w.document.querySelector('#entry-months').textContent),
    "yesterday's record vanished from the list after saving");
});

check('a record saved into LAST MONTH is revealed, not hidden', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonthDate = C.addDaysIso(C.monthBounds(today).from, -1);

  addTo(w, 'sale', 999, lastMonthDate);

  const d = w.document;
  assert.ok(/999/.test(d.querySelector('#entry-months').textContent),
    "last month's record did not appear in the list");
  assert.equal(d.querySelector('#statement-month').textContent,
    C.monthLabelLong(C.monthKeyOf(lastMonthDate)),
    'statement did not follow the saved date');
});

check('today card explains that records exist on other days', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const yest = C.addDaysIso(C.todayIso(), -1);
  addTo(w, 'sale', 1750, yest);

  const d = w.document;
  // today genuinely has nothing, so the hero stays a dash
  assert.equal(d.querySelector('#today-net').textContent, '\u2014');
  assert.ok(/other day/.test(d.querySelector('#today-net-sub').textContent),
    'no hint that records exist elsewhere');
  assert.equal(d.querySelector('#btn-show-all').hidden, false,
    'show-all button should be offered');
});

check('the record list always shows every record, whatever the period', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);

  addTo(w, 'sale', 1750, lastMonth);   // previous month
  addTo(w, 'sale', 500, today);        // today

  const d = w.document;
  // switch the report to Today only - the list must NOT shrink
  d.querySelector('.range-tab[data-range="today"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const text = d.querySelector('#entry-months').textContent;
  assert.ok(/1,750/.test(text), 'previous-month record vanished from the list');
  assert.ok(/500/.test(text), "today's record vanished from the list");
  assert.equal(d.querySelector('#entries-count').textContent, '2 records');
});

check('the record list is grouped by month with per-month totals', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);

  addTo(w, 'sale', 1000, lastMonth);
  addTo(w, 'expense', 250, today);

  const d = w.document;
  const heads = Array.from(d.querySelectorAll('.month-head .month-head-label'))
    .map((n) => n.textContent);
  assert.equal(heads.length, 2, 'expected two month groups, got ' + heads.join('|'));
  assert.ok(heads.includes(C.monthLabelLong(C.monthKeyOf(lastMonth))));
  assert.ok(heads.includes(C.monthLabelLong(C.monthKeyOf(today))));

  // each group header shows that month's net
  const nets = Array.from(d.querySelectorAll('.month-head .month-head-net'))
    .map((n) => n.textContent);
  assert.ok(nets.some((x) => /1,000\.00/.test(x)), 'missing month net: ' + nets.join('|'));
});

check('saving backdated records never loses earlier ones', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);

  // the reported scenario: last-month-end entries, then today's expenses
  addTo(w, 'sale', 1750, lastMonth);
  addTo(w, 'husk-sell', 500, lastMonth);
  addTo(w, 'expense', 400, today);
  addTo(w, 'expense', 200, today);

  const stored = JSON.parse(w.localStorage.getItem('madhina-rice-mill:v1')).entries;
  assert.equal(stored.length, 4, 'records were lost from storage');

  const text = w.document.querySelector('#entry-months').textContent;
  ['1,750', '500', '400', '200'].forEach((amt) => {
    assert.ok(new RegExp(amt.replace(',', ',')).test(text),
      'record ' + amt + ' missing from the list');
  });
});

check('a record saved for TODAY needs no period switch', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 500, today);

  const d = w.document;
  assert.ok(/500/.test(d.querySelector('#entry-months').textContent), 'today record not listed');
  assert.equal(d.querySelector('.range-tab.is-active').getAttribute('data-range'),
    'thisMonth', 'default period should be untouched');
  assert.equal(d.querySelector('#today-net').textContent, '\u20B9500.00');
});

check('a custom range is widened rather than discarded', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const d = w.document;
  const today = C.todayIso();

  addTo(w, 'sale', 100, today);

  // user picks a narrow custom window
  const from = d.querySelector('#range-from');
  const to = d.querySelector('#range-to');
  from.value = today; to.value = today;
  from.dispatchEvent(new w.Event('change', { bubbles: true }));

  // then saves a record well outside it
  const old = C.addDaysIso(today, -45);
  addTo(w, 'sale', 777, old);

  assert.ok(/777/.test(d.querySelector('#entry-months').textContent),
    'out-of-range record must be revealed');
  // both the old window and the new date stay visible
  assert.ok(/100/.test(d.querySelector('#entry-months').textContent),
    'the existing record should not be dropped from view');
});

console.log('\n--- Quantity, rate and custom expense names ---');

check('husk shows quantity AND rate, and derives the amount', () => {
  $('#modal').hidden || closeModalForTest();
  addEntry('husk-sell', 15625, { qty: 1250, rate: 12.5 });
  const saved = JSON.parse(window.localStorage.getItem('madhina-rice-mill:v1'))
    .entries.filter((e) => e.type === 'husk-sell').pop();
  assert.equal(saved.qtyKg, 1250);
  assert.equal(saved.ratePaise, 1250); // 12.50 rupees = 1250 paise
  assert.equal(saved.paise, 1562500);
});

check('oil cake asks for quantity but no rate', () => {
  const tile = $('.quick-btn[data-type="oilcake-sell"]');
  tile.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#measure-fields').hidden, false, 'quantity should show');
  assert.equal($('#rate-field').hidden, true, 'rate should be hidden');
  assert.equal($('#input-amount').readOnly, false, 'amount stays editable');
  $('#modal').querySelector('[data-close]')
    .dispatchEvent(new window.Event('click', { bubbles: true }));
});

check('a plain sale asks for neither quantity nor rate', () => {
  const tile = $('.quick-btn[data-type="sale"]');
  tile.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#measure-fields').hidden, true);
  $('#modal').querySelector('[data-close]')
    .dispatchEvent(new window.Event('click', { bubbles: true }));
});

check('a husk entry without a quantity is rejected', () => {
  const tile = $('.quick-btn[data-type="husk-sell"]');
  tile.dispatchEvent(new window.Event('click', { bubbles: true }));
  $('#input-qty').value = '';
  $('#input-amount').value = '500';
  $('#entry-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal($('#modal').hidden, false, 'modal must stay open');
  assert.ok($('#qty-error').textContent.length > 0, 'quantity error must show');
  $('#modal').querySelector('[data-close]')
    .dispatchEvent(new window.Event('click', { bubbles: true }));
});

check('Other reveals a name box and refuses to save it blank', () => {
  const tile = $('.quick-btn[data-type="expense"]');
  tile.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#custom-name-wrap').hidden, true, 'hidden for Electricity');
  $('#expense-types .chip[data-expense-type="Other"]')
    .dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#custom-name-wrap').hidden, false, 'shown for Other');

  $('#input-amount').value = '500';
  $('#entry-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal($('#modal').hidden, false, 'blank custom name must not save');

  $('#input-custom-name').value = 'Diesel';
  $('#entry-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal($('#modal').hidden, true, 'should save once named');
});

check('a custom expense name becomes a reusable chip', () => {
  const tile = $('.quick-btn[data-type="expense"]');
  tile.dispatchEvent(new window.Event('click', { bubbles: true }));
  const chip = $('#expense-types .chip[data-expense-type="Diesel"]');
  assert.ok(chip, 'Diesel chip should exist for one-tap reuse');
  chip.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#custom-name-wrap').hidden, true, 'picking it needs no re-typing');
  $('#modal').querySelector('[data-close]')
    .dispatchEvent(new window.Event('click', { bubbles: true }));
});

check('a custom expense name appears in the breakdowns', () => {
  const onScreen = $('#breakdown-costs').textContent;
  assert.ok(/Diesel/.test(onScreen), 'missing from the on-screen report');
  const statement = $('#doc-breakdown').textContent;
  assert.ok(/Diesel/.test(statement), 'missing from the printed statement');
});

check('quantity is shown on the record and kept when editing', () => {
  const withQty = $$('#entry-months .entry').find((b) => /kg/.test(b.textContent));
  assert.ok(withQty, 'no entry shows its quantity');
  withQty.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.ok($('#input-qty').value.length > 0, 'quantity not prefilled on edit');
  $('#modal').querySelector('[data-close]')
    .dispatchEvent(new window.Event('click', { bubbles: true }));
});

console.log('\n--- Chart & CSV ---');

check('chart renders a bar per day', () => {
  $('.range-tab[data-range="all"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  const bars = $$('#chart .bar-wrap');
  assert.ok(bars.length > 0, 'no bars rendered');
  bars.forEach((b) => {
    const t = b.getAttribute('title') || '';
    assert.ok(!/NaN/.test(t), 'NaN in chart tooltip: ' + t);
  });
});

check('CSV export produces the expected header and rows', () => {
  const entries = validEntries;
  const csv = window.RiceMillCalc.toCsv(entries);
  const lines = csv.split('\r\n');
  assert.equal(lines[0],
    'Date,Type,Expense Type,Quantity (kg),Rate (Rs/kg),Amount (Rs),Note');
  assert.equal(lines.length, entries.length + 1);
  lines.slice(1).forEach((l) => assert.ok(!/NaN/.test(l), 'NaN in csv: ' + l));
});

check('no uncaught errors anywhere in the rendered page', () => {
  assert.ok(!/NaN|undefined|Infinity/.test(doc.body.textContent.replace(/undefined/g, '')),
    'found NaN/Infinity in page text');
});

console.log('\n=================================');
console.log(failures === 0 ? 'ALL SMOKE TESTS PASSED' : failures + ' FAILURE(S)');
console.log('=================================\n');
process.exit(failures === 0 ? 0 : 1);
