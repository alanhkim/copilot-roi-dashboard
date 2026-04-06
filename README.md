# GitHub Copilot ROI Leadership Dashboard

A self-contained, browser-based executive dashboard that connects to the **GitHub Copilot Usage Metrics API** and renders a data-rich ROI intelligence view for VPs and C-suite.

No build step, no Node.js, no bundler. Open `index.html` directly in a browser, or serve with `npx serve`.

---

## What It Shows

| Metric | Description |
|---|---|
| **Hours Saved** | Accepted suggestions × configurable seconds/suggestion |
| **Cost Saved ($)** | Hours saved × fully-loaded developer hourly rate |
| **ROI Ratio** | Cost saved ÷ Copilot seat spend for the period |
| **Acceptance Rate** | % of suggestions accepted — model quality proxy |
| **Seat Adoption** | Active seats ÷ licensed seats — rollout health |
| **Engagement Score** | Avg daily active users ÷ licensed seats |
| **Acceptance Rate Trend** | Line chart over selected window |
| **Daily Active Users** | Area chart vs. licensed seats |
| **Suggestions vs. Acceptances** | Dual-line volume trend |
| **Top Languages** | Horizontal bar by accepted suggestions |
| **Editor Distribution** | Doughnut by IDE/editor share |
| **Seat Adoption Snapshot** | Bar: active vs. peak vs. licensed |

---

## Quick Start

### 1. Get a GitHub Personal Access Token

1. Go to **github.com → Settings → Developer settings → Personal access tokens**
2. Create a **Classic** token (or fine-grained token for your org) with these scopes:
   - `read:org` — read org membership and metadata
   - `copilot` — read Copilot usage and billing data
3. Copy the token (you only see it once)

> **Required role**: You must be an **organization owner** or have the **billing manager** role to access Copilot usage APIs.

### 2. Configure `config.js`

Edit `config.js` (already in the project, already gitignored):

```js
const CONFIG = {
  org:   'your-org-name',       // GitHub org slug, e.g. 'microsoft'
  token: 'ghp_xxxxxxxxxxxx',    // Your PAT from step 1

  dateRangeDays: 28,            // Analysis window (max 28 for Usage API)

  roi: {
    secondsPerSuggestion: 55,   // Seconds saved per accepted suggestion
    hourlyRate:           75,   // Fully-loaded dev hourly cost ($)
    seatsLicensed:        250,  // Copilot seats (fallback if billing API unavailable)
    costPerSeatPerMonth:  19,   // $19 = Business, $39 = Enterprise
  },
};
```

### 3. Run It

**Option A — Direct browser open** (simplest):
```
# Just open index.html in your browser
open index.html          # macOS
start index.html         # Windows
xdg-open index.html      # Linux
```

> ⚠️ Some browsers block local `fetch()` calls due to CORS. If you see network errors, use Option B.

**Option B — Local HTTP server** (recommended):
```bash
npx serve .
# then open http://localhost:3000
```

Or with Python:
```bash
python3 -m http.server 8080
# then open http://localhost:8080
```

---

## Demo Mode (No Token Required)

If `config.js` is missing or has the placeholder token, the dashboard automatically renders with **realistic mock data** clearly labeled in the status bar. This is great for demos where you don't want to expose credentials.

### Regenerate Demo Data On Demand

You can generate a fresh `mock-data.json` any time from terminal:

```bash
npm run mock:data
```

PowerShell shortcut from this folder:

```powershell
.\mock data
```

Each run produces a new realistic dataset (including per-day active user names). Refresh the dashboard to view the new scenario.

Optional parameters:

```bash
node mock-data.js --days 56 --seats 320 --cost-per-seat 39
```

The dashboard automatically prefers `mock-data.json` in demo mode (when not connected to live GitHub data).

---

## Customization Panel

Click **Configure** (top-right) to open the live settings panel:

- **Hourly Rate** — adjust for your org's fully-loaded developer cost
- **Seconds Per Suggestion** — GitHub's default is 55s; tune based on your dev surveys
- **Seats Licensed** — override if billing API is unavailable
- **Cost Per Seat** — Business ($19) vs. Enterprise ($39)
- **Date Range** — slide from 7 to 90 days; all charts update live

---

## API Endpoints Used

| Endpoint | Purpose |
|---|---|
| `GET /orgs/{org}/copilot/usage` | Primary source for daily suggestion/acceptance counts, language and editor breakdown |
| `GET /orgs/{org}/copilot/metrics` | Automatic fallback source when Usage API is unavailable for the org |
| `GET /orgs/{org}/copilot/billing` | Seat counts (active, licensed, inactive) |

Both endpoints require `read:org` + `copilot` token scopes and **org owner / billing manager** role.

The dashboard auto-detects available live data sources in this order:

1. `copilot/usage`
2. `copilot/metrics`
3. demo/mock fallback (with reason shown in status bar)

---

## Project Structure

```
copilot-roi-dashboard/
├── index.html      Main dashboard HTML (no build required)
├── dashboard.js    All data fetching, processing, and chart logic
├── config.js       ⚠️  Your org + token — GITIGNORED
├── styles.css      Dark theme, Bloomberg × GitHub aesthetic
├── .gitignore      Excludes config.js from version control
└── README.md       This file
```

---

## Security Notes

- **`config.js` is gitignored** — it will never be committed unless you force-add it.
- The PAT is sent as a Bearer token directly from your browser to `api.github.com`. No server or proxy is involved.
- Use a **fine-grained token** scoped to your specific organization for least-privilege access.
- Consider rotating the token after demos if it was used on a shared machine.
- Never paste your token into the URL, query params, or public issues.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Dashboard shows demo data | Check `config.js` org name and token (no placeholder values) |
| 401 Unauthorized | Token expired or missing `copilot` / `read:org` scopes |
| 403 Forbidden | Your GitHub account isn't org owner or billing manager |
| 404 Not Found | Org name is wrong, or Copilot isn't enabled for the org |
| 422 on `copilot/metrics` | Metrics API access is disabled in org settings; enable it or use Usage API availability |
| Empty charts | No Copilot usage in the selected date range — try a wider window |
| CORS error in console | Use `npx serve .` instead of opening `index.html` directly |

---

## Sharing With Leadership

1. Run `npx serve .` on your laptop
2. Open in fullscreen browser
3. Walk through each KPI card, pointing out the trend arrows
4. Use **Configure** to adjust the hourly rate to match leadership's mental model
5. The mock data mode is safe for external demos — no credentials exposed

## Drill-Down Interactions

- Click any data point in trend charts to open the daily summary modal.
- In that modal, click **Active Users** to open a user-level list.
- In demo mode, this list is populated from mock user identities.
- For live mode, the UI is already wired to consume per-day active user records from API payload fields when available.

---

*Built for engineering leadership teams using GitHub Copilot. Data sourced directly from GitHub's official Copilot REST APIs.*
