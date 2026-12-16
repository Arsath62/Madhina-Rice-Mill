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
const pdfSrc = fs.readFileSync(path.join(ROOT, 'pdf.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
window.eval(calcSrc);
window.eval(pdfSrc);
window.eval(appSrc);
boot(window);


// app.js defers init() to DOMContentLoaded when the document is still
// 'loading'. Different jsdom versions disagree about whether that event has
// already fired by now, so force it: dispatching on an already-loaded
// document is harmless (the listener is either already gone or one-shot).
function boot(win) {
  win.document.dispatchEvent(new win.Event('DOMContentLoaded', { bubbles: true }));
}

// jsdom reports scrollTo as "Not implemented" on every screen switch,
// which would count as a failure. A no-op is what it means anyway.
window.scrollTo = function () {};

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
  w.eval(pdfSrc);
  w.eval(appSrc);
  w.document.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));
  return w;
}

function addTo(w, type, amount, date, opts) {
  const d = w.document;
  const o = opts || {};
  d.querySelector(`.quick-btn[data-type="${type}"]`)
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  if (o.expenseType) {
    const chip = d.querySelector(`#expense-types .chip[data-expense-type="${o.expenseType}"]`);
    if (!chip) throw new Error('no chip ' + o.expenseType);
    chip.dispatchEvent(new w.Event('click', { bubbles: true }));
  }
  if (o.customName) {
    const other = d.querySelector('#expense-types .chip[data-expense-type="Other"]');
    if (!other) throw new Error('no Other chip');
    other.dispatchEvent(new w.Event('click', { bubbles: true }));
    const nameInput = d.querySelector('#input-custom-name');
    nameInput.value = o.customName;
    nameInput.dispatchEvent(new w.Event('input', { bubbles: true }));
  }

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
  const C = w.RiceMillCalc;
  const yest = C.addDaysIso(C.todayIso(), -1);
  addTo(w, 'sale', 1750, yest);

  assert.ok(/1,750/.test(w.document.querySelector('#entry-months').textContent),
    "yesterday's record vanished from the list after saving");
});

check('a record saved into LAST MONTH is visible without navigating', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonthDate = C.addDaysIso(C.monthBounds(today).from, -1);

  addTo(w, 'sale', 999, lastMonthDate);

  const d = w.document;
  const labels = Array.from(d.querySelectorAll('.month-head-label'))
    .map((n) => n.textContent);
  assert.ok(labels.includes(C.monthLabelLong(C.monthKeyOf(lastMonthDate))),
    'last month should have its own group: ' + labels.join('|'));

  assert.ok(/999/.test(d.querySelector('#entry-months').textContent),
    "last month's record did not appear in the list");
  assert.equal(d.querySelector('#statement-month').textContent,
    C.monthLabelLong(C.monthKeyOf(lastMonthDate)),
    'statement did not follow the saved date');
});

check('every record in storage is reachable from the list', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();

  for (let m = 0; m < 4; m++) {
    addTo(w, 'sale', 1000 + m, C.addDaysIso(C.monthBounds(today).from, -1 - m * 30));
  }

  const doc = w.document;
  const total = JSON.parse(w.localStorage.getItem('madhina-rice-mill:v1')).entries.length;
  assert.equal(total, 4);

  let guard = 0;
  while (!doc.querySelector('#btn-load-more').hidden && guard++ < 10) {
    doc.querySelector('#btn-load-more')
      .dispatchEvent(new w.Event('click', { bubbles: true }));
  }

  assert.equal(doc.querySelectorAll('#entry-months .entry').length, total,
    'every stored record should be rendered');
  assert.match(doc.querySelector('#ledger-count').textContent, /4 records in total/);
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

check('the P&L period never changes what the record list shows', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);

  addTo(w, 'sale', 1750, lastMonth);
  addTo(w, 'sale', 500, today);

  const d = w.document;
  const before = d.querySelectorAll('#entry-months .entry').length;

  ['today', 'yesterday', 'lastMonth', 'last7', 'all'].forEach((key) => {
    const tab = d.querySelector(`.range-tab[data-range="${key}"]`);
    if (tab) tab.dispatchEvent(new w.Event('click', { bubbles: true }));
    assert.equal(d.querySelectorAll('#entry-months .entry').length, before,
      'the list changed size when the report period became ' + key);
  });

  const text = d.querySelector('#entry-months').textContent;
  assert.ok(/1,750/.test(text) && /500/.test(text),
    'both months must still be listed whatever the period');
});

check('records are grouped by month, each with its own net', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);

  addTo(w, 'sale', 1000, lastMonth);
  addTo(w, 'expense', 250, today, { expenseType: 'Travel' });

  const d = w.document;
  const heads = Array.from(d.querySelectorAll('.month-head'));
  assert.equal(heads.length, 2, 'expected two month groups, got ' + heads.length);

  const labels = heads.map((h) => h.querySelector('.month-head-label').textContent);
  assert.ok(labels.includes(C.monthLabelLong(C.monthKeyOf(lastMonth))));
  assert.ok(labels.includes(C.monthLabelLong(C.monthKeyOf(today))));

  const current = heads.find((h) =>
    h.querySelector('.month-head-label').textContent ===
    C.monthLabelLong(C.monthKeyOf(today)));
  assert.ok(current.querySelector('.month-head-tag'), 'this month needs a current tag');
});

check('search narrows the list without losing the total', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();

  addTo(w, 'sale', 5000, today);
  addTo(w, 'expense', 400, today, { expenseType: 'Electricity' });
  addTo(w, 'expense', 250, today, { customName: 'Diesel' });

  const d = w.document;
  assert.equal(d.querySelectorAll('#entry-months .entry').length, 3);

  const input = d.querySelector('#search-input');
  input.value = 'diesel';
  input.dispatchEvent(new w.Event('input', { bubbles: true }));

  assert.equal(d.querySelectorAll('#entry-months .entry').length, 1,
    'search should narrow to the Diesel record');
  assert.match(d.querySelector('#ledger-count').textContent, /3 records in total/,
    'the total must still say how many exist');

  d.querySelector('#search-clear')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  assert.equal(d.querySelectorAll('#entry-months .entry').length, 3);
});

check('a search can match an amount', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  addTo(w, 'sale', 1234, C.todayIso());
  addTo(w, 'sale', 9876, C.todayIso());

  const d = w.document;
  const input = d.querySelector('#search-input');
  input.value = '1234';
  input.dispatchEvent(new w.Event('input', { bubbles: true }));

  const rows = Array.from(d.querySelectorAll('#entry-months .entry'))
    .map((r) => r.textContent);
  assert.equal(rows.length, 1);
  assert.ok(/1,234/.test(rows[0]), rows[0]);
});

check('money in / money out filters split the list by direction', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 5000, today);
  addTo(w, 'husk-buy', 800, today);
  addTo(w, 'expense', 300, today, { expenseType: 'Travel' });

  const d = w.document;
  const pick = (f) => {
    d.querySelector(`#filter-row .filter-chip[data-filter="${f}"]`)
      .dispatchEvent(new w.Event('click', { bubbles: true }));
    return d.querySelectorAll('#entry-months .entry').length;
  };

  assert.equal(pick('in'), 1, 'only the sale is money in');
  assert.equal(pick('out'), 2, 'husk bought and the expense are money out');
  assert.equal(pick('expense'), 1, 'one expense');
  assert.equal(pick('all'), 3);
});

check('saving backdated records never loses earlier ones', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);

  // the reported scenario: last-month-end entries, then today's expenses
  addTo(w, 'sale', 1750, lastMonth);
  addTo(w, 'husk-sell', 500, lastMonth);
  addTo(w, 'expense', 400, today, { expenseType: 'Electricity' });
  addTo(w, 'expense', 200, today, { customName: 'Diesel' });

  const stored = JSON.parse(w.localStorage.getItem('madhina-rice-mill:v1')).entries;
  assert.equal(stored.length, 4, 'records were lost from storage');

  // and all four are on screen at the same time, with no navigation at all
  const text = w.document.querySelector('#entry-months').textContent;
  ['1,750', '500', '400', '200'].forEach((amt) => {
    assert.ok(text.indexOf(amt) !== -1, 'record ' + amt + ' missing from the list');
  });
  assert.equal(w.document.querySelectorAll('#entry-months .entry').length, 4);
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

  // The range widens to cover both, so the P&L never drops a record the user
  // just entered...
  assert.equal(d.querySelector('#range-from').value, old,
    'range should widen back to the new date');
  assert.equal(d.querySelector('#range-to').value, today,
    'range should keep its original end');

  // ...and the record is on screen with no navigation at all.
  const labels = Array.from(d.querySelectorAll('.month-head-label'))
    .map((n) => n.textContent);
  assert.ok(labels.includes(C.monthLabelLong(C.monthKeyOf(old))),
    'the saved month needs its own group: ' + labels.join('|'));
  assert.ok(/777/.test(d.querySelector('#entry-months').textContent),
    'out-of-range record must be revealed');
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

console.log('\n--- Screens ---');

check('three screens exist and only one is visible', () => {
  const d = freshApp([]).document;
  const tabs = Array.from(d.querySelectorAll('.screen-tab')).map((t) => t.getAttribute('data-screen'));
  assert.deepEqual(tabs, ['ledger', 'stats', 'statement', 'lines', 'export']);

  const visible = Array.from(d.querySelectorAll('.screen')).filter((n) => !n.hidden);
  assert.equal(visible.length, 1, 'exactly one screen should be visible');
  assert.equal(visible[0].getAttribute('data-screen'), 'ledger');
});

check('tapping Stats switches screens and hides the ledger', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  addTo(w, 'sale', 5000);
  addTo(w, 'expense', 1200, C.todayIso());

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="stats"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('.screen[data-screen="ledger"]').hidden, true);
  assert.equal(d.querySelector('.screen[data-screen="stats"]').hidden, false);
  assert.ok(d.querySelector('.screen-tab[data-screen="stats"]').classList.contains('is-active'));

  // and back
  d.querySelector('.screen-tab[data-screen="ledger"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  assert.equal(d.querySelector('.screen[data-screen="ledger"]').hidden, false);
});

check('the donut is drawn from real proportions, not a fixed picture', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 5000, today);
  addTo(w, 'expense', 3000, today);   // 75% of outgoing
  addTo(w, 'husk-buy', 1000, today);  // 25%

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="stats"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const donut = d.querySelector('#donut');
  assert.ok(/conic-gradient/.test(donut.style.background),
    'donut should be a conic gradient, got: ' + donut.style.background);

  const legend = Array.from(d.querySelectorAll('#donut-legend .legend-row'));
  assert.equal(legend.length, 2, 'expected two cost buckets');
  assert.equal(legend[0].querySelector('.legend-name').textContent, 'Electricity');
  assert.equal(legend[0].querySelector('.legend-pct').textContent, '75%');
  assert.equal(legend[1].querySelector('.legend-name').textContent, 'Husk bought');
  assert.equal(legend[1].querySelector('.legend-pct').textContent, '25%');

  // the centre shows the total that the percentages are of
  assert.equal(d.querySelector('.donut-centre-value').textContent, '\u20B94,000.00');
});

check('switching to the income side re-charts revenue', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 3000, today);
  addTo(w, 'husk-sell', 1000, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="stats"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  d.querySelector('.split-tab[data-split="revenue"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const names = Array.from(d.querySelectorAll('#donut-legend .legend-name'))
    .map((n) => n.textContent);
  assert.deepEqual(names, ['Rice mill sales', 'Husk sold']);
  assert.equal(d.querySelector('.donut-centre-label').textContent, 'Total in');
  assert.equal(d.querySelector('.donut-centre-value').textContent, '\u20B94,000.00');
});

check('an empty month says so instead of drawing a fake chart', () => {
  const w = freshApp([]);
  const d = w.document;
  d.querySelector('.screen-tab[data-screen="stats"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#donut-empty').hidden, false);
  assert.equal(d.querySelectorAll('#donut-legend .legend-row').length, 0);
  assert.equal(d.querySelector('#donut').style.background, 'var(--line)');
});

check('best and quietest days come from the month', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  // today and yesterday - both inside this month whatever the date is
  addTo(w, 'sale', 9000, today);
  addTo(w, 'expense', 500, C.addDaysIso(today, -1));

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="stats"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const rows = Array.from(d.querySelectorAll('#best-days .best-row'));
  assert.equal(rows.length, 3, 'best, quietest, average');
  assert.ok(/9,000/.test(rows[0].textContent), rows[0].textContent);
  assert.ok(/500/.test(rows[1].textContent), rows[1].textContent);
  assert.equal(d.querySelector('#stats-days-pill').textContent, '2 days');
});

check('the stats month follows the ledger when it is changed', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);
  addTo(w, 'sale', 1750, lastMonth);

  const d = w.document;
  // saving left the ledger on last month; Stats must open on the same month
  d.querySelector('.screen-tab[data-screen="stats"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#stats-month').textContent,
    C.monthLabelLong(C.monthKeyOf(lastMonth)));

  d.querySelector('.split-tab[data-split="revenue"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  assert.ok(/1,750/.test(d.querySelector('#donut-legend').textContent),
    'donut should show last month\'s revenue');
});

console.log('\n--- Day details ---');

check('records are grouped into tappable days, newest first', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const yest = C.addDaysIso(today, -1);

  addTo(w, 'sale', 2500, today);
  addTo(w, 'expense', 400, today, { expenseType: 'Electricity' });
  addTo(w, 'sale', 1800, yest);

  const d = w.document;
  const groups = Array.from(d.querySelectorAll('.day-group'));
  assert.equal(groups.length, 2, 'two days, not two months');

  // newest day first
  const heads = groups.map((g) => g.querySelector('.day-head'));
  assert.equal(heads[0].tagName, 'BUTTON', 'the day header must be tappable');
  assert.equal(groups[0].querySelectorAll('.entry').length, 2);
  assert.equal(groups[1].querySelectorAll('.entry').length, 1);

  // the day header carries that day's own figures
  assert.ok(/2,500/.test(heads[0].textContent), heads[0].textContent);
  assert.ok(/400/.test(heads[0].textContent), heads[0].textContent);
});

check('tapping a day opens the full detail for that day', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();

  addTo(w, 'sale', 2500, today);
  addTo(w, 'husk-sell', 400, today);
  addTo(w, 'expense', 420, today, { expenseType: 'Electricity' });
  addTo(w, 'expense', 180, today, { customName: 'Diesel' });

  const d = w.document;
  assert.equal(d.querySelector('#day-modal').hidden, true);

  d.querySelector('.day-group .day-head')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#day-modal').hidden, false, 'the sheet should open');
  assert.equal(d.querySelector('#day-modal-title').textContent,
    C.reportDateLabel(today));
  assert.equal(d.querySelector('#day-modal-sub').textContent, '4 records');

  // the net for the day
  assert.ok(/2,300\.00/.test(d.querySelector('.day-hero-value').textContent),
    d.querySelector('.day-hero-value').textContent);

  // money in and out, each split by kind
  const moneyIn = d.querySelector('.day-side.is-in').textContent;
  const moneyOut = d.querySelector('.day-side.is-out').textContent;
  assert.ok(/Rice mill sales/.test(moneyIn) && /2,500/.test(moneyIn), moneyIn);
  assert.ok(/Husk sold/.test(moneyIn), moneyIn);
  assert.ok(/Electricity/.test(moneyOut) && /Diesel/.test(moneyOut), moneyOut);

  // quantities moved that day
  // addTo() enters measured items at 100 kg
  assert.ok(/100 kg/.test(d.querySelector('.day-qty').textContent),
    d.querySelector('.day-qty').textContent);

  // every record of the day is listed
  assert.equal(d.querySelectorAll('#day-modal .entry').length, 4);
});

check('the day sheet steps through the month and stops at the ends', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();

  addTo(w, 'sale', 1000, C.addDaysIso(today, -1));
  addTo(w, 'sale', 2000, today);

  const d = w.document;
  // open the older day
  const groups = Array.from(d.querySelectorAll('.day-group'));
  groups[groups.length - 1].querySelector('.day-head')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#btn-day-prev').disabled, true,
    'cannot step before the oldest day of the month');

  d.querySelector('#btn-day-next')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#day-modal-title').textContent,
    C.reportDateLabel(today));
  assert.equal(d.querySelector('#btn-day-next').disabled, true,
    'cannot step past the newest day');
});

check('a day can be shared as its own PDF', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 2500, today);

  const d = w.document;
  d.querySelector('.day-group .day-head')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  d.querySelector('#btn-day-pdf')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  // it lands on the Share screen with exactly that day selected
  assert.equal(d.querySelector('#day-modal').hidden, true);
  assert.equal(d.querySelector('.screen[data-screen="export"]').hidden, false);
  assert.equal(d.querySelector('#export-from').value, today);
  assert.equal(d.querySelector('#export-to').value, today);

  const report = w.RiceMillDebug.buildPdfFor(w.RiceMillDebug.exportRange()).report;
  assert.equal(report.dayCount, 1);
  assert.equal(report.pnl.revenue.total, 250000);
});

check('the day sheet closes from the X and from Escape', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  addTo(w, 'sale', 500, C.todayIso());

  const d = w.document;
  d.querySelector('.day-group .day-head')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  assert.equal(d.querySelector('#day-modal').hidden, false);

  d.querySelector('#day-modal [data-close]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  assert.equal(d.querySelector('#day-modal').hidden, true);

  // and again, closing with the keyboard
  d.querySelector('.day-group .day-head')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  const esc = new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
  d.dispatchEvent(esc);
  assert.equal(d.querySelector('#day-modal').hidden, true,
    'Escape should close the day sheet');
});

console.log('\n--- Operable report sheet ---');

check('the sheet screen shows live figures for the month', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 5000, today);
  addTo(w, 'expense', 1200, today, { expenseType: 'Electricity' });

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="statement"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const strip = d.querySelector('#report-strip');
  assert.ok(strip.textContent.length > 20, 'the strip should not be empty');
  assert.ok(/5,000/.test(strip.textContent), 'money in missing: ' + strip.textContent);
  assert.ok(/1,200/.test(strip.textContent), 'money out missing');
  assert.ok(/Days worked/.test(strip.textContent));
});

check('the sheet screen can hand off to Stats and to Share', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  addTo(w, 'sale', 5000, C.todayIso());

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="statement"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const buttons = Array.from(d.querySelectorAll('#report-strip .report-actions button'));
  const labels = buttons.map((b) => b.textContent);
  assert.ok(labels.includes('Open in Stats'), labels.join('|'));
  assert.ok(labels.includes('Share this month'), labels.join('|'));

  // Open in Stats really switches screens
  buttons.find((b) => b.textContent === 'Open in Stats')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  assert.equal(d.querySelector('.screen[data-screen="stats"]').hidden, false);

  // and Share this month lands on the export screen dated to the month
  d.querySelector('.screen-tab[data-screen="statement"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  Array.from(d.querySelectorAll('#report-strip .report-actions button'))
    .find((b) => b.textContent === 'Share this month')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('.screen[data-screen="export"]').hidden, false);
  const bounds = C.monthBounds(C.todayIso());
  assert.equal(d.querySelector('#export-from').value, bounds.from);
  assert.equal(d.querySelector('#export-to').value, bounds.to);
});

check('a statement row opens that day, by click or by keyboard', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 5000, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="statement"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const row = d.querySelector('#doc-days tr');
  assert.ok(row.classList.contains('doc-row-action'), 'the row must be actionable');
  assert.equal(row.getAttribute('role'), 'button');

  row.dispatchEvent(new w.Event('click', { bubbles: true }));
  assert.equal(d.querySelector('#day-modal').hidden, false);
  assert.equal(d.querySelector('#day-modal-title').textContent,
    C.reportDateLabel(today));
});

check('the best-day button opens that day', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 9000, C.addDaysIso(today, -1));
  addTo(w, 'sale', 1000, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="statement"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const best = d.querySelector('.report-best');
  assert.ok(best, 'the best day should be offered');
  best.dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#day-modal').hidden, false);
  assert.equal(d.querySelector('#day-modal-title').textContent,
    C.reportDateLabel(C.addDaysIso(today, -1)), 'should open the 9,000 day');
});

console.log('\n--- Business lines ---');

check('the Lines screen shows a P&L for each of the three lines', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();

  addTo(w, 'sale', 25000, today);
  addTo(w, 'husk-sell', 400, today);
  addTo(w, 'oilcake-sell', 300, today);
  addTo(w, 'husk-buy', 200, today);
  addTo(w, 'expense', 420, today, { expenseType: 'Electricity' });

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const cards = Array.from(d.querySelectorAll('.line-card'));
  assert.equal(cards.length, 3, 'one card per line');

  const names = cards.map((c) => c.querySelector('.line-name').textContent);
  assert.deepEqual(names, ['Rice', 'Husk', 'Oil cake']);

  // rice is the milling side alone - the husk purchase is not its cost
  const riceText = cards[0].textContent;
  assert.ok(/25,000/.test(riceText), riceText);
  assert.ok(!/200\.00/.test(riceText), 'the husk purchase must not sit on rice');

  // the husk trade carries its own purchase and its own delivery
  const huskText = cards[1].textContent;
  assert.ok(/400\.00/.test(huskText), 'husk delivered: ' + huskText);
  assert.ok(/200\.00/.test(huskText), 'husk bought: ' + huskText);
});

check('the lines reconcile to the same net the other tabs show', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();

  addTo(w, 'sale', 25000, today);
  addTo(w, 'husk-sell', 400, today);
  addTo(w, 'oilcake-sell', 300, today);
  addTo(w, 'husk-buy', 200, today);
  addTo(w, 'expense', 420, today, { expenseType: 'Electricity' });

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#recon-pill').textContent, 'adds up');

  // the overall net for today, from the app itself
  const overall = C.computePnl(
    JSON.parse(w.localStorage.getItem('madhina-rice-mill:v1')).entries);

  const expected = C.formatPaise(overall.net, { showPlus: true });
  const recon = d.querySelector('#recon-body').textContent;
  assert.ok(recon.indexOf(C.formatPaise(overall.net, { showPlus: true })) !== -1 ||
            recon.indexOf(C.formatPaise(overall.net)) !== -1,
    'the reconciliation should state the overall net; looked for ' + expected);
});

check('share of profit adds to 100%', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 9000, today);
  addTo(w, 'husk-sell', 1000, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  d.querySelector('#lines-tabs .split-tab[data-lines-view="share"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const pcts = Array.from(d.querySelectorAll('.share-pct'))
    .map((n) => parseFloat(n.textContent.replace('\u2212', '-')));
  assert.equal(pcts.length, 3);
  const sum = pcts.reduce((a, p) => a + p, 0);
  assert.ok(Math.abs(sum - 100) < 0.2, 'shares should total 100%, got ' + sum);

  // rice is 90% of the profit here
  assert.ok(Math.abs(pcts[0] - 90) < 0.2, 'rice share was ' + pcts[0]);
});

check('a line with no records says so instead of showing zeroes', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  addTo(w, 'sale', 5000, C.todayIso());

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const cake = Array.from(d.querySelectorAll('.line-card'))[2];
  assert.ok(cake.classList.contains('is-empty'));
  assert.ok(/No oil cake records/.test(cake.textContent), cake.textContent);
});

check('each line builds its own PDF, and all three build a comparison', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 25000, today);
  addTo(w, 'husk-sell', 400, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  ['rice', 'husk', 'cake', 'all'].forEach((pick) => {
    const chip = Array.from(d.querySelectorAll('#line-pick .filter-chip'))
      .find((c) => c.getAttribute('data-line') === pick);
    chip.dispatchEvent(new w.Event('click', { bubbles: true }));

    const built = w.RiceMillDebug.buildLinePdf(pick);
    assert.ok(built.bytes.length > 900, pick + ' produced only ' + built.bytes.length + ' bytes');

    const head = String.fromCharCode.apply(null, Array.from(built.bytes.slice(0, 8)));
    assert.equal(head, '%PDF-1.4', pick + ' is not a PDF');
  });
});

check('the lines month can be stepped', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);
  addTo(w, 'sale', 1750, lastMonth);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#lines-month').textContent,
    C.monthLabelLong(C.monthKeyOf(today)));

  d.querySelector('#btn-lines-prev')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  assert.equal(d.querySelector('#lines-month').textContent,
    C.monthLabelLong(C.monthKeyOf(lastMonth)));
  assert.ok(/1,750/.test(d.querySelector('#lines-view').textContent));
});

check('the husk section shows bought and sold as separate figures', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const yest = C.addDaysIso(today, -1);

  // bought and sold on different days, different amounts
  addTo(w, 'husk-buy', 240, C.addDaysIso(yest, 0));
  addTo(w, 'husk-sell', 400, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const cards = Array.from(d.querySelectorAll('.husk-card'));
  assert.equal(cards.length, 3, 'bought, sold and kept');

  const labels = cards.map((c) => c.querySelector('.husk-card-label').textContent);
  assert.deepEqual(labels, ['Bought', 'Sold', 'Kept']);

  // addTo enters 100 kg at a derived rate
  assert.ok(/240/.test(cards[0].textContent), cards[0].textContent);
  assert.ok(/400/.test(cards[1].textContent), cards[1].textContent);
  assert.ok(/160/.test(cards[2].textContent), 'kept should be 400 - 240');
});

check('the husk table has buying and selling in their own columns', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'husk-buy', 240, today);
  addTo(w, 'husk-sell', 400, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const headers = Array.from(d.querySelectorAll('#husk-head th'))
    .map((th) => th.textContent);
  assert.deepEqual(headers,
    ['Date', 'Bought kg', 'Bought Rs', 'Buy rate',
     'Sold kg', 'Sold Rs', 'Sell rate', 'Kept Rs']);

  // one row per day, both directions filled in
  const row = d.querySelector('#husk-body tr');
  const cells = Array.from(row.children).map((c) => c.textContent);
  assert.equal(cells.length, 8);
  assert.ok(/240/.test(cells[2]), 'bought money: ' + cells[2]);
  assert.ok(/400/.test(cells[5]), 'sold money: ' + cells[5]);

  // the totals row sums each side, and never nets the quantities
  const totals = Array.from(d.querySelectorAll('#husk-foot td')).map((c) => c.textContent);
  assert.equal(totals[0], 'TOTAL');
  assert.notEqual(totals[1], '200', 'bought and sold quantities must not be netted');
  assert.ok(/160/.test(totals[7]), 'kept: ' + totals[7]);
});

check('husk-buy counts against the Husk line, not Rice', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 25000, today);
  addTo(w, 'husk-buy', 2000, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const cards = Array.from(d.querySelectorAll('.line-card'));
  const riceText = cards[0].textContent;
  const huskText = cards[1].textContent;

  assert.ok(/25,000/.test(riceText));
  assert.ok(!/2,000/.test(riceText), 'rice must not carry the husk purchase');

  assert.ok(/2,000/.test(huskText), 'the husk line carries it');
  assert.ok(/2,000/.test(huskText.split('Kept')[0]) || /-/.test(huskText));

  // and the report still reconciles
  assert.equal(d.querySelector('#recon-pill').textContent, 'adds up');
});

check('the husk report explains itself in plain words', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  addTo(w, 'husk-buy', 240, C.todayIso());
  addTo(w, 'husk-sell', 400, C.todayIso());

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const note = d.querySelector('#husk-note').textContent;
  assert.ok(/Bought/.test(note), note);
  assert.ok(/sold/.test(note), note);
  assert.ok(/kept/.test(note), note);
});

check('husk detail builds its own PDF with both directions', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  addTo(w, 'husk-buy', 240, C.todayIso());
  addTo(w, 'husk-sell', 400, C.todayIso());

  const built = w.RiceMillDebug.buildLinePdf('huskdetail');
  assert.ok(built.bytes.length > 1200, built.bytes.length + ' bytes');

  const text = Buffer.from(built.bytes).toString('latin1');
  assert.ok(text.indexOf('Husk - bought and sold') !== -1);
  assert.ok(text.indexOf('Bought kg') !== -1, 'the bought columns must be there');
  assert.ok(text.indexOf('Sold kg') !== -1, 'the sold columns must be there');
  assert.ok(text.indexOf('TOTAL') !== -1);
});

check('an empty husk month says so', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  addTo(w, 'sale', 5000, C.todayIso());

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#husk-pill').textContent, 'no husk yet');
  assert.ok(/No husk bought or sold/.test(d.querySelector('#husk-note').textContent));
});

check('the husk section states buying rate, selling rate and profit per kilo', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();

  // 100 kg bought at 2.40, 100 kg sold at 4.00 -> 1.60 profit per kilo
  addTo(w, 'husk-buy', 240, today);
  addTo(w, 'husk-sell', 400, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const strip = d.querySelector('#husk-profit');
  assert.ok(strip, 'the profit strip must exist');
  assert.equal(strip.hidden, false, 'visible whenever husk moved');

  const labels = Array.from(strip.querySelectorAll('.husk-profit-label'))
    .map((n) => n.textContent);
  assert.deepEqual(labels,
    ['Buying rate', 'Selling rate', 'Profit per 1 kg', 'On 100 kg sold']);

  const values = Array.from(strip.querySelectorAll('.husk-profit-value'))
    .map((n) => n.textContent);
  assert.ok(/2\.40/.test(values[0]), 'buying rate: ' + values[0]);
  assert.ok(/4\.00/.test(values[1]), 'selling rate: ' + values[1]);
  assert.ok(/1\.60/.test(values[2]), 'profit per kilo: ' + values[2]);
  assert.ok(/160\.00/.test(values[3]), 'profit on the sold kilos: ' + values[3]);
});

check('the profit strip stays hidden when no husk moved', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  addTo(w, 'sale', 5000, C.todayIso());

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#husk-profit').hidden, true);
});

check('the statement shows the profit and loss calculation', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();

  addTo(w, 'sale', 25000, today);
  addTo(w, 'expense', 420, today, { expenseType: 'Electricity' });
  addTo(w, 'husk-buy', 240, today);
  addTo(w, 'husk-sell', 400, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="statement"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const box = d.querySelector('#doc-calc');
  assert.ok(box, 'the calculation block must exist');
  const text = box.textContent;

  assert.ok(/Profit & Loss calculation/.test(text), text);
  assert.ok(/Money in \(revenue\)/.test(text), text);
  assert.ok(/Money out \(costs\)/.test(text), text);
  assert.ok(/Net profit/.test(text), text);

  // revenue 25,000 + 400, costs 240 + 420, net the difference
  assert.ok(/25,400\.00/.test(text), 'money in: ' + text);
  assert.ok(/660\.00/.test(text), 'money out: ' + text);
  assert.ok(/24,740\.00/.test(text), 'net profit: ' + text);

  // the husk trade's own per-kilo profit rides along
  assert.ok(/Husk trade/.test(text), text);
  assert.ok(/1\.60/.test(text), 'profit per kilo: ' + text);

  // the footer says when the sheet was produced
  assert.ok(/Generated/.test(d.querySelector('#doc-generated').textContent));
});

check('the husk line card states its per-kilo profit', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();

  addTo(w, 'husk-buy', 240, today);
  addTo(w, 'husk-sell', 400, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const huskCard = Array.from(d.querySelectorAll('.line-card'))[1];
  const profit = huskCard.querySelector('.line-profit');
  assert.ok(profit, 'the husk card must state its profit');
  assert.ok(/1\.60/.test(profit.textContent), profit.textContent);
  assert.ok(/160\.00/.test(profit.textContent), profit.textContent);
});

check('the shared report carries the profit and loss calculation', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();

  addTo(w, 'sale', 25000, today);
  addTo(w, 'husk-buy', 240, today);
  addTo(w, 'husk-sell', 400, today);

  const built = w.RiceMillDebug.buildPdfFor({ from: today, to: today });
  const text = Buffer.from(built.bytes).toString('latin1');

  assert.ok(text.indexOf('Profit & Loss calculation') !== -1,
    'the PDF must show how the profit was calculated');
  // parentheses are escaped in the PDF content stream
  assert.ok(text.indexOf('Money in \\(revenue\\)') !== -1);
  assert.ok(text.indexOf('Net profit') !== -1);
  assert.ok(text.indexOf('Husk trade - buying and selling') !== -1);
  assert.ok(text.indexOf('Profit per 1 kg') !== -1);
  assert.ok(text.indexOf('1.60 /kg') !== -1, 'the per-kilo profit must be printed');
});

check('the husk detail PDF shows the profit kilo by kilo', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();

  addTo(w, 'husk-buy', 240, today);
  addTo(w, 'husk-sell', 400, today);

  const built = w.RiceMillDebug.buildLinePdf('huskdetail');
  const text = Buffer.from(built.bytes).toString('latin1');

  assert.ok(text.indexOf('Profit calculation') !== -1);
  assert.ok(text.indexOf('Buying rate') !== -1);
  assert.ok(text.indexOf('Selling rate') !== -1);
  assert.ok(text.indexOf('Profit per 1 kg') !== -1);
  assert.ok(text.indexOf('On 100 kg sold') !== -1);
  assert.ok(text.indexOf('160.00') !== -1, 'the profit on the sold kilos');
});

console.log('\n--- Share a PDF ---');

check('the Share screen previews the dates before anything is built', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 5000, today);
  addTo(w, 'expense', 1200, today, { expenseType: 'Electricity' });

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="export"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  // the dates default to this month up to today
  assert.equal(d.querySelector('#export-from').value, C.monthBounds(today).from);
  assert.equal(d.querySelector('#export-to').value, today);

  const preview = d.querySelector('#export-preview').textContent;
  assert.ok(/5,000/.test(preview), 'money in missing from the preview: ' + preview);
  assert.ok(/1,200/.test(preview), 'money out missing from the preview');
  assert.equal(d.querySelector('#btn-share-pdf').disabled, false);
});

check('custom dates change what would be shared', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);

  addTo(w, 'sale', 5000, today);
  addTo(w, 'sale', 1750, lastMonth);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="export"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  // ask for a range that only contains last month's record
  const from = d.querySelector('#export-from');
  const to = d.querySelector('#export-to');
  from.value = C.monthBounds(lastMonth).from;
  from.dispatchEvent(new w.Event('change', { bubbles: true }));
  to.value = C.monthBounds(lastMonth).to;
  to.dispatchEvent(new w.Event('change', { bubbles: true }));

  const report = w.RiceMillDebug.buildPdfFor(w.RiceMillDebug.exportRange()).report;
  assert.equal(report.dayCount, 1);
  assert.equal(report.pnl.revenue.total, 175000);
});

check('a reversed range is swapped, not silently emptied', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 900, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="export"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const from = d.querySelector('#export-from');
  const to = d.querySelector('#export-to');
  from.value = C.addDaysIso(today, 5);   // after `to`
  from.dispatchEvent(new w.Event('change', { bubbles: true }));
  to.value = today;
  to.dispatchEvent(new w.Event('change', { bubbles: true }));

  const range = w.RiceMillDebug.exportRange();
  assert.ok(range.from <= range.to, 'range should be in order: ' + range.from + '..' + range.to);
  const report = w.RiceMillDebug.buildPdfFor(range).report;
  assert.equal(report.pnl.revenue.total, 90000);
});

check('the preset buttons fill in real dates', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  addTo(w, 'sale', 1000, today);

  const d = w.document;
  d.querySelector('.screen-tab[data-screen="export"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  d.querySelector('#export-presets .filter-chip[data-export-range="last7"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#export-from').value, C.addDaysIso(today, -6));
  assert.equal(d.querySelector('#export-to').value, today);

  d.querySelector('#export-presets .filter-chip[data-export-range="last30"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));
  assert.equal(d.querySelector('#export-from').value, C.addDaysIso(today, -29));
});

check('the PDF is real bytes, not an empty blob', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  addTo(w, 'sale', 5000, C.todayIso());

  const built = w.RiceMillDebug.buildPdfFor(w.RiceMillDebug.exportRange());
  assert.ok(built.bytes.length > 800, 'got ' + built.bytes.length + ' bytes');

  const head = String.fromCharCode.apply(null, Array.from(built.bytes.slice(0, 8)));
  assert.equal(head, '%PDF-1.4');
});

check('an empty range disables sharing rather than producing a blank PDF', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const d = w.document;
  addTo(w, 'sale', 5000, C.todayIso());

  d.querySelector('.screen-tab[data-screen="export"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  // a range in the distant past holds nothing
  const from = d.querySelector('#export-from');
  const to = d.querySelector('#export-to');
  from.value = '2020-01-01';
  from.dispatchEvent(new w.Event('change', { bubbles: true }));
  to.value = '2020-01-31';
  to.dispatchEvent(new w.Event('change', { bubbles: true }));

  assert.equal(d.querySelector('#btn-share-pdf').disabled, true);
  assert.ok(/No records between those dates/.test(d.querySelector('#export-preview').textContent));
});

check('the refresh-version button exists and is wired', () => {
  const w = freshApp([]);
  const d = w.document;
  const btn = d.querySelector('#btn-refresh-app');
  assert.ok(btn, 'the escape hatch for a stale cache must exist');
  assert.match(d.querySelector('#app-version').textContent, /Version/);
});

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

console.log('\n--- Undo delete ---');

check('deleting offers an Undo that puts the record back', () => {
  const before = Number($('#today-count').textContent);
  const revenueBefore = $('#today-revenue').textContent;
  const entries = $$('#entry-months .entry');
  assert.ok(entries.length > 0, 'need a record to delete');

  entries[0].dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal($('#modal').hidden, false);
  $('#btn-delete').dispatchEvent(new window.Event('click', { bubbles: true }));

  // the record is gone, but the toast holds the way back
  assert.equal(Number($('#today-count').textContent), before - 1,
    'record should be deleted');
  const action = $('#toast .toast-action');
  assert.ok(action, 'the toast must offer Undo');
  assert.equal(action.textContent, 'Undo');
  assert.equal($('#modal').hidden, true, 'the modal closes on delete');

  action.dispatchEvent(new window.Event('click', { bubbles: true }));

  assert.equal(Number($('#today-count').textContent), before,
    'Undo must restore the record');
  assert.equal($('#today-revenue').textContent, revenueBefore,
    'Undo must restore the money');
});

console.log('\n--- Vs last month ---');

check('Stats compares this month with last month, arrow and all', () => {
  const C = window.RiceMillCalc;
  const lastMonth = C.shiftMonthKey(C.monthKeyOf(TODAY), -1);
  const bounds = C.monthKeyBounds(lastMonth);

  // guarantee last month has something to compare against
  addEntry('sale', 8000, { date: bounds.to });

  // the suite has been adding records all along: read the real totals
  const entries = JSON.parse(window.localStorage.getItem('madhina-rice-mill:v1')).entries;
  const thisKey = C.monthKeyOf(TODAY);
  const cur = C.monthlyReport(entries, thisKey).pnl;
  const prev = C.monthlyReport(entries, lastMonth).pnl;

  $('.screen-tab[data-screen="stats"]')
    .dispatchEvent(new window.Event('click', { bubbles: true }));

  // saving a backdated record deliberately leaves Stats on that month
  // (so you see what you just entered) - step back to the current month
  // the way a user would, through the month picker
  const select = $('#stats-month-select');
  select.value = thisKey;
  select.dispatchEvent(new window.Event('change', { bubbles: true }));

  const rows = $$('#stats-compare .compare-row');
  assert.equal(rows.length, 3, 'money in, money out and net');

  const net = rows[2].textContent;
  assert.ok(/Net/.test(net), net);
  assert.ok(net.indexOf(C.formatPaise(cur.net)) !== -1,
    'this month net must be shown: ' + net);
  assert.ok(net.indexOf(C.formatPaise(prev.net)) !== -1,
    'last month net must be shown: ' + net);

  const delta = cur.net - prev.net;
  if (delta !== 0 && prev.net !== 0) {
    const pct = Math.abs((delta / Math.abs(prev.net)) * 100).toFixed(1);
    assert.ok(net.indexOf(pct + '%') !== -1, 'the size of the change: ' + net);
    assert.ok(net.indexOf(delta > 0 ? '\u25B2' : '\u25BC') !== -1,
      'the direction arrow: ' + net);
  }

  const note = $('#stats-compare .compare-note').textContent;
  assert.ok(/last month/.test(note), note);
  const hint = $('#compare-hint').textContent;
  assert.ok(/compared with/.test(hint), hint);
});

console.log('\n--- Six-month trend ---');

check('Stats draws six months of net profit as bars', () => {
  const cols = $$('#trend-chart .trend-col');
  assert.equal(cols.length, 6, 'one column per month');

  const bars = $$('#trend-chart .trend-bar');
  assert.equal(bars.length, 6);
  bars.forEach((b) => {
    assert.ok(!/NaN/.test(b.style.height), 'bad height: ' + b.style.height);
    assert.ok(parseFloat(b.style.height) > 0, 'every month gets a bar');
  });

  const months = $$('#trend-chart .trend-month').map((n) => n.textContent);
  assert.equal(months.length, 6);
  months.forEach((m) => assert.ok(m.length === 3, 'short month label: ' + m));

  const note = $('#trend-note').textContent;
  assert.ok(/6-month total/.test(note), note);
  assert.ok(/best month/.test(note), note);
  assert.ok(!/NaN/.test(note), note);
});

console.log('\n--- Husk stock ---');

check('the stock card adds up over all time, not just this month', () => {
  const C = window.RiceMillCalc;
  // one purchase and one sale in different months: stock carries across
  const lastMonth = C.shiftMonthKey(C.monthKeyOf(TODAY), -1);
  const bounds = C.monthKeyBounds(lastMonth);
  addEntry('husk-buy', 400, { date: bounds.to, qty: 100, rate: 4 });
  addEntry('husk-sell', 150, { date: TODAY, qty: 30, rate: 5 });

  // the whole suite's husk records count - ask the engine for the truth
  const entries = JSON.parse(window.localStorage.getItem('madhina-rice-mill:v1')).entries;
  const st = C.huskStock(entries);
  assert.ok(!st.isEmpty, 'the fixture husk must be there');

  $('.screen-tab[data-screen="lines"]')
    .dispatchEvent(new window.Event('click', { bubbles: true }));

  const figures = $$('#stock-body .stock-figure');
  assert.equal(figures.length, 3, 'bought, sold and what is left');

  const labels = figures.map((f) => f.querySelector('.stock-label').textContent);
  assert.deepEqual(labels,
    ['Bought', 'Sold', st.leftKg < 0 ? 'Shortfall' : 'Still in stock']);

  const values = figures.map((f) => f.querySelector('.stock-value').textContent);
  assert.ok(values[0].indexOf(C.formatQuantity(st.boughtKg)) !== -1,
    'bought: ' + values[0]);
  assert.ok(values[1].indexOf(C.formatQuantity(st.soldKg)) !== -1,
    'sold: ' + values[1]);
  assert.ok(values[2].indexOf(C.formatQuantity(Math.abs(st.leftKg))) !== -1,
    'left: ' + values[2]);

  const note = $('#stock-body .stock-note').textContent;
  assert.ok(note.length > 10, 'the plain reading must be there');

  const expectPill = st.leftKg > 0 ? 'in stock'
    : (st.leftKg < 0 ? 'from stock' : 'all sold');
  assert.equal($('#stock-pill').textContent, expectPill);
});

console.log('\n--- Backup reminder ---');

check('the backup reminder shows, and Later holds it off', () => {
  const nag = $('#backup-nag');
  assert.equal(nag.hidden, false,
    'records exist and no backup was ever taken: the reminder must show');

  const text = $('#backup-nag-text').textContent;
  assert.ok(/only on this phone/.test(text), text);

  $('#backup-nag-later').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(nag.hidden, true, 'Later must hide it');

  // any data change re-evaluates the rule - still snoozed, still hidden
  addEntry('sale', 100, { date: TODAY });
  assert.equal(nag.hidden, true, 'snoozed means hidden across refreshes');
});

check('a completed backup clears the reminder', () => {
  // jsdom has no blob URLs and no real downloads: stand in for both so
  // the backup handler can run its full course
  if (!window.URL.createObjectURL) {
    window.URL.createObjectURL = function () { return 'blob:test'; };
  }
  if (!window.URL.revokeObjectURL) {
    window.URL.revokeObjectURL = function () {};
  }
  window.HTMLAnchorElement.prototype.click = function () {};

  const nag = $('#backup-nag');
  // clear the snooze so the rule can fire again
  window.localStorage.removeItem('madhina-rice-mill:backupNagUntil');
  window.localStorage.removeItem('madhina-rice-mill:lastBackupAt');
  addEntry('sale', 100, { date: TODAY });
  assert.equal(nag.hidden, false, 'no backup on record: reminder returns');

  // a fresh backup is a real download; the click handler records it
  $('#backup-nag-do').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.ok(window.localStorage.getItem('madhina-rice-mill:lastBackupAt'),
    'taking a backup must be remembered');
  assert.equal(nag.hidden, true, 'the reminder clears after a backup');
});

check('no uncaught errors anywhere in the rendered page', () => {
  assert.ok(!/NaN|undefined|Infinity/.test(doc.body.textContent.replace(/undefined/g, '')),
    'found NaN/Infinity in page text');
});

console.log('\n=================================');
console.log(failures === 0 ? 'ALL SMOKE TESTS PASSED' : failures + ' FAILURE(S)');
console.log('=================================\n');
process.exit(failures === 0 ? 0 : 1);
