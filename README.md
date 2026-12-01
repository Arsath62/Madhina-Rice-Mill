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
| **Expense** | Money out | Electricity, Mechanic, Service, Travel, Other |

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

## Two views of the numbers

### 1. On the phone (daily)

The main screen: today's profit/loss in large type, the P&L for whatever
period is tapped, a day-by-day bar chart, and the list of records.

### 2. On paper (monthly statement)

A separate **Monthly statement** section, designed to be printed or saved as
PDF and handed to an accountant or kept in a folder:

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

The app is four static files. Any of these works and is free:

1. **Netlify Drop** — drag the folder onto <https://app.netlify.com/drop>.
2. **GitHub Pages** — Settings → Pages → deploy from branch, root folder.
3. **Any static host** (Cloudflare Pages, Vercel, an existing website folder).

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
npm install        # only needed for the UI test (jsdom)
npm run test:ui    # end-to-end DOM test
npm run test:all   # both
npm run icons      # regenerate PNG icons from tools/make_icons.py
```

### Files

| File | Responsibility |
|---|---|
| `calc.js` | All money maths, dates, P&L, CSV. Pure functions, no DOM. |
| `app.js` | Storage, rendering, event wiring. The only file that touches the DOM. |
| `index.html` | Markup and layout skeleton. |
| `styles.css` | All styling, animations, print layout, reduced-motion support. |
| `sw.js` | Service worker for offline use. |
| `tests/calc.test.mjs` | Unit tests for the money engine (27 tests). |
| `tests/ui.test.mjs` | jsdom test that drives the real UI (30 checks). |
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
