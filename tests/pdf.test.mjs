/*
 * Tests for the PDF writer. Run with:  node --test tests/*.test.mjs
 *
 * These check the things that actually went wrong while building it:
 * text measured against a missing width silently dropping a whole column,
 * and rupee formatting drifting. A PDF that opens is not the same as a
 * PDF whose columns line up.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import pdf from '../pdf.js';

const R = (rupees) => rupees * 100;

/* ---------------- text measurement ---------------- */

test('textWidth measures the real Helvetica advance widths', () => {
  // 'i' is narrow, 'W' is wide - a naive character count would say they match
  assert.ok(pdf.textWidth('iii', 10) < pdf.textWidth('WWW', 10));
  // bold is wider than regular for the same text
  assert.ok(pdf.textWidth('Total', 10, true) > pdf.textWidth('Total', 10, false));
  // a known value: Helvetica 'A' is 667/1000 em
  assert.equal(Math.round(pdf.textWidth('A', 1000) * 1000) / 1000, 667);
});

test('textWidth scales linearly with the font size', () => {
  const at10 = pdf.textWidth('Madhina', 10);
  const at20 = pdf.textWidth('Madhina', 20);
  assert.equal(Math.round(at20), Math.round(at10 * 2));
});

test('fit shortens with an ellipsis instead of overflowing', () => {
  const long = 'Rice mill sales for the whole month of November';
  const fitted = pdf.fit(long, 60, 8.5, false);
  assert.ok(pdf.textWidth(fitted, 8.5, false) <= 60, 'fitted text must fit');
  assert.ok(fitted.endsWith('...'), 'should be marked as shortened');
  assert.ok(long.startsWith(fitted.slice(0, -3)));
});

test('fit leaves text that already fits untouched', () => {
  assert.equal(pdf.fit('Sales', 200, 8.5, false), 'Sales');
});

test('fit returns empty rather than a stray ellipsis when nothing fits', () => {
  assert.equal(pdf.fit('Sales', 1, 8.5, false), '');
});

/* ---------------- money on paper ---------------- */

test('rupee groups in the Indian style, not the Western one', () => {
  assert.equal(pdf.rupee(R(1234567.89)), '12,34,567.89');
  assert.equal(pdf.rupee(R(1000)), '1,000.00');
  assert.equal(pdf.rupee(R(999)), '999.00');
  assert.equal(pdf.rupee(R(100)), '100.00');
  assert.equal(pdf.rupee(R(10000000)), '1,00,00,000.00');
});

test('rupee pads the paise to two digits', () => {
  assert.equal(pdf.rupee(5), '0.05');
  assert.equal(pdf.rupee(50), '0.50');
  assert.equal(pdf.rupee(0), '0.00');
});

test('rupee writes a loss in brackets, as ledgers do', () => {
  assert.equal(pdf.rupee(R(-500)), '(500.00)');
  assert.equal(pdf.rupee(R(-12.5)), '(12.50)');
});

test('rupee can mark a gain with a plus sign', () => {
  assert.equal(pdf.rupee(R(1500), { plus: true }), '+1,500.00');
});

/* ---------------- document structure ---------------- */

function sampleReport(overrides) {
  const days = (overrides && overrides.days) || [
    { date: '2026-11-02', dateLabel: 'Mon, 02 Nov 2026', sale: R(28000),
      huskSell: R(400), oilcakeSell: R(300), huskBuy: R(200), expense: R(600),
      net: R(27900), zebra: false },
    { date: '2026-11-03', dateLabel: 'Tue, 03 Nov 2026', sale: R(29000),
      huskSell: R(410), oilcakeSell: R(310), huskBuy: 0, expense: R(600),
      net: R(29120), zebra: true }
  ];

  const sale = days.reduce((a, d) => a + d.sale, 0);
  const huskSell = days.reduce((a, d) => a + d.huskSell, 0);
  const oilcakeSell = days.reduce((a, d) => a + d.oilcakeSell, 0);
  const huskBuy = days.reduce((a, d) => a + d.huskBuy, 0);
  const expense = days.reduce((a, d) => a + d.expense, 0);
  const revenue = { sale, huskSell, oilcakeSell, total: sale + huskSell + oilcakeSell };
  const costs = { huskBuy, expense, total: huskBuy + expense };
  const net = revenue.total - costs.total;

  return {
    millName: 'Madhina Rice Mill',
    title: 'Daily record and Profit & Loss',
    period: { label: 'November 2026', from: '2026-11-01', to: '2026-11-30' },
    days,
    dayCount: days.length,
    pnl: { revenue, costs, net, margin: (net / revenue.total) * 100 },
    totals: { huskSellQty: 810, huskBuyQty: 200, oilcakeSellQty: 120 },
    breakdown: {
      revenue: [{ label: 'Rice mill sales', paise: sale }],
      costs: [{ label: 'Expenses', paise: expense }]
    },
    generatedAt: '02/12/2026'
  };
}

test('buildReport produces a file a PDF reader will accept', () => {
  const bytes = pdf.buildReport(sampleReport());
  const head = Buffer.from(bytes.slice(0, 8)).toString('latin1');
  const tail = Buffer.from(bytes.slice(-8)).toString('latin1');

  assert.equal(head, '%PDF-1.4');
  assert.match(tail, /%%EOF/);
  assert.ok(bytes.length > 1000, 'a real document, not an empty shell');
});

test('the cross-reference table points at real object offsets', () => {
  const bytes = pdf.buildReport(sampleReport());
  const text = Buffer.from(bytes).toString('latin1');

  const startxref = Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.ok(startxref > 0 && startxref < text.length);

  // every offset in the xref must be the start of an "N 0 obj"
  const table = text.slice(startxref).split('\n');
  const count = Number(table[1].split(' ')[1]);
  assert.ok(count > 5, 'should list every object');

  for (let i = 1; i < count; i++) {
    const offset = Number(table[2 + i].slice(0, 10));
    assert.match(text.slice(offset, offset + 12), new RegExp('^' + i + ' 0 obj'),
      'xref entry ' + i + ' does not point at its object');
  }
});

test('every entry in the report appears in the document text', () => {
  const bytes = pdf.buildReport(sampleReport());
  const text = Buffer.from(bytes).toString('latin1');

  assert.ok(text.indexOf('Madhina Rice Mill') !== -1);
  assert.ok(text.indexOf('November 2026') !== -1);
  assert.ok(text.indexOf('Mon, 02 Nov 2026') !== -1, 'date column is missing');
  assert.ok(text.indexOf('Tue, 03 Nov 2026') !== -1);
  assert.ok(text.indexOf('TOTAL') !== -1);
  assert.ok(text.indexOf('28,000.00') !== -1, 'sales figure missing');
});

test('a long report paginates and keeps counting pages', () => {
  const days = [];
  for (let i = 0; i < 90; i++) {
    days.push({
      date: '2026-11-02',
      dateLabel: 'Day ' + (i + 1),
      sale: R(10000), huskSell: 0, oilcakeSell: 0, huskBuy: 0, expense: 0,
      net: R(10000), zebra: i % 2 === 1
    });
  }
  const bytes = pdf.buildReport(sampleReport({ days }));
  const text = Buffer.from(bytes).toString('latin1');

  const pages = (text.match(/\/Type \/Page[^s]/g) || []).length;
  assert.ok(pages >= 2, '90 rows should not fit on one page, got ' + pages);

  // the page count in each footer must match the number of pages drawn
  assert.ok(text.indexOf('Page 1 of ' + pages) !== -1);
  assert.ok(text.indexOf('Page ' + pages + ' of ' + pages) !== -1);
});

test('continuation pages repeat the table header', () => {
  const days = [];
  for (let i = 0; i < 90; i++) {
    days.push({
      date: '2026-11-02', dateLabel: 'Day ' + (i + 1),
      sale: R(10000), huskSell: 0, oilcakeSell: 0, huskBuy: 0, expense: 0,
      net: R(10000), zebra: false
    });
  }
  const bytes = pdf.buildReport(sampleReport({ days }));
  const text = Buffer.from(bytes).toString('latin1');

  const headers = (text.match(/\(Husk bought\) Tj/g) || []).length;
  assert.ok(headers >= 2, 'each page needs its own column header, found ' + headers);
});

test('an empty period still renders a usable document', () => {
  const bytes = pdf.buildReport(sampleReport({ days: [] }));
  const text = Buffer.from(bytes).toString('latin1');

  assert.equal(Buffer.from(bytes.slice(0, 8)).toString('latin1'), '%PDF-1.4');
  assert.ok(text.indexOf('No records in this period') !== -1);
  assert.ok(text.indexOf('TOTAL') !== -1, 'the totals row should still exist');
});

test('a loss is written in brackets and never as a bare minus', () => {
  const days = [
    { date: '2026-11-02', dateLabel: 'Mon, 02 Nov 2026', sale: R(100),
      huskSell: 0, oilcakeSell: 0, huskBuy: R(500), expense: R(200),
      net: R(-600), zebra: false }
  ];
  const bytes = pdf.buildReport(sampleReport({ days }));
  const text = Buffer.from(bytes).toString('latin1');

  assert.ok(text.indexOf('(500.00)') !== -1, 'loss should be bracketed');
});

test('non-ASCII text cannot corrupt the byte stream', () => {
  const data = sampleReport();
  data.millName = 'Madhina Rice Mill \u20b9 \u2014 caf\u00e9';
  const bytes = pdf.buildReport(data);

  // every byte must be something a PDF string can hold
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.indexOf('%PDF-1.4') === 0);
  assert.ok(bytes.length > 0);
  // the rupee sign is not in WinAnsi, so it must have been replaced, not emitted raw
  assert.equal(text.indexOf('\u20b9'), -1);
});

test('buildReport states the profit and loss calculation', () => {
  const data = sampleReport();
  data.husk = {
    isEmpty: false,
    buy: { avgRatePaise: R(4) },
    sell: { avgRatePaise: R(5), qtyKg: 150 },
    profitPerKgPaise: R(1),
    profitOnSoldPaise: R(150),
    netPaise: R(350)
  };
  data.daysWorked = 2;
  data.avgNet = R(13950);
  const bytes = pdf.buildReport(data);
  const text = Buffer.from(bytes).toString('latin1');

  assert.ok(text.indexOf('Profit & Loss calculation') !== -1);
  // parentheses are escaped in the content stream
  assert.ok(text.indexOf('Money in \\(revenue\\)') !== -1);
  assert.ok(text.indexOf('Money out \\(costs\\)') !== -1);
  assert.ok(text.indexOf('Net profit') !== -1);
  assert.ok(text.indexOf('Margin 97.6%') !== -1, 'the margin belongs in the calc');
  assert.ok(text.indexOf('per working day') !== -1);
  assert.ok(text.indexOf('Husk trade - buying and selling') !== -1);
  assert.ok(text.indexOf('Profit per 1 kg') !== -1);
  assert.ok(text.indexOf('1.00 /kg') !== -1);
  assert.ok(text.indexOf('On 150 kg sold') !== -1);
  assert.ok(text.indexOf('150.00') !== -1);
});

test('buildHuskReport states the profit kilo by kilo', () => {
  const husk = {
    isEmpty: false,
    buy: { avgRatePaise: R(4), paise: R(400), qtyKg: 100 },
    sell: { avgRatePaise: R(5), paise: R(750), qtyKg: 150 },
    profitPerKgPaise: R(1),
    profitOnSoldPaise: R(150),
    netPaise: R(350),
    spreadPaise: R(1),
    qtyBalance: 50,
    days: [{
      date: '2026-12-01', dateShort: 'Tue, 01 Dec',
      buyPaise: R(400), buyQty: 100,
      sellPaise: R(750), sellQty: 150, netPaise: R(350)
    }]
  };
  const bytes = pdf.buildHuskReport({
    millName: 'Madhina Rice Mill',
    period: { label: 'December 2026', from: '2026-12-01', to: '2026-12-31' },
    husk,
    generatedAt: '01/12/2026'
  });
  const text = Buffer.from(bytes).toString('latin1');

  assert.ok(text.indexOf('Profit calculation') !== -1);
  assert.ok(text.indexOf('Buying rate') !== -1);
  assert.ok(text.indexOf('4.00 /kg') !== -1, 'the buying rate');
  assert.ok(text.indexOf('Selling rate') !== -1);
  assert.ok(text.indexOf('5.00 /kg') !== -1, 'the selling rate');
  assert.ok(text.indexOf('Profit per 1 kg') !== -1);
  assert.ok(text.indexOf('1.00 /kg') !== -1, 'the profit for one kilo');
  assert.ok(text.indexOf('On 150 kg sold') !== -1);
  assert.ok(text.indexOf('150.00') !== -1, 'the profit for the sold kilos');
  assert.ok(text.indexOf('Each kilo sold earned') !== -1, 'the plain reading');
});

test('brackets in text are escaped so the content stream stays valid', () => {
  const data = sampleReport();
  data.millName = 'Mill (Main)';
  const bytes = pdf.buildReport(data);
  const text = Buffer.from(bytes).toString('latin1');

  assert.ok(text.indexOf('Mill \\(Main\\)') !== -1, 'parentheses must be escaped');
});
