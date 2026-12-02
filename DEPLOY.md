# Running and updating the app

Everything below is verified against the live site. Current state:

| | |
|---|---|
| Live URL | **https://arsath62.github.io/Madhina-Rice-Mill/** |
| Source | `main` branch, `/(root)` folder |
| Version live now | **v7** |
| Deployed commit | `da7517b` |

This repository is **not** built. There is no `npm install` step to run it, no
bundler and no server. It is a set of static files that a browser reads
directly. That is deliberate: it lets the app open offline on a cheap phone.

---

## 1. Open the app (no setup at all)

Go to:

```
https://arsath62.github.io/Madhina-Rice-Mill/
```

On a phone, use the browser menu and choose **Add to Home Screen**. It then
opens like an app, and keeps working with no signal.

> **The address is case-sensitive.** `Madhina-Rice-Mill` — with capital M, R
> and M. `madhina-rice-mill` will give a 404.

---

## 2. Run it on your own computer

You do not need Node or Python for the app itself. But opening
`index.html` by double-clicking has two limits: `file://` cannot register a
service worker, so offline mode will not work, and some browsers restrict
storage on `file://`.

To run it exactly as it behaves on the phone, serve the folder:

```bash
# from inside the project folder
python3 -m http.server 8080
```

Then open <http://localhost:8080>. `npm start` does the same thing.

To check your copy before publishing:

```bash
npm test          # money engine + PDF writer (63 tests)
npm run test:ui   # drives the real UI in a simulated browser (68 checks)
npm run test:all  # both
```

`npm run test:ui` needs the one dev dependency, so `npm ci` once beforehand.

---

## 3. How updating works

**A push to `main` publishes automatically.** That is the whole mechanism:

```
edit files → commit → push to main → GitHub Pages rebuilds → live in ~1 minute
```

You can confirm the deploy finished at:

```
https://github.com/Arsath62/Madhina-Rice-Mill/actions
```

Look for a run named **"pages build and deployment"**. Green tick = published.

### Making a change through the GitHub website

If you do not want to use git on a computer:

1. Open the file on GitHub, e.g.
   <https://github.com/Arsath62/Madhina-Rice-Mill/blob/main/index.html>
2. Click the **pencil** icon (Edit this file).
3. Make the change, then **Commit changes** → leave it on **main** → Commit.
4. Wait about a minute, then open the site. The Pages build runs by itself.

### Making a change from your computer

```bash
git pull                                  # get the latest first
# ...edit files...
git add -A
git commit -m "Describe what changed"
git push
```

Always `git pull` first. If you edited on GitHub *and* locally, a push without
pulling will be rejected — that rejection is normal and is not a broken repo.

### If you are working on a branch instead

A branch does **not** go live. Open a pull request and merge it into `main`,
and Pages publishes from `main`. This is why a "push" onto a branch can leave
the live site unchanged — the branch was pushed fine, it just is not the
published branch.

---

## 4. "I pushed but the phone still shows the old version"

This is almost always the **service worker cache**, not a failed deploy. Check
in this order:

**a. Was it actually published?**
Open the Actions page and confirm the latest "pages build and deployment" run
is green. If it is red, the files never reached the site.

**b. Force the phone to take the new version.**
In the app: **⚙ Settings → Data → Check for a new version**, then confirm the
version line under that button changes.

That button unregisters the service worker, deletes every cached file and
reloads. **Your records are not touched** — they live in browser storage, not
in the cache. Still, take a backup first if the records matter:

**⚙ Settings → Download backup file**

**c. Hard-refresh the browser.** On Android Chrome: ⋮ → History → Clear
browsing data → Cached images and files. On desktop: `Ctrl+Shift+R`
(macOS: `Cmd+Shift+R`).

**d. Last resort.** Remove the home-screen icon, clear the site's data, and add
it again from the URL.

---

## 5. The one-time setup (already done — for reference)

If you ever need to rebuild it from a fresh repository:

1. Push the files to `main`.
2. Repository → **Settings** → **Pages**.
3. Under **Build and deployment** → **Source**, choose
   **Deploy from a branch** (not "GitHub Actions").
4. Branch: **`main`**, folder: **`/ (root)`**. Save.
5. Wait a minute. The URL appears at the top of that page.

The `.nojekyll` file in the repo matters here. Without it, GitHub runs Jekyll
over the folder and it can rewrite or skip files.

> Do **not** switch the source to "GitHub Actions". The workflow in
> `.github/workflows/pages.yml` exists but is manual-only, and the automatic
> Actions route needs repository permissions this account does not grant. The
> branch route is the one that works.

---

## 6. Where the data lives — read this before changing phones

Records are stored in **that phone's browser storage**. They are not in the
cloud, not in this repository, and not visible to anyone else.

- Changing phone, clearing browser data, or uninstalling the browser
  **loses the records**.
- Take a backup regularly: **⚙ Settings → Download backup file**.
- To move to a new phone: install the app there, then
  **⚙ Settings → Restore from backup**. Restoring **merges** by record id, so
  it will not silently delete newer records.
- If two people enter records on two phones, the phones do not see each other.
  Use one device, or merge the backups on one device.
