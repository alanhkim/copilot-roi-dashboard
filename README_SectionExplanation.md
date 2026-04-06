# GitHub Copilot ROI Dashboard — Section-by-Section Presentation Guide

This document walks through every section of the dashboard in the order it appears on screen. Use it as a script or reference when presenting to a customer, an executive audience, or an engineering leadership team.

---

## 1. Header Bar

**What it shows:** The dashboard title, live data connection status, last-updated timestamp, and action buttons (Refresh, Export, Configure).

> "This dashboard pulls directly from GitHub's Copilot Usage and Metrics APIs in real time. The status indicator in the header confirms whether you're looking at live organizational data or a demo snapshot. Every number you see is derived from actual telemetry — not estimates."

**Key interaction notes:**
- **Refresh** re-fetches data from the APIs without rebooting the page.
- **Export → Print / Save PDF** lets you produce a leave-behind for leadership.
- **Configure** opens the ROI panel where you can tune the assumptions (hourly rate, seat cost, date range) to match the customer's own numbers.

---

## 2. Projected Annual Impact Banner

**What it shows:** Four headline metrics extrapolated from the current data window to a full-year projection, each with a trend arrow showing whether the trajectory is improving or declining.

| Stat | Formula |
|---|---|
| **Projected Annual Savings** | (Accepted suggestions × seconds saved per suggestion ÷ 3600) × hourly rate × 365/window days |
| **Annual Hours Recovered** | Same as above, before applying dollar rate |
| **Annual ROI Multiple** | Annual cost saved ÷ annual seat cost |
| **Annual Suggestions (proj.)** | Total suggestions in window × 365/window days |

**Story it tells:**
> "Even within just a 28-day window, we can see the run-rate impact. At this acceptance rate and team size, the organization is on track to recover [X] hours and save [Y] dollars this year — purely from reduced time spent writing boilerplate and repetitive code. The ROI multiple means every dollar spent on Copilot seats returns [Z] dollars in recovered engineering capacity."

**Trend arrows:** Each stat compares the first half of the current window to the second half. A green ↑ means the metric is accelerating; a red ↓ means it is slowing — both are conversation starters.

---

## 3. Seat Waste Alert *(conditional — only appears when inactive seats exceed threshold)*

**What it shows:** A red alert banner when the percentage of inactive seats exceeds the configured threshold (default: 20%). Shows the count of inactive seats, the cost of unused spend, and a clickable "See inactive users →" link that opens a drill-down modal.

**Story it tells:**
> "This is a cost-control signal. If 30% of seats haven't been used in the current period, that's money sitting idle. Clicking 'See inactive users' surfaces the specific individuals who had activity earlier in the window but have gone quiet in the last 7 days — giving your enablement team a targeted list for outreach, training, or seat reallocation."

**Why it matters:** Customers often discover they are paying for seats assigned to people who onboarded but disengaged. This section turns a vague percentage into an actionable name list.

---

## 4. KPI Summary Cards

**What it shows:** Six key performance indicators, each with a current value, a period-over-period trend percentage, and a small sparkline chart. All six update together when you change the period selector (Daily / Weekly / Monthly) in the top-right of this section.

| Card | What it measures |
|---|---|
| **Hours Saved** | Developer time recovered via accepted suggestions in the selected period |
| **Cost Saved** | Dollar value of hours saved (hours × configured hourly rate) |
| **ROI Ratio** | Cost saved ÷ seat cost for the same period |
| **Acceptance Rate** | Accepted suggestions ÷ total suggestions shown |
| **Seat Adoption** | Avg active users ÷ licensed seats × 100 |
| **Engagement Score** | Same as adoption — measures how deeply the team is using the tool |

**Story it tells:**
> "These six numbers are the executive summary — the 30-second version of the whole dashboard. Acceptance Rate tells you whether developers trust the suggestions; Seat Adoption tells you whether the investment is reaching the whole org; ROI Ratio translates both into a business outcome. The sparklines show whether each metric is stable, trending up, or needs attention."

**Period filter note:** Switching from Daily to Weekly or Monthly rolls up the underlying data using the appropriate aggregation (sum for volume metrics like cost/hours, average for rate metrics like acceptance rate). This lets you answer "what was our ROI last month?" in a single click.

---

## 5. Acceptance Rate Trend *(line chart)*

**Badge:** Quality Signal

**What it shows:** The percentage of Copilot suggestions that were accepted by developers each day (or week/month), with a dashed goal-line overlay set to your configured target acceptance rate.

**Story it tells:**
> "Acceptance rate is the truest measure of suggestion quality. A rate above 40% is considered strong by GitHub benchmarks — it means developers are acting on the AI's output more often than not. A rising trend means the model is learning the codebase's patterns or that developers are becoming more comfortable letting Copilot write the first draft. A falling trend is a coaching signal — it often surfaces when new developers join who haven't yet customized their prompts or enabled the right extensions."

**Goal line:** The purple dashed line represents the team's configured acceptance rate target. The gap between the current line and the goal line shows how close the team is to that objective.

**Drill-down:** Clicking any data point opens a daily breakdown modal showing the exact numbers for that day.

---

## 6. Daily Active Users *(line chart)*

**Badge:** Engagement

**What it shows:** The number of unique users who triggered at least one Copilot suggestion each day, compared to a reference line showing total licensed seats.

**Story it tells:**
> "Active Users vs. Licensed Seats is the adoption gap in its clearest form. If you have 250 seats and only 170 people are active on a given day, 80 seats are sitting idle — that's your opportunity. This chart makes the gap visible over time, so you can see whether adoption campaigns, onboarding pushes, or model releases are actually moving the needle."

**What to look for:**
- A narrowing gap = improving adoption
- Regular weekly dip = weekend / shift-work patterns (expected and healthy)
- Sudden drop = potential policy change, outage, or disengagement event worth investigating

---

## 7. Suggestions vs. Acceptances Over Time *(full-width dual-line chart)*

**Badge:** Volume Trend

**What it shows:** Two lines: the total number of Copilot suggestions surfaced (all suggestions shown to developers) versus the number actually accepted. The area between the two lines represents suggestions that were dismissed or ignored.

**Story it tells:**
> "Volume is the throughput story. Rising suggestions alongside rising acceptances means the team is more productive — Copilot is being invoked more often and developers are trusting it more. If suggestions grow but acceptances stay flat, that's a relevance or trust problem. The narrowing gap between the two lines over time is one of the clearest signals that developer confidence in the AI is increasing."

**Why the full-width layout matters:** This chart benefits from a longer time horizon. Monthly view shows seasonal patterns; weekly view shows sprint-level engagement; daily view catches outliers.

---

## 8. Chat vs. Code Completions Over Time *(full-width dual-line chart)*

**Badge:** Usage Mix

**What it shows:** The split between two distinct usage modes — Copilot Chat (conversational Q&A, code explanation, refactoring prompts) and inline Code Completions (ghost-text autocomplete). Both plotted daily/weekly/monthly.

**Story it tells:**
> "This chart reveals how deeply Copilot is integrated into the developer workflow. Early adopters typically start with inline completions — it's the lowest friction entry point. Chat usage growing over time is a maturity signal: it means developers have moved beyond autocomplete and are now using Copilot as a thinking partner for architecture decisions, debugging, and documentation."

**What to watch for:**
- Chat growing faster than completions = high workflow integration, strongest ROI signal
- Completions dominating = healthy but potential to unlock more value through Chat training
- Both flat = adoption plateau, enablement attention needed

---

## 9. Top Languages by Accepted Suggestions *(horizontal bar chart)*

**Badge:** Breakdown

**What it shows:** Programming languages ranked by the number of accepted Copilot suggestions in the current window. Longer bars = more developer value delivered in that language.

**Story it tells:**
> "This tells you where Copilot is actually doing work. TypeScript and Python typically rank highest because of strong training data and common patterns. If a language your team relies on heavily is near the bottom, it could mean the Copilot extension isn't installed for that IDE, or developers in that language haven't been onboarded yet. It's a targeting tool for enablement — go teach the Java team, the Rust team, or whichever cohort isn't yet represented."

---

## 10. IDE Distribution *(doughnut chart)*

**Badge:** Platform Mix

**What it shows:** The proportion of active Copilot users by development environment — VS Code, JetBrains IDEs, Neovim, Visual Studio, etc.

**Story it tells:**
> "Every IDE has a slightly different Copilot capability profile. VS Code has the richest feature set; JetBrains has enterprise-grade Java/Kotlin support; Neovim is for power users. Knowing the distribution tells you where to focus your enablement materials and which IDE-specific configuration guides to distribute. If 60% of your team is on JetBrains but all your internal documentation is written for VS Code, that's a gap."

---

## 11. Active Seats *(bar chart)*

**Badge:** Engagement

**What it shows:** A side-by-side bar comparison of average active seats versus total licensed seats for the selected period (Daily / Weekly / Monthly).

**Story it tells:**
> "This is the seat utilization picture. For the selected period, [X] out of [Y] licensed seats had active users. The gap to the right is your unrealized ROI — if those seats were activated, your hours-saved and cost-saved numbers would scale proportionally. Switching between Daily, Weekly, and Monthly shows whether utilization is improving over longer windows, which is the right way to measure adoption health — daily fluctuations are expected, but the monthly average should be rising."

---

## 12. Peak Active Seats *(bar chart)*

**Badge:** Peak Usage

**What it shows:** The maximum number of seats simultaneously active on any single day within the chosen period, compared to total licensed seats.

**Story it tells:**
> "Peak usage is the ceiling of engagement — it tells you the best-case day within the window. If you have 250 seats and the peak day hit 220 active users, your potential is high and the average is held down by off days, not by disinterest. If the peak is 120 out of 250, that's a structural adoption problem — a meaningful portion of the team has never engaged even on a busy day. This number, combined with the average from Active Seats, tells you whether you have a consistency problem or a penetration problem."

---

## Configure Panel *(slide-out panel — accessed via header button)*

**What it shows:** Adjustable parameters that drive all ROI calculations across the entire dashboard.

| Setting | Default | Purpose |
|---|---|---|
| **Hourly Rate ($/hr)** | $75 | Fully-loaded developer cost — salary + benefits + overhead |
| **Seconds Saved / Suggestion** | 55s | GitHub's published benchmark; adjust for your org's context |
| **Seats Licensed** | 250 | Used when billing API is unavailable |
| **Cost Per Seat ($/mo)** | $19 | GitHub Copilot Enterprise or Business price |
| **Date Range (days)** | 28 | How far back to pull from the API |
| **Target Acceptance Rate (%)** | 45% | Goal line on acceptance rate chart |
| **Target Seat Adoption (%)** | 90% | Aspirational adoption threshold |
| **Inactive Seat Alert (%)** | 20% | Threshold that triggers the waste alert banner |

**Story it tells:**
> "Every customer's numbers are different. A financial services firm with $200/hr developers will see a wildly different ROI story than a startup at $75/hr. By tuning these inputs to the customer's actual loaded headcount cost and seat price, the dashboard becomes their dashboard — not a generic benchmark."

---

## Drill-Down Modal *(opens on chart click)*

**What it shows:** A detailed breakdown specific to the chart element clicked. On time-series charts, it shows the exact metrics for that day. On the Seat Waste Alert, it shows a named list of users who were active earlier but have gone quiet in the last 7 days.

**Story it tells:**
> "The numbers on charts are summaries. The drill-down answers 'who' and 'when'. If you want to know which specific developers are inactive, or what the exact acceptance rate was on a specific Tuesday, one click surfaces that detail without leaving the dashboard. For managers, the inactive user list is a direct input to their next 1:1 agenda."

---

## Key Narratives to Emphasize in a Customer Presentation

### The ROI Story
> Start with the Annual Banner. Open with the dollar figure. Then show the Accept Rate and Active Users charts to prove the number is based on real behavior, not theoretical capacity.

### The Adoption Gap Story
> Go to Active Seats and Peak Active Seats. Show the gap between active and licensed. Then open the seat waste alert to show the specific individuals who have gone quiet. Frame it as an opportunity, not a failure.

### The Maturity Curve Story
> Use Chat vs. Code Completions. Early organizations are completions-heavy. Mature organizations grow into Chat. Show where the customer is today and where they could be in 6 months.

### The Trust Signal Story
> Use Acceptance Rate Trend. A rising rate over the window means developers are building muscle memory and trusting the AI more. This is the leading indicator that ROI will continue to grow without additional investment.
