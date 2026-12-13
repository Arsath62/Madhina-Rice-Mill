/* ==================================================================
   Madhina Rice Mill - PDF writer
   ------------------------------------------------------------------
   Builds a real PDF file in the browser with no library, no network and
   no dependencies, so a report can be shared from a phone in a field
   with no signal.

   Why hand-rolled: the two usual routes both fall short here.
     - window.print() depends on the phone's print dialog, which many
       Android browsers do not ship, and the layout shifts per device.
     - Embedding a PDF library would add a few hundred KB and a build
       step to an app that must stay a handful of static files.

   Alignment is exact rather than eyeballed: text is placed using the
   real Helvetica advance widths from the Adobe font metrics, so a
   right-aligned number ends on precisely the same x for every row.

   Text is written with the standard WinAnsi encoding. The rupee sign is
   not in that set, so amounts are printed as plain numbers under an
   "Amount (Rs.)" heading - which is also how a paper ledger is written.

   Exposes globalThis.RiceMillPdf.build(report) -> Uint8Array
   ================================================================== */
(function (root) {
  'use strict';

  /* ---------------- geometry ---------------- */

  var PAGE = { A4: { w: 595.28, h: 841.89 } };

  /* ---------------- font metrics ---------------- */

  // Advance widths (1/1000 em) for Helvetica, characters 32..126.
  var HELVETICA = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333,
    278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278,
    584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278,
    500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
    667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556,
    278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
    278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
  ];

  // Advance widths for Helvetica-Bold, characters 32..126.
  var HELVETICA_BOLD = [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333,
    278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333,
    584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278,
    556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
    667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556,
    333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556,
    333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584
  ];

  /**
   * Width of `text` in points at `size`, using the real advance widths.
   * Anything outside printable ASCII is measured as a '?' width, which
   * matches what the standard-14 font will actually draw.
   */
  function textWidth(text, size, bold) {
    var table = bold ? HELVETICA_BOLD : HELVETICA;
    var total = 0;
    var s = String(text);
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code < 32 || code > 126) code = 63; // '?'
      total += table[code - 32];
    }
    return (total / 1000) * size;
  }

  /** Shorten text with an ellipsis until it fits `maxWidth`. */
  function fit(text, maxWidth, size, bold) {
    var s = String(text == null ? '' : text);
    if (textWidth(s, size, bold) <= maxWidth) return s;
    var ellipsis = '...';
    var lo = 0;
    var hi = s.length;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (textWidth(s.slice(0, mid) + ellipsis, size, bold) <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return lo > 0 ? s.slice(0, lo) + ellipsis : '';
  }

  /* ---------------- PDF string escaping ---------------- */

  function pdfString(text) {
    var s = String(text == null ? '' : text);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      var code = s.charCodeAt(i);
      if (c === '(' || c === ')' || c === '\\') out += '\\' + c;
      else if (code < 32 || code > 255) out += '?';
      else out += c;
    }
    return '(' + out + ')';
  }

  /* ---------------- colour helpers ---------------- */

  function rgb(hex) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255
    ].map(function (v) { return Math.round(v * 1000) / 1000; });
  }

  var COLOR = {
    ink: '#101915',
    body: '#33413a',
    muted: '#66756d',
    line: '#c9d3cd',
    hair: '#e2e8e4',
    green: '#0f5132',
    greenSoft: '#eef5f0',
    red: '#b3261e',
    gold: '#c99a2e',
    white: '#ffffff'
  };

  /* ---------------- page builder ---------------- */

  function Page(doc) {
    this.doc = doc;
    this.parts = [];
    this.cursor = doc.pageH - doc.margin.top;
  }

  Page.prototype._fill = function (color) {
    var c = rgb(color);
    return c[0] + ' ' + c[1] + ' ' + c[2] + ' rg';
  };

  Page.prototype._stroke = function (color) {
    var c = rgb(color);
    return c[0] + ' ' + c[1] + ' ' + c[2] + ' RG';
  };

  /** Draw text with the baseline at (x, y). */
  Page.prototype.text = function (str, x, y, opts) {
    var o = opts || {};
    var size = o.size || 9;
    var bold = !!o.bold;
    this.parts.push(
      this._fill(o.color || COLOR.body) + ' BT /' + (bold ? 'F2' : 'F1') + ' ' +
      size + ' Tf 1 0 0 1 ' + round2(x) + ' ' + round2(y) + ' Tm ' +
      pdfString(str) + ' Tj ET'
    );
    return this;
  };

  /** Draw text ending exactly at `right` - the key to aligned columns. */
  Page.prototype.textRight = function (str, right, y, opts) {
    var o = opts || {};
    var w = textWidth(str, o.size || 9, !!o.bold);
    return this.text(str, right - w, y, o);
  };

  /** Draw text centred on `centre`. */
  Page.prototype.textCentre = function (str, centre, y, opts) {
    var o = opts || {};
    var w = textWidth(str, o.size || 9, !!o.bold);
    return this.text(str, centre - w / 2, y, o);
  };

  Page.prototype.line = function (x1, y1, x2, y2, opts) {
    var o = opts || {};
    this.parts.push(
      (o.width || 0.5) + ' w ' + this._stroke(o.color || COLOR.hair) + ' ' +
      round2(x1) + ' ' + round2(y1) + ' m ' + round2(x2) + ' ' + round2(y2) + ' l S'
    );
    return this;
  };

  Page.prototype.rect = function (x, y, w, h, opts) {
    var o = opts || {};
    var op = o.fill ? 'f' : 'S';
    var paint = o.fill ? this._fill(o.fill) : this._stroke(o.color || COLOR.hair);
    if (!o.fill && o.width) this.parts.push(o.width + ' w');
    this.parts.push(paint + ' ' + round2(x) + ' ' + round2(y) + ' ' +
      round2(w) + ' ' + round2(h) + ' re ' + op);
    return this;
  };

  Page.prototype.stream = function () {
    return this.parts.join('\n');
  };

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  /* ---------------- document ---------------- */

  function Doc(opts) {
    var o = opts || {};
    var size = PAGE[o.page || 'A4'];
    this.pageW = size.w;
    this.pageH = size.h;
    this.margin = o.margin || { top: 46, right: 46, bottom: 52, left: 46 };
    this.pages = [];
    this.title = o.title || 'Report';
    this.author = o.author || '';
    this.subject = o.subject || '';
  }

  Doc.prototype.contentWidth = function () {
    return this.pageW - this.margin.left - this.margin.right;
  };

  Doc.prototype.addPage = function () {
    var p = new Page(this);
    this.pages.push(p);
    return p;
  };

  Doc.prototype.lastPage = function () {
    return this.pages[this.pages.length - 1];
  };

  /**
   * Serialise to bytes. Objects are laid out by hand because a PDF is
   * mostly an offset table; getting this wrong gives a file that opens
   * in one viewer and fails in another, so the xref is built from the
   * exact byte length of everything written before it.
   */
  Doc.prototype.build = function () {
    var objects = [];   // 1-based once written
    var self = this;

    function push(body) {
      objects.push(body);
      return objects.length; // object number
    }

    // Reserve the font objects first so pages can reference them.
    var F1 = push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica ' +
      '/Encoding /WinAnsiEncoding >>');
    var F2 = push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold ' +
      '/Encoding /WinAnsiEncoding >>');

    // Pages object number is needed by every page; reserve it.
    var pagesObjNum = push(null);

    var pageNums = [];
    this.pages.forEach(function (page) {
      var content = page.stream();
      var streamObj = push('<< /Length ' + bytesOf(content).length + ' >>\n' +
        'stream\n' + content + '\nendstream');

      pageNums.push(push(
        '<< /Type /Page /Parent ' + pagesObjNum + ' 0 R ' +
        '/MediaBox [0 0 ' + round2(self.pageW) + ' ' + round2(self.pageH) + '] ' +
        '/Resources << /Font << /F1 ' + F1 + ' 0 R /F2 ' + F2 + ' 0 R >> >> ' +
        '/Contents ' + streamObj + ' 0 R >>'
      ));
    });

    var kids = pageNums.map(function (n) { return n + ' 0 R'; }).join(' ');
    objects[pagesObjNum - 1] = '<< /Type /Pages /Count ' + pageNums.length +
      ' /Kids [' + kids + '] >>';

    var infoNum = push('<< /Title ' + pdfString(this.title) +
      ' /Author ' + pdfString(this.author) +
      ' /Subject ' + pdfString(this.subject) +
      ' /Creator ' + pdfString('Madhina Rice Mill record book') +
      ' /Producer ' + pdfString('Madhina Rice Mill record book') + ' >>');

    var catalogNum = push('<< /Type /Catalog /Pages ' + pagesObjNum + ' 0 R >>');

    // Assemble the file, tracking byte offsets for the cross-reference table.
    var out = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
    var offsets = [];
    for (var i = 0; i < objects.length; i++) {
      offsets[i] = bytesOf(out).length;
      out += (i + 1) + ' 0 obj\n' + objects[i] + '\nendobj\n';
    }

    var xrefPos = bytesOf(out).length;
    out += 'xref\n0 ' + (objects.length + 1) + '\n';
    out += '0000000000 65535 f \n';
    for (var j = 0; j < offsets.length; j++) {
      out += ('0000000000' + offsets[j]).slice(-10) + ' 00000 n \n';
    }
    out += 'trailer\n<< /Size ' + (objects.length + 1) +
      ' /Root ' + catalogNum + ' 0 R /Info ' + infoNum + ' 0 R >>\n';
    out += 'startxref\n' + xrefPos + '\n%%EOF\n';

    return bytesOf(out);
  };

  /** Latin-1 bytes of a string - every char we emit is < 256. */
  function bytesOf(str) {
    var arr = new Uint8Array(str.length);
    for (var i = 0; i < str.length; i++) {
      arr[i] = str.charCodeAt(i) & 0xff;
    }
    return arr;
  }

  /* ---------------- money formatting for paper ---------------- */

  /**
   * Rupees for a printed document: grouped Indian style, two decimals,
   * and negative values in brackets - the accounting convention, which
   * also keeps a minus sign from colliding with the column edge.
   */
  function rupee(paise, opts) {
    var o = opts || {};
    var neg = paise < 0;
    var abs = Math.abs(Math.round(paise));
    var rupees = Math.floor(abs / 100);
    var split = (abs % 100).toFixed(0);
    if (split.length < 2) split = '0' + split;

    var digits = String(rupees);
    var grouped = '';
    var len = digits.length;
    if (len <= 3) {
      grouped = digits;
    } else {
      var last3 = digits.slice(-3);
      var rest = digits.slice(0, -3);
      var parts = [];
      while (rest.length > 2) {
        parts.unshift(rest.slice(-2));
        rest = rest.slice(0, -2);
      }
      if (rest) parts.unshift(rest);
      grouped = parts.join(',') + ',' + last3;
    }

    var body = grouped + '.' + split;
    if (neg) return '(' + body + ')';
    if (o.plus) return '+' + body;
    return body;
  }

  /* ==================================================================
     The monthly report
     ================================================================== */

  var A4_W = PAGE.A4.w;
  var NUM_COLORS = { in: COLOR.green, out: COLOR.red };

  /**
   * Build the shareable report.
   *
   * @param {Object} data
   *   data.millName   e.g. 'Madhina Rice Mill'
   *   data.title      e.g. 'Daily record'. 'Profit & Loss statement'
   *   data.period     { from, to, label }
   *   data.days       [{ date, net, sale, huskSell, oilcakeSell, huskBuy,
   *                      expense, huskSellQty, huskBuyQty, oilcakeSellQty }]
   *   data.pnl        computePnl() result
   *   data.totals     { huskSellQty, huskBuyQty, oilcakeSellQty }
   *   data.breakdown  { revenue: [{label, paise}], costs: [...] }
   *   data.generatedAt  ISO date string
   */
  function buildReport(data) {
    var doc = new Doc({
      title: data.title + ' - ' + data.period.label,
      author: data.millName,
      subject: data.period.label
    });

    var M = doc.margin;
    var W = doc.contentWidth();
    var LEFT = M.left;
    var RIGHT = doc.pageW - M.right;

    // ---------- column geometry, shared by header and rows ----------
    var COLS = [
      { key: 'date',    label: 'Date',        w: 78,  align: 'left' },
      { key: 'sale',    label: 'Sales',       w: 68,  align: 'right' },
      { key: 'husk',    label: 'Husk sold',   w: 68,  align: 'right' },
      { key: 'oilcake', label: 'Oil cake',    w: 64,  align: 'right' },
      { key: 'buy',     label: 'Husk bought', w: 74,  align: 'right' },
      { key: 'expense', label: 'Expenses',    w: 70,  align: 'right' },
      { key: 'net',     label: 'Net',         w: 0,   align: 'right' } // fills rest
    ];
    var fixed = 0;
    COLS.forEach(function (c) { if (c.w) fixed += c.w; });
    COLS[COLS.length - 1].w = W - fixed;

    // x positions: left edge of each column, and its right edge
    var xs = [];
    var acc = LEFT;
    COLS.forEach(function (c) {
      xs.push({ left: acc, right: acc + c.w, w: c.w });
      acc += c.w;
    });

    function colX(i) { return xs[i]; }

    // ---------- repeated header block ----------
    function drawTableHeader(page, y) {
      page.rect(LEFT, y - 6, W, 18, { fill: COLOR.greenSoft });
      page.line(LEFT, y - 6, RIGHT, y - 6, { color: COLOR.green, width: 1 });
      page.line(LEFT, y + 12, RIGHT, y + 12, { color: COLOR.green, width: 1 });

      COLS.forEach(function (c, i) {
        var box = colX(i);
        var opts = { size: 7.5, bold: true, color: COLOR.green };
        if (c.align === 'right') page.textRight(c.label, box.right - 4, y, opts);
        else page.text(c.label, box.left + 4, y, opts);
      });
      return y - 6 - 14; // first row baseline
    }

    function drawRow(page, y, row, opts) {
      var o = opts || {};
      var bold = !!o.bold;
      var color = o.color || COLOR.body;
      var size = o.size || 8.5;

      var cells = [
        // the year is in the report heading, so the table uses the short form
        row.dateShort || row.dateLabel,
        rupee(row.sale),
        rupee(row.huskSell),
        rupee(row.oilcakeSell),
        rupee(row.huskBuy),
        rupee(row.expense),
        rupee(row.net)
      ];

      COLS.forEach(function (c, i) {
        var box = colX(i);
        var cellOpts = { size: size, bold: bold, color: color };
        if (i === 6 && !o.bold) {
          cellOpts.color = row.net < 0 ? COLOR.red : COLOR.green;
          cellOpts.bold = true;
        }
        if (c.align === 'right') {
          page.textRight(cells[i], box.right - 4, y, cellOpts);
        } else {
          page.text(fit(cells[i], box.w - 8, size, bold), box.left + 4, y, cellOpts);
        }
      });

      return y - (o.gap || 14);
    }

    // ---------- page 1: title, summary, then the table ----------
    var page = doc.addPage();
    var y = doc.pageH - M.top;

    // Title block
    page.rect(LEFT, y - 30, W, 42, { fill: COLOR.green });
    page.text(data.millName, LEFT + 12, y - 4, { size: 15, bold: true, color: COLOR.white });
    page.text(data.title, LEFT + 12, y - 20, { size: 8.5, color: '#cfe3d6' });
    page.textRight(data.period.label, RIGHT - 12, y - 4,
      { size: 10, bold: true, color: COLOR.white });
    page.textRight('Generated ' + (data.generatedAt || ''), RIGHT - 12, y - 20,
      { size: 7.5, color: '#cfe3d6' });

    y -= 30 + 26;

    // Summary boxes: money in / money out / net result
    var p = data.pnl;
    var gapBox = 10;
    var boxW = (W - gapBox * 2) / 3;
    var summary = [
      {
        label: 'MONEY IN',
        value: rupee(p.revenue.total),
        hint: data.dayCount + (data.dayCount === 1 ? ' day' : ' days') + ' with sales',
        color: COLOR.green
      },
      {
        label: 'MONEY OUT',
        value: rupee(p.costs.total),
        hint: 'incl. husk bought',
        color: COLOR.red
      },
      {
        label: 'NET RESULT',
        value: rupee(p.net),
        hint: p.margin === null ? 'No income' : 'Margin ' + p.margin.toFixed(1) + '%',
        color: p.net < 0 ? COLOR.red : COLOR.green
      }
    ];

    summary.forEach(function (s, i) {
      var bx = LEFT + i * (boxW + gapBox);
      page.rect(bx, y - 42, boxW, 50, { color: COLOR.line, width: 0.6 });
      page.text(s.label, bx + 8, y - 2, { size: 6.8, bold: true, color: COLOR.muted });
      page.text(s.value, bx + 8, y - 18, { size: 12, bold: true, color: s.color });
      page.text(s.hint, bx + 8, y - 31, { size: 6.8, color: COLOR.muted });
    });

    y -= 42 + 22;

    // ---------- the calculation behind the net ----------
    page.text('Profit & Loss calculation', LEFT, y,
      { size: 9, bold: true, color: COLOR.ink });
    y -= 13;

    [
      ['Money in (revenue)', rupee(p.revenue.total), COLOR.green, ''],
      // plain ASCII hyphen: the PDF's WinAnsi encoding has no U+2212
      ['Money out (costs)', rupee(p.costs.total), COLOR.red, '- '],
      ['Net profit', rupee(p.net),
        p.net < 0 ? COLOR.red : COLOR.green, '= ']
    ].forEach(function (r) {
      page.text(r[0], LEFT + 4, y, { size: 8.5, color: COLOR.body });
      page.textRight(r[3] + r[1], LEFT + W * 0.52, y,
        { size: 8.5, bold: r[0] === 'Net profit', color: r[2] });
      y -= 12;
    });

    var calcBits = [];
    if (typeof p.margin === 'number') {
      calcBits.push('Margin ' + p.margin.toFixed(1) + '%');
    }
    if (data.daysWorked) {
      calcBits.push(rupee(data.avgNet || 0) + ' per working day');
    }
    if (p.count) calcBits.push(p.count + ' records');
    if (calcBits.length) {
      page.text(calcBits.join('   \u00B7   '), LEFT + 4, y,
        { size: 7.5, color: COLOR.muted });
      y -= 13;
    }

    // ---------- the husk trade, when there is one ----------
    if (data.husk && !data.husk.isEmpty) {
      var hk = data.husk;
      page.text('Husk trade - buying and selling', LEFT, y,
        { size: 9, bold: true, color: COLOR.ink });
      y -= 13;

      [
        ['Buying rate',
          hk.buy.avgRatePaise !== null ? rupee(hk.buy.avgRatePaise) + ' /kg' : '-',
          COLOR.body, false],
        ['Selling rate',
          hk.sell.avgRatePaise !== null ? rupee(hk.sell.avgRatePaise) + ' /kg' : '-',
          COLOR.body, false],
        ['Profit per 1 kg',
          hk.profitPerKgPaise !== null ? rupee(hk.profitPerKgPaise) + ' /kg' : '-',
          hk.profitPerKgPaise !== null && hk.profitPerKgPaise < 0
            ? COLOR.red : COLOR.green, true],
        ['On ' + (hk.sell.qtyKg ? qty(hk.sell.qtyKg) : '0') + ' kg sold',
          hk.profitOnSoldPaise !== null ? rupee(hk.profitOnSoldPaise) : '-',
          hk.profitOnSoldPaise !== null && hk.profitOnSoldPaise < 0
            ? COLOR.red : COLOR.green, true],
        ['Money kept in the period', rupee(hk.netPaise),
          hk.netPaise < 0 ? COLOR.red : COLOR.green, true]
      ].forEach(function (r) {
        page.text(r[0], LEFT + 4, y, { size: 8.5, color: COLOR.body });
        page.textRight(r[1], LEFT + W * 0.55, y,
          { size: 8.5, bold: r[3], color: r[2] });
        y -= 12;
      });
      y -= 4;
    }

    y -= 4;

    // Table heading
    page.text('Day by day', LEFT, y, { size: 9, bold: true, color: COLOR.ink });
    page.textRight('Amount (Rs.)', RIGHT, y, { size: 7, color: COLOR.muted });
    y -= 14;

    y = drawTableHeader(page, y);

    // ---------- rows, paginating as needed ----------
    var rows = data.days && data.days.length ? data.days : [];
    var FOOTER_ZONE = M.bottom + 18;

    if (!rows.length) {
      page.text('No records in this period.', LEFT + 4, y - 2,
        { size: 8.5, color: COLOR.muted });
      y -= 20;
    }

    // A fresh page always carries the report's identity line, so a page
    // separated from the stack still says what it belongs to.
    function newPage() {
      page = doc.addPage();
      y = doc.pageH - M.top;
      page.text(data.millName + ' - ' + data.title, LEFT, y,
        { size: 8, bold: true, color: COLOR.muted });
      page.textRight(data.period.label, RIGHT, y, { size: 8, color: COLOR.muted });
      y -= 16;
      return page;
    }

    rows.forEach(function (row) {
      if (y < FOOTER_ZONE + 24) {
        newPage();
        y = drawTableHeader(page, y);
      }

      // zebra banding helps the eye travel across seven numeric columns
      if (row.zebra) {
        page.rect(LEFT, y - 4, W, 15, { fill: '#f7faf8' });
      }

      page.line(LEFT, y - 5, RIGHT, y - 5, { color: COLOR.hair, width: 0.4 });
      y = drawRow(page, y, row);
    });

    // ---------- totals ----------
    if (y < FOOTER_ZONE + 30) {
      newPage();
      y = drawTableHeader(page, y);
    }
    page.line(LEFT, y + 8, RIGHT, y + 8, { color: COLOR.green, width: 1 });
    page.rect(LEFT, y - 6, W, 18, { fill: COLOR.greenSoft });
    y = drawRow(page, y, {
      dateLabel: 'TOTAL',
      sale: p.revenue.sale,
      huskSell: p.revenue.huskSell,
      oilcakeSell: p.revenue.oilcakeSell,
      huskBuy: p.costs.huskBuy,
      expense: p.costs.expense,
      net: p.net
    }, { bold: true, size: 8.5, color: COLOR.ink });

    y -= 8;

    // ---------- quantities and breakdown, on the same page if it fits ----------
    var t = data.totals || {};
    var qtyLines = [];
    if (t.huskSellQty) qtyLines.push(['Husk sold', qty(t.huskSellQty) + ' kg']);
    if (t.huskBuyQty) qtyLines.push(['Husk bought', qty(t.huskBuyQty) + ' kg']);
    if (t.oilcakeSellQty) qtyLines.push(['Oil cake sold', qty(t.oilcakeSellQty) + ' kg']);

    var needForBreakdown = 26 + qtyLines.length * 12 + 60;
    if (y < FOOTER_ZONE + needForBreakdown) {
      newPage();
    }

    if (qtyLines.length) {
      y -= 4;
      page.text('Quantities', LEFT, y, { size: 9, bold: true, color: COLOR.ink });
      y -= 14;
      qtyLines.forEach(function (line) {
        page.text(line[0], LEFT + 4, y, { size: 8.5, color: COLOR.body });
        page.textRight(line[1], LEFT + W * 0.55, y, { size: 8.5, color: COLOR.body });
        y -= 12;
      });
      y -= 6;
    }

    // ---------- where the money went ----------
    if (data.breakdown && (data.breakdown.revenue.length || data.breakdown.costs.length)) {
      var colW = (W - 20) / 2;
      var top = y;

      var maxRows = Math.max(data.breakdown.revenue.length, data.breakdown.costs.length);
      [['Money in', data.breakdown.revenue, COLOR.green],
       ['Money out', data.breakdown.costs, COLOR.red]].forEach(function (group, gi) {
        var cx = LEFT + gi * (colW + 20);
        var yy = top;

        page.text(group[0], cx, yy, { size: 9, bold: true, color: COLOR.ink });
        yy -= 13;

        if (!group[1].length) {
          page.text('Nothing recorded', cx + 2, yy, { size: 8, color: COLOR.muted });
          return;
        }

        group[1].forEach(function (item) {
          page.text(fit(item.label, colW - 12, 8.5, false), cx + 2, yy,
            { size: 8.5, color: COLOR.body });
          page.textRight(rupee(item.paise), cx + colW, yy,
            { size: 8.5, color: COLOR.body });
          yy -= 12;
        });
      });

      y = top - 13 - maxRows * 12;
    }

    // ---------- footers: drawn last so the page count is known ----------
    var total = doc.pages.length;
    doc.pages.forEach(function (pg, i) {
      pg.line(LEFT, M.bottom + 12, RIGHT, M.bottom + 12,
        { color: COLOR.hair, width: 0.5 });
      pg.text(data.millName + '  |  records kept on one device', LEFT, M.bottom,
        { size: 6.8, color: COLOR.muted });
      pg.textRight('Page ' + (i + 1) + ' of ' + total, RIGHT, M.bottom,
        { size: 6.8, color: COLOR.muted });
      pg.textCentre('Amounts in Indian Rupees', doc.pageW / 2, M.bottom,
        { size: 6.8, color: COLOR.muted });
    });

    return doc.build();
  }

  /* ==================================================================
     The husk trade: buying and selling as separate columns
     ================================================================== */

  function buildHuskReport(data) {
    var doc = new Doc({
      title: 'Husk - bought and sold',
      author: data.millName,
      subject: data.period.label
    });

    var M = doc.margin;
    var W = doc.contentWidth();
    var LEFT = M.left;
    var RIGHT = doc.pageW - M.right;
    var husk = data.husk;

    var COLS = [
      { label: 'Date',       w: 74, align: 'left'  },
      { label: 'Bought kg',  w: 62, align: 'right' },
      { label: 'Buy rate',   w: 56, align: 'right' },
      { label: 'Bought Rs',  w: 68, align: 'right' },
      { label: 'Sold kg',    w: 62, align: 'right' },
      { label: 'Sell rate',  w: 56, align: 'right' },
      { label: 'Sold Rs',    w: 68, align: 'right' },
      { label: 'Kept Rs',    w: 0,  align: 'right' }
    ];
    var fixed = 0;
    COLS.forEach(function (c) { if (c.w) fixed += c.w; });
    COLS[COLS.length - 1].w = W - fixed;

    var xs = [];
    var acc = LEFT;
    COLS.forEach(function (c) {
      xs.push({ left: acc, right: acc + c.w, w: c.w });
      acc += c.w;
    });

    function drawHeader(page, y) {
      page.rect(LEFT, y - 6, W, 18, { fill: COLOR.greenSoft });
      page.line(LEFT, y - 6, RIGHT, y - 6, { color: COLOR.green, width: 1 });
      page.line(LEFT, y + 12, RIGHT, y + 12, { color: COLOR.green, width: 1 });
      COLS.forEach(function (c, i) {
        var box = xs[i];
        var opts = { size: 7.5, bold: true, color: COLOR.green };
        if (c.align === 'right') page.textRight(c.label, box.right - 4, y, opts);
        else page.text(c.label, box.left + 4, y, opts);
      });
      return y - 6 - 14;
    }

    function drawRow(page, y, cells, opts) {
      var o = opts || {};
      var bold = !!o.bold;
      COLS.forEach(function (c, i) {
        var box = xs[i];
        var cellOpts = { size: 8.5, bold: bold, color: o.color || COLOR.body };
        if (i === COLS.length - 1 && !bold && o.lastNegative) {
          cellOpts.color = COLOR.red;
          cellOpts.bold = true;
        }
        if (c.align === 'right') page.textRight(cells[i], box.right - 4, y, cellOpts);
        else page.text(fit(cells[i], box.w - 8, 8.5, bold), box.left + 4, y, cellOpts);
      });
      return y - 14;
    }

    var page = doc.addPage();
    var y = doc.pageH - M.top;

    page.rect(LEFT, y - 30, W, 42, { fill: COLOR.green });
    page.text(data.millName, LEFT + 12, y - 4, { size: 15, bold: true, color: COLOR.white });
    page.text('Husk - bought and sold', LEFT + 12, y - 20, { size: 8.5, color: '#cfe3d6' });
    page.textRight(data.period.label, RIGHT - 12, y - 4,
      { size: 10, bold: true, color: COLOR.white });
    page.textRight('Generated ' + (data.generatedAt || ''), RIGHT - 12, y - 20,
      { size: 7.5, color: '#cfe3d6' });
    y -= 30 + 24;

    var gap = 10;
    var boxW = (W - gap * 2) / 3;
    var summary = [
      { label: 'BOUGHT', value: rupee(husk.buy.paise),
        hint: husk.buy.qtyKg ? qty(husk.buy.qtyKg) + ' kg at ' + rupee(husk.buy.avgRatePaise) + '/kg'
                            : 'no quantity recorded',
        color: COLOR.red },
      { label: 'SOLD', value: rupee(husk.sell.paise),
        hint: husk.sell.qtyKg ? qty(husk.sell.qtyKg) + ' kg at ' + rupee(husk.sell.avgRatePaise) + '/kg'
                              : 'no quantity recorded',
        color: COLOR.green },
      { label: 'KEPT', value: rupee(husk.netPaise),
        hint: husk.spreadPaise !== null ? 'spread ' + rupee(husk.spreadPaise) + '/kg' : 'no spread yet',
        color: husk.netPaise < 0 ? COLOR.red : COLOR.green }
    ];

    summary.forEach(function (s, i) {
      var bx = LEFT + i * (boxW + gap);
      page.rect(bx, y - 42, boxW, 50, { color: COLOR.line, width: 0.6 });
      page.text(s.label, bx + 8, y - 2, { size: 6.8, bold: true, color: COLOR.muted });
      page.text(s.value, bx + 8, y - 18, { size: 12, bold: true, color: s.color });
      page.text(fit(s.hint, boxW - 16, 6.8, false), bx + 8, y - 31,
        { size: 6.8, color: COLOR.muted });
    });
    y -= 42 + 22;

    // ---- the profit, kilo by kilo: buy rate, sell rate, profit per kg ----
    page.text('Profit calculation', LEFT, y,
      { size: 9, bold: true, color: COLOR.ink });
    y -= 13;

    [
      ['Buying rate',
        husk.buy.avgRatePaise !== null ? rupee(husk.buy.avgRatePaise) + ' /kg' : '-',
        COLOR.body, false],
      ['Selling rate',
        husk.sell.avgRatePaise !== null ? rupee(husk.sell.avgRatePaise) + ' /kg' : '-',
        COLOR.body, false],
      ['Profit per 1 kg',
        husk.profitPerKgPaise !== null ? rupee(husk.profitPerKgPaise) + ' /kg' : '-',
        husk.profitPerKgPaise !== null && husk.profitPerKgPaise < 0
          ? COLOR.red : COLOR.green, true],
      ['On ' + (husk.sell.qtyKg ? qty(husk.sell.qtyKg) : '0') + ' kg sold',
        husk.profitOnSoldPaise !== null ? rupee(husk.profitOnSoldPaise) : '-',
        husk.profitOnSoldPaise !== null && husk.profitOnSoldPaise < 0
          ? COLOR.red : COLOR.green, true]
    ].forEach(function (r) {
      page.text(r[0], LEFT + 4, y, { size: 8.5, color: COLOR.body });
      page.textRight(r[1], LEFT + W * 0.55, y,
        { size: 8.5, bold: r[3], color: r[2] });
      y -= 12;
    });
    y -= 6;

    page.text('Day by day', LEFT, y, { size: 9, bold: true, color: COLOR.ink });
    page.textRight('Amount (Rs.)', RIGHT, y, { size: 7, color: COLOR.muted });
    y -= 14;

    y = drawHeader(page, y);

    var FOOTER_ZONE = M.bottom + 18;

    // A fresh page always carries the report's identity line.
    function newPage() {
      page = doc.addPage();
      y = doc.pageH - M.top;
      page.text(data.millName + ' - husk', LEFT, y,
        { size: 8, bold: true, color: COLOR.muted });
      page.textRight(data.period.label, RIGHT, y, { size: 8, color: COLOR.muted });
      y -= 16;
      return page;
    }

    if (!husk.days.length) {
      page.text('No husk bought or sold in this period.', LEFT + 4, y - 2,
        { size: 8.5, color: COLOR.muted });
      y -= 20;
    }

    husk.days.forEach(function (d, i) {
      if (y < FOOTER_ZONE + 24) {
        newPage();
        y = drawHeader(page, y);
      }
      if (i % 2 === 1) page.rect(LEFT, y - 4, W, 15, { fill: '#f7faf8' });
      page.line(LEFT, y - 5, RIGHT, y - 5, { color: COLOR.hair, width: 0.4 });

      y = drawRow(page, y, [
        d.dateShort || d.dateLabel,
        d.buyQty ? qty(d.buyQty) : '0.000',
        d.buyQty ? rupee(Math.round(d.buyPaise / d.buyQty)) : '-',
        rupee(d.buyPaise),
        d.sellQty ? qty(d.sellQty) : '0.000',
        d.sellQty ? rupee(Math.round(d.sellPaise / d.sellQty)) : '-',
        rupee(d.sellPaise),
        rupee(d.netPaise)
      ], { lastNegative: d.netPaise < 0 });
    });

    if (y < FOOTER_ZONE + 30) {
      newPage();
      y = drawHeader(page, y);
    }
    page.line(LEFT, y + 8, RIGHT, y + 8, { color: COLOR.green, width: 1 });
    page.rect(LEFT, y - 6, W, 18, { fill: COLOR.greenSoft });
    y = drawRow(page, y, [
      'TOTAL',
      husk.buy.qtyKg ? qty(husk.buy.qtyKg) : '0.000',
      husk.buy.avgRatePaise !== null ? rupee(husk.buy.avgRatePaise) : '-',
      rupee(husk.buy.paise),
      husk.sell.qtyKg ? qty(husk.sell.qtyKg) : '0.000',
      husk.sell.avgRatePaise !== null ? rupee(husk.sell.avgRatePaise) : '-',
      rupee(husk.sell.paise),
      rupee(husk.netPaise)
    ], { bold: true, color: COLOR.ink });
    y -= 12;

    var lines = [];
    if (husk.isEmpty) {
      lines.push('No husk was bought or sold in this period.');
    } else {
      if (husk.buy.qtyKg) {
        lines.push('Bought ' + qty(husk.buy.qtyKg) + ' kg for ' + rupee(husk.buy.paise) +
          ', an average of ' + rupee(husk.buy.avgRatePaise) + ' per kg.');
      }
      if (husk.sell.qtyKg) {
        lines.push('Sold ' + qty(husk.sell.qtyKg) + ' kg for ' + rupee(husk.sell.paise) +
          ', an average of ' + rupee(husk.sell.avgRatePaise) + ' per kg.');
      }
      if (husk.spreadPaise !== null) {
        lines.push('The buying rate and the selling rate differ by ' +
          rupee(husk.spreadPaise) + ' per kg.');
      }
      if (husk.profitPerKgPaise !== null && husk.sell.qtyKg) {
        lines.push('Each kilo sold earned ' + rupee(husk.profitPerKgPaise) +
          ', so the ' + qty(husk.sell.qtyKg) + ' kg sold earned ' +
          rupee(husk.profitOnSoldPaise) + '.');
      }
      lines.push('The husk trade kept ' + rupee(husk.netPaise) + ' in this period.');
      if (husk.qtyBalance < 0) {
        lines.push(qty(Math.abs(husk.qtyBalance)) +
          ' kg more was sold than bought, taken from stock held from an earlier period.');
      } else if (husk.qtyBalance > 0) {
        lines.push(qty(husk.qtyBalance) +
          ' kg was bought and not yet sold, so it is still in stock.');
      }
    }

    if (y < FOOTER_ZONE + 20 + lines.length * 12) {
      newPage();
    }

    page.text('Summary', LEFT, y, { size: 9, bold: true, color: COLOR.ink });
    y -= 14;
    lines.forEach(function (line) {
      page.text(fit(line, W, 8.5, false), LEFT + 2, y, { size: 8.5, color: COLOR.body });
      y -= 12;
    });

    var total = doc.pages.length;
    doc.pages.forEach(function (pg, i) {
      pg.line(LEFT, M.bottom + 12, RIGHT, M.bottom + 12,
        { color: COLOR.hair, width: 0.5 });
      pg.text(data.millName + '  |  husk bought and sold kept separate', LEFT, M.bottom,
        { size: 6.8, color: COLOR.muted });
      pg.textRight('Page ' + (i + 1) + ' of ' + total, RIGHT, M.bottom,
        { size: 6.8, color: COLOR.muted });
      pg.textCentre('Amounts in Indian Rupees', doc.pageW / 2, M.bottom,
        { size: 6.8, color: COLOR.muted });
    });

    return doc.build();
  }

  function qty(n) {
    var v = Math.round(n * 1000) / 1000;
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  root.RiceMillPdf = {
    buildReport: buildReport,
    buildHuskReport: buildHuskReport,
    // exposed for tests - these are where alignment bugs would hide
    textWidth: textWidth,
    fit: fit,
    rupee: rupee,
    _Doc: Doc,
    _PAGE: PAGE
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.RiceMillPdf;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
