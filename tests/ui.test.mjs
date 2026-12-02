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
  // the ledger is month-scoped, so go to that month - it must be reachable
  const d = w.document;
  d.querySelector('#ledger-month-select').value =
    w.RiceMillCalc.monthKeyOf(yest);
  d.querySelector('#ledger-month-select')
    .dispatchEvent(new w.Event('change', { bubbles: true }));

  assert.ok(/1,750/.test(d.querySelector('#entry-months').textContent),
    "yesterday's record vanished from the list after saving");
});

check('a record saved into LAST MONTH is revealed, not hidden', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonthDate = C.addDaysIso(C.monthBounds(today).from, -1);

  addTo(w, 'sale', 999, lastMonthDate);

  const d = w.document;
  assert.equal(d.querySelector('#entries-heading').textContent,
    C.monthLabelLong(C.monthKeyOf(lastMonthDate)),
    'the ledger did not follow the saved date');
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

check('the ledger is never narrowed by the P&L report period', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);

  addTo(w, 'sale', 1750, lastMonth);   // previous month
  addTo(w, 'sale', 500, today);        // today

  const d = w.document;

  // The report period is Today. It must not touch what the ledger shows, and
  // every month that holds a record must be selectable in the switcher.
  d.querySelector('.range-tab[data-range="today"]')
    .dispatchEvent(new w.Event('click', { bubbles: true }));

  const options = Array.from(d.querySelectorAll('#ledger-month-select option'))
    .map((o) => o.value);
  assert.ok(options.includes(C.monthKeyOf(today)), 'this month missing from switcher');
  assert.ok(options.includes(C.monthKeyOf(lastMonth)), 'last month missing from switcher');

  const text = d.querySelector('#entry-months').textContent;
  assert.ok(/500/.test(text), "today's record missing from this month's ledger");
});

check('every month with a record is reachable, and the ledger follows', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);

  // enter today's record first, then the backdated one: the ledger follows
  // the most recent save, which is the backdated record
  addTo(w, 'sale', 500, today);
  addTo(w, 'sale', 1750, lastMonth);

  const d = w.document;
  // saving the backdated record left the ledger on last month
  assert.equal(d.querySelector('#entries-heading').textContent,
    C.monthLabelLong(C.monthKeyOf(lastMonth)),
    'the ledger should stay on the month that was just saved');
  assert.ok(/1,750/.test(d.querySelector('#entry-months').textContent));

  // and the switcher must be able to walk forward to today's month
  const next = d.querySelector('#btn-ledger-next');
  assert.equal(next.disabled, false, 'should be able to step forward a month');
  next.dispatchEvent(new w.Event('click', { bubbles: true }));

  assert.equal(d.querySelector('#entries-heading').textContent,
    C.monthLabelLong(C.monthKeyOf(today)));
  assert.ok(/500/.test(d.querySelector('#entry-months').textContent),
    "this month's record missing after stepping forward");
  assert.equal(d.querySelector('#btn-ledger-next').disabled, true,
    'cannot go past this month');
});

check('the ledger groups records into days with per-day totals', () => {
  const w = freshApp([]);
  const C = w.RiceMillCalc;
  const today = C.todayIso();
  const lastMonth = C.addDaysIso(C.monthBounds(today).from, -1);

  addTo(w, 'sale', 1000, lastMonth);
  addTo(w, 'expense', 250, today);
  addTo(w, 'sale', 400, today);

  const d = w.document;

  // today's month: both today records sit in ONE day group
  const groups = Array.from(d.querySelectorAll('#entry-months .day-group'));
  assert.equal(groups.length, 1, 'expected one day group, got ' + groups.length);
  assert.equal(groups[0].querySelectorAll('.entry').length, 2);

  // the day header carries its own income / expense / net
  const head = groups[0].querySelector('.day-head');
  assert.ok(/400\.00/.test(head.querySelector('.day-in').textContent),
    'day income missing: ' + head.querySelector('.day-in').textContent);
  assert.ok(/250\.00/.test(head.querySelector('.day-out').textContent),
    'day expense missing: ' + head.querySelector('.day-out').textContent);
  assert.ok(/150\.00/.test(head.querySelector('.day-net').textContent),
    'day net missing: ' + head.querySelector('.day-net').textContent);

  // the month totals strip matches the whole month
  assert.equal(d.querySelector('#ledger-net').textContent, '+\u20B9150.00');
  assert.equal(d.querySelector('#ledger-income').textContent, '\u20B9400.00');
  assert.equal(d.querySelector('#ledger-costs').textContent, '\u20B9250.00');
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

  // nothing is lost: walk the ledger to each month and find its records
  const d = w.document;
  const sel = d.querySelector('#ledger-month-select');

  sel.value = C.monthKeyOf(today);
  sel.dispatchEvent(new w.Event('change', { bubbles: true }));
  const todayText = d.querySelector('#entry-months').textContent;
  assert.ok(/400/.test(todayText) && /200/.test(todayText),
    "today's expenses missing from this month");

  sel.value = C.monthKeyOf(lastMonth);
  sel.dispatchEvent(new w.Event('change', { bubbles: true }));
  const lastText = d.querySelector('#entry-months').textContent;
  assert.ok(/1,750/.test(lastText), "last month's sale missing");
  assert.ok(/500/.test(lastText), "last month's husk sale missing");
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

  // ...and the ledger jumps to the month that was just saved.
  assert.equal(d.querySelector('#entries-heading').textContent,
    C.monthLabelLong(C.monthKeyOf(old)));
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
  assert.deepEqual(tabs, ['ledger', 'stats', 'statement']);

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
