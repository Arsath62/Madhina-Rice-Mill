# Madhina Rice Mill — Daily Record & P&L

A simple, offline-capable daily running record for a small rice mill.
It answers one question every evening: **how much did the mill earn today?**

Designed for use on a phone, in a mill, by people who do not want to fight
with software: big buttons, no login, no internet needed, nothing to install.

---

## What it records

Five categories, deliberately kept small:

| Category | Side | Purpose |
|---|---|---|
| **Rice mill sales** | Money in | One total amount per day for milling work |
| **Husk sold** | Money in | Money received for rice husk |
| **Oil cake sold** | Money in | Money received for coconut oil cake |
| **Husk bought** | Money out | Money paid for rice husk |
| **Expense** | Money out | Electricity, Mechanic, Service, Travel, Other, or your own name |

### Quantity and rate

Husk and oil cake records also capture **how much**, not just how much money:

| Category | Quantity | Rate | Amount |
|---|---|---|---|
| Husk sold | required (kg) | required (₹/kg) | **calculated** = qty × rate |
| Husk bought | required (kg) | required (₹/kg) | **calculated** = qty × rate |
| Oil cake sold | required (kg) | — | entered directly |
| Sales / Expense | — | — | entered directly |

For husk the amount field is read-only and fills in as you type, so the money
can never disagree with the weight and rate. Quantities accept up to three
decimals (grams); totals are shown in kg throughout the app, the statement and
the CSV exports.

### Your own expense names

Pick **Other** and type a name — "Diesel", "Tractor hire", "Weighbridge fee".
It is saved as its own line in the P&L, and next time it appears as a
ready-made chip so it takes one tap. Names are trimmed and capped at 24
characters.

Husk buying and husk selling are tracked **separately on opposite sides**, so
the report shows true gross figures instead of silently netting them.

## The P&L

```
Revenue = mill sales + husk sold + oil cake sold
Costs   = husk bought + all expenses
Net     = Revenue - Costs
```

Report periods: Today, Yesterday, This month, Last month, last 7 days, All
time, or any custom From/To dates.

Everyday safeguards:

- **Undo delete** - deleting a record offers Undo in the toast for six
  seconds; no confirm dialog, no lost records.
- **Vs last month** - the Stats screen compares money in, money out and
  net with last month, with an arrow and the size of the change.
- **Six-month trend** - net profit as bars for the last six months, so
  the direction of the business is obvious at a glance.
- **Backup reminder** - records live only on one phone, so after seven
  days without a backup a banner says so, with the button right there.

## Five screens

Switched with the tabs under the header. Each answers one question.

### 1. Records - everything you have ever entered

The complete history, **never filtered by the report period**. An earlier
version scoped this list to one month, so a record could be stored but appear
nowhere on screen - which looked exactly like lost data.

- a headline that always states the **true total** ("302 records in total"),
  even while the list is narrowed
- **search** across notes, expense names, dates and amounts
- quick filters: All / Money in / Money out / Expenses
- grouped by month, newest first, each heading showing that month's net
- three months are drawn at first, then "Show older records" adds three more -
  progressive, so a phone with five years of data still opens instantly, but
  **nothing is ever hidden without a count telling you it exists**
- **date-wise inside each month**: one block per day, with that day's money in,
  money out and net on the header
- **tap a day** to open its full report: the net, money in and out split by
  kind, the quantities moved, and every record that day - then step to the
  previous or next day, or share just that day as a PDF

### 2. Stats - where the money went

- a **donut chart** built with a CSS `conic-gradient` (no chart library, works
  offline)
- tabs for where money went (costs) and where it came from (income)
- a legend with each bucket's share and amount
- best day, quietest day, average per day, and a day-by-day bar chart

### 3. Sheet - the report screen

The monthly statement, and it is **fully operable**, not a static page:

- a live strip of the month's figures: money in, money out, net, days worked,
  average per day
- the **best day**, tappable to open that day
- **Open in Stats**, **Share this month** and **CSV** buttons
- every day row in the table is tappable and keyboard-activatable, opening the
  same day sheet as the Records tab
- the month picker offers every month that has records, plus this one

### 4. Lines - a P&L for each of the three businesses

The mill earns three separate ways, and one net figure hides which is working.
Each gets its own profit and loss over a chosen month:

| Line | Money in | Money out |
|---|---|---|
| **Rice** | paddy milled and sold | - |
| **Husk** | husk sold | husk bought |
| **Oil cake** | oil cake sold | - |

The husk trade stands on its own: **buying husk and selling husk both belong to
the Husk line**, so the husk figure is the husk business, not a cost loaded onto
the rice business. The three lines still **add up exactly** to the overall P&L:

```
Rice       in 46,000.00   out     0.00   kept 46,000.00
Husk       in    750.00   out   200.00   kept    550.00
Oil cake   in    300.00   out     0.00   kept    300.00
-------------------------------------------- kept 46,850.00
Expenses (shared)         out   670.00        -    670.00
-------------------------------------------- net  46,180.00
```

That last figure is the same net the Records and Sheet tabs report. The
reconciliation is shown on screen with an **"adds up"** badge, and a test asserts
the identity holds for every date range, including when a line runs at a loss.

The Sheet tab shows the calculation itself - money in, money out, the net they
leave, the margin, the average per working day - and states the husk trade's
per-kilo profit alongside it. The same block is printed in the shared PDF, so
the paper and the screen always agree.

- **Compare** view: each line's money in, money out and what it kept, with bars
- **Share of profit** view: which line is carrying the month, as a percentage
- quantify: kg moved and the rate achieved per kg, where relevant
- a line with no records says so, rather than showing misleading zeroes
- **share a PDF per line**, or a one-page comparison of all three

### 4b. Husk - bought against sold, side by side

Husk is the one line that moves in both directions every day, so it gets its own
detail panel, with nothing netted away:

```
Bought       400.00    100 kg    at  4.00 /kg
Sold         750.00    150 kg    at  5.00 /kg
Kept         350.00    margin 46.7%   bought for 1.00/kg less than it sold
```

The day-by-day table keeps buying and selling in **separate columns**, so a day
that both bought and sold never hides one behind the other:

| Date | Bought kg | Bought Rs | Buy rate | Sold kg | Sold Rs | Sell rate | Kept Rs |
|---|---|---|---|---|---|---|---|
| Wed, 02 Dec | 60 | 240.00 | 4.00 | 80 | 400.00 | 5.00 | +160.00 |
| Tue, 01 Dec | 40 | 160.00 | 4.00 | 70 | 350.00 | 5.00 | +190.00 |
| **TOTAL** | **100** | **400.00** | **4.00** | **150** | **750.00** | **5.00** | **+350.00** |

Every rate is **money divided by kilos** over the whole period, never an average
of the rates typed in, so a small load at a high rate cannot distort the month.
The panel also states the balance in plain words: more bought than sold means it
is still in stock, more sold than bought means it came out of stock.

The same table is available as its own one-page PDF, **"Husk - bought and
sold"**, from the husk share button and from the report picker.

### 4c. The profit, kilo by kilo

The husk panel states the trade the way a trader runs it - buying rate,
selling rate, and what each kilo earned:

```
Buying rate    4.00 /kg
Selling rate   5.00 /kg
Profit per 1 kg   1.00 /kg
On 150 kg sold   150.00
```

The profit for one kilo is simply the selling rate minus the buying rate.
The profit for the sold kilos is what was received minus what those kilos
cost at the buying rate - never an average of the rates typed in. Both
figures appear on the Lines screen, in the statement's profit and loss
calculation, and in every PDF that carries the husk trade.

### 4d. Husk stock, across every record

Stock carries across months, so the Lines screen also shows the all-time
position: what was bought, what was sold, and what is still in the godown.
The balance is bought minus sold - positive means stock on hand, negative
means the shortfall came out of stock held from earlier periods. The card
says so in plain words, whatever the sign.

## Five screens
### 5. Share - a PDF over any dates

Pick **any** date range - presets for this month, last month, 7 or 30 days,
everything, or from/to dates you choose - then see a live preview of the
figures before sharing.

The PDF is built **on the phone**, with no library and no network, so it works
in a field with no signal. On a phone it opens the real share sheet (WhatsApp,
mail, Drive); elsewhere it downloads the file.

Alignment is exact, not eyeballed: text is placed using the real Helvetica
advance widths, so every number in a column ends on the same pixel. This is
verified by tests that render the PDF and measure the column edges.

The same dates can also be exported as **CSV** for an accountant.

## On paper

The **Sheet** screen is the printable statement, for an accountant or a folder:

- Month switcher, and the summary strip (money in, out, net, days, average)
- One row per day with all five categories as separate columns, then a
  **TOTAL** row
- Expenses broken down by kind, plus quantities in kg
- A signature line

The print stylesheet hides every interactive control and prints only the
statement, on A4 with a repeating header row and no row split across pages.

**To print:** open the app, tap **Sheet**, choose the month, tap *Print / PDF*
and use "Save as PDF" to keep a copy.

For a shareable file over arbitrary dates, the **Share** screen builds the PDF
itself - that route needs no print dialog at all.

### Why the numbers are exactly right

All amounts are stored as **integer paise** (1 rupee = 100 paise) and only
formatted to rupees for display. Rupees are never added as floating-point
numbers, so totals cannot drift by a paisa (the classic `0.1 + 0.2` problem).
This is covered by tests.

## Using it

Open `index.html` in a browser, or host the folder on any static web host.

- **+ button** (bottom right) or **Add today's record** to enter an amount.
- Tap any **record** in the list to edit or delete it.
- **CSV** (top right) downloads the visible period as a spreadsheet file.
- **Sheet** tab → the printable monthly statement.
- **Share** tab → pick any dates and share a PDF.
- **⚙ Settings** → download a backup, restore, export everything, or **Check for
  a new version**.

### Publishing it for your parents

**This is already live and deploys automatically:**

```
https://arsath62.github.io/Madhina-Rice-Mill/
```

GitHub Pages serves the `main` branch from the repository root. A push to
`main` republishes in about a minute - there is nothing to run. See
[DEPLOY.md](DEPLOY.md) for the full guide, including what to do when a phone
keeps showing an old version.

All paths in the app are relative, so it also works from a subfolder such as
`/Madhina-Rice-Mill/` as well as from a domain root.

Once it has been opened over **https** once, the service worker caches it, so
it keeps working when the internet is down and can be added to the phone's
home screen ("Install app" / "Add to Home Screen").

> **Important:** records are stored in the phone's browser storage, tied to
> that one device and that one browser. They are not in the cloud. Take a
> backup from Settings regularly, especially before clearing browser data or
> changing phones. Restoring a backup **merges** by record id, so it never
> silently deletes newer records.

## Development

No build step, no framework, no runtime dependencies.

```bash
npm start          # serve on http://localhost:8080 (uses python3)
npm test           # calculation/P&L unit tests (node, no install needed)
npm ci             # only needed for the UI test (jsdom, lockfile pinned)
npm run test:ui    # end-to-end DOM test
npm run test:all   # both
npm run icons      # regenerate PNG icons from tools/make_icons.py
```

### Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request to `main`:

1. `npm ci` (reproducible install from `package-lock.json`)
2. the 72 unit tests
3. the 42 jsdom UI checks
4. a guard that every shipped file exists and parses (`node --check`,
   `JSON.parse` on the manifest), so a broken file cannot reach `main`
5. a check that all three icons are present

### Files

| File | Responsibility |
|---|---|
| `calc.js` | All money maths, dates, P&L, CSV. Pure functions, no DOM. |
| `app.js` | Storage, rendering, event wiring. The only file that touches the DOM. |
| `index.html` | Markup and layout skeleton. |
| `styles.css` | All styling, animations, print layout, reduced-motion support. |
| `sw.js` | Service worker for offline use. |
| `tests/calc.test.mjs` | Unit tests for the money engine, per-line P&L and husk detail (81 tests). |
| `tests/pdf.test.mjs` | Tests for the PDF writer: metrics, alignment, pagination (18 tests). |
| `tests/ui.test.mjs` | jsdom test that drives the real UI (83 checks). |
| `tools/make_icons.py` | Generates the PNG icons with no dependencies. |

The split is deliberate: because P&L logic lives in `calc.js` with no DOM
dependency, it can be tested exhaustively on its own. Keep new money logic
there.

## Data format

```json
{
  "version": 1,
  "savedAt": "2026-12-01T13:30:00.000Z",
  "entries": [
    {
      "id": "e1a2b3c4",
      "date": "2026-12-01",
      "type": "expense",
      "paise": 70000,
      "expenseType": "Electricity",
      "note": "monthly bill",
      "createdAt": 1764595200000
    }
  ]
}
```

`type` is one of `sale`, `husk-sell`, `oilcake-sell`, `husk-buy`, `expense`.

Husk and oil-cake records also carry:

```json
{ "type": "husk-sell", "paise": 1562500, "qtyKg": 1250, "ratePaise": 1250 }
```

`ratePaise` is paise per kg. `expenseType` may be a standard kind
(`Electricity`, `Mechanic`, `Service`, `Travel`, `Other`) or any custom name
the user typed; custom names are kept rather than coerced to `Other`.
Restored files are sanitised: records with an unknown type, an invalid date
or a negative/non-numeric amount are dropped rather than corrupting the P&L.

## Keeping the phone on the current version

A deploy can reach GitHub while the phone keeps running yesterday's files from
the service-worker cache - which looks exactly like "the push did not work".

Two things prevent that:

1. The service worker serves **the page itself network-first**, so a new
   `index.html` is picked up as soon as there is signal, with the cached copy
   used only when offline. Asset URLs carry a version (`app.js?v=12`) and the
   cache name is bumped on every release, so a new release cannot be served
   from an old cache.
2. **Data -> Check for a new version** unregisters the service worker, clears
   every cache and reloads. It never touches the records, which live in
   `localStorage`. The version stamp under that button tells you which build a
   particular phone is running.

## Known limitations

- Single device only; there is no sync between phones.
- No multi-user separation or login (by design — it would add friction).
- Long histories are capped in the list (200 rows) and chart (31 days) for
  speed on older phones; CSV export always contains everything.
- The printed statement always covers a **whole calendar month**, not an
  arbitrary date range. Use the CSV export if you need a custom period.
- "Average per day" divides net profit by days that actually had records,
  not by calendar days, so closed days do not drag the average down.
