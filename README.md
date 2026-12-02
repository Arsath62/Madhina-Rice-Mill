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

## Three screens

The app is split into three screens, switched with the tabs under the header.
Each one answers a different question.

### 1. Records — what happened, day by day

A monthly ledger in the shape people already know from money apps:

```
‹           December 2026           ›
   Income          Exp.           Total
 31,900.00     3,050.00       28,850.00

 2  Wed   ₹3,400.00   ₹400.00   +₹3,000.00
    🌾 Sales                      + ₹3,000.00
    🧾 Electricity                 − ₹400.00
 1  Tue   ₹2,900.00   ₹1,800.00  +₹1,100.00
    ...
```

- one block per **day** that has records, newest first
- each day header shows that day's income, expense and net
- the strip at the top is the **whole month** in / out / net
- ‹ › step through months; a dropdown jumps straight to any month

Months are never empty of history: the switcher always covers **every month
that holds a record** plus the current month, so nothing can be out of reach.
Saving a backdated record moves the ledger to that record's month.

> This screen is **not** filtered by the report period. An earlier version
> was, which meant a record backdated outside the visible range appeared
> nowhere on screen and looked exactly like lost data.

### 2. Stats — where the money went

- a **donut chart** of the month, drawn with a CSS `conic-gradient` (no chart
  library, no canvas, works offline)
- one tab for where money went (costs) and one for where it came from
- a legend with each bucket's **share and amount**
- best day, quietest day and average per day
- the day-by-day bar chart

### 3. Month sheet — on paper

### 2. On paper (monthly statement)

The printable statement, designed to be printed or saved as PDF and handed to an accountant or kept in a folder:

- Month switcher (arrows or dropdown; shows only months that have data).
- Summary strip: revenue, costs, net, **days worked**, **average per worked
  day**, record count.
- One row per day with all five categories as separate columns, then a
  **TOTAL** row.
- Expenses broken down by kind (Electricity, Mechanic, Service, Travel).
- A signature line and a note that figures are as entered.
- **Print / PDF** button, or **CSV** for the same month as a spreadsheet.

The print stylesheet hides every interactive control (buttons, tabs, charts,
the add form) and prints only the statement, on A4 with a repeating header
row and no row split across pages.

**To print:** open the app, scroll to Monthly statement, choose the month,
tap *Print / PDF*. On Android/Chrome use "Save as PDF" to keep a copy.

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
- **⚙ Settings** → download a backup, restore, or export everything.

### Publishing it for your parents

The app is a handful of static files, so it can be hosted anywhere for free.

**This repo is already set up to deploy automatically.** `.github/workflows/pages.yml`
publishes the app to GitHub Pages on every push to `main`. The workflow copies
only the files the browser needs (no tests, no tooling) into `_site` and also
writes a `.nojekyll` file, which stops Pages from running Jekyll.

To turn it on once: **Settings → Pages → Source: GitHub Actions**. After the
first successful run the app is at:

```
https://arsath62.github.io/Madhina-Rice-Mill/
```

Other options, if you prefer:

1. **Netlify Drop** — drag the folder onto <https://app.netlify.com/drop>.
2. **Any static host** (Cloudflare Pages, Vercel, an existing website folder).

All paths in the app are relative, so it works from a subfolder such as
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
2. the 45 unit tests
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
| `tests/calc.test.mjs` | Unit tests for the money engine (45 tests). |
| `tests/ui.test.mjs` | jsdom test that drives the real UI (58 checks). |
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

## Known limitations

- Single device only; there is no sync between phones.
- No multi-user separation or login (by design — it would add friction).
- Long histories are capped in the list (200 rows) and chart (31 days) for
  speed on older phones; CSV export always contains everything.
- The printed statement always covers a **whole calendar month**, not an
  arbitrary date range. Use the CSV export if you need a custom period.
- "Average per day" divides net profit by days that actually had records,
  not by calendar days, so closed days do not drag the average down.
