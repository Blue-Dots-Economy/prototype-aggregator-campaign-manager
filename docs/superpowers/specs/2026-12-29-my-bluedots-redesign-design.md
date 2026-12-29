# My Blue Dots redesign — design

Date: 2026-12-29. Owner: Gaurav. Page: `/user-level-analysis` (`src/components/user/UnifiedBluedots.tsx`, `AggregatorBluedots.tsx`, `CoordinatorBluedots.tsx`).

## Intent

My Blue Dots must answer, for whoever is signed in, in this order:
1. How many Blue Dots do we have, how many are live, and is that going up? (headline + trend)
2. How good are they? (funnel + profile completeness)
3. Where did they come from? (district → organisation → coordinator → QR)
4. What should I do next? (who brought nothing, which QR works)

Today the page answers 3 well but 1, 2 and 4 badly. Labels mean different things in different places (two "Live vacancies" columns, "Live postings" counted two ways, four meanings of "Active"). The owner page has no period and shows an invented "activity" score. The whole page waits on, and blanks with, the rollup read, even though its numbers come from the extras read.

Sources: team docs and meetings (Research.md 2026-12-29: RBAC sheet, Parth's QR attribution dashboard feedback 26 Nov, UP TPA doc 18 Nov, Samadhan DPG feedback, Q2 plan, DB audit 16 Dec, 09.12 and 14.12 calls) and a code audit of main c9c04ec.

## Goals

- One page and one set of definitions for every role that sees My Blue Dots. Each role sees only its own scope, enforced on the server.
- Headline totals first: live seekers and live jobs, each compared with the previous period.
- Live and draft counted separately (UP TPA: "count only live dots").
- A real trend chart.
- Completeness per field, labelled with its denominator.
- A breakdown table whose rows add up to the headline, with a test that proves it.
- Every QR row clickable (dialog + PNG download).
- CSV export of what is on screen.
- "Data as of" time on the page.
- Honest data notes.

## Non-goals

- No database change: no migration, RPC, cron or write. (Memory rule.)
- No change to who can open the page. (Road-ahead doc: "No change to which roles see My Bluedots".)
- The legacy `LiveBluedots` path (ecosystem role and the no-session fallback) stays untouched. (Memory rule: legacy logins are hands off.)
- No outcome or connection counts. Applications have no outcome logged for 93% of rows, so these numbers would be invented.
- No peer comparison between aggregators. Wait for a decision.
- No share links.

## Anti-goals (a failure even if it works)

- A number on the page that disagrees with another number carrying the same label.
- A metric with no plain-language definition one tap away (tooltip on desktop, info sheet on mobile).
- Decoration that looks like data (the current gradient "signups over time" line, the unlabeled "▲ N").
- An owner or coordinator seeing anything outside their own arms.

## Approaches considered

1. **One story page for all roles (picked).** Headline → trend → funnel and quality → breakdown → data notes. Owner and coordinator logins get the same page, limited on the server to their arms. Small server additions inside the existing extras read.
2. **Tabs** (Overview / Breakdown / QR / Data quality). Rejected: more clicks, and the team says people struggle to find "a very simple number".
3. **Label and definition fixes only.** Rejected: no trend, no live/draft split, no owner parity.

Gaurav picked 1 on 2026-12-29.

## The page (top to bottom)

### 1. Header

- "My Blue Dots" · scope name (district, organisation or coordinator) · period.
- Right side: "Read 14:05 IST" (when the server last read the tables; the raw cache read time), Refresh, Export CSV. It says when we fetched, not how fresh the source tables are.

### 2. Toolbar

One row; wraps on mobile; sticky under the top bar on desktop.

- Period: Today, Yesterday, This week, Last week, Last 15 days (default, unchanged), This month, Last month, This year, All time, Custom.
- District (UP, district logins only).
- Group by: District / Organisation / Coordinator / QR code, using today's rules (District only under All UP).
- Search.
- "Clear filters".

Filters persist in sessionStorage as today. The Seekers/MSMEs toggle moves into section 5, because the headline shows both.

Admin keeps its own state picker (Ghaziabad = UP, Hubli-Dharwad = KA) and the `?d=` URL. It moves into the toolbar as the first menu, named "State", so old links keep working. The UP District filter stays a separate menu.

### 3. Headline

Two groups, side by side on desktop, stacked on mobile.

- **Seekers** (people who joined in the period):
  - **Live Blue Dots**: people with a live profile.
  - **Drafts**: started a profile, not live.
  - **Applied**: applied to at least one job.
- **MSMEs and jobs**:
  - **MSMEs joined**: MSMEs created in the period (`employers.joined`).
  - **Live jobs posted**: live jobs created in the period, by any MSME in scope (`posts.periodLive`).
  - **Open positions**: positions on those live jobs (`posts.periodOpenings`).

  Samadhan asked for provider count, job listing count and total vacancies, and UP's target is in openings, so jobs are counted by when they were posted. "MSMEs joined" is its own cohort and says so in its definition.

Each figure shows a delta against the previous window of the same length (e.g. "+12 vs previous 15 days"). The delta is hidden for All time and Custom ranges over 366 days. The previous window comes from a second extras call with the shifted dates, which the server already caches per instance (no new server work).

Under the groups, one line: "Plus N people and M MSMEs not linked to an organisation" (only under All).

### 4. Trend and attention

Side by side on desktop.

- **Trend chart** (recharts, already installed; house `components/ui/chart.tsx`):
  - New seekers per day (period ≤ 31 days) or per week (longer), stacked Live / Draft / No profile yet, so the stack total equals "Signed up".
  - A second series for new MSMEs.
  - Axis labels, tooltip with exact counts, legend.
  - Empty state: "No sign-ups in this period".
  - Needs a server addition (below).
- **Needs attention**:
  - Up to 5 coordinators, and up to 5 QR codes, that brought 0 people in the period but brought people in the previous window of the same length (uses the previous-window call already made for the deltas).
  - Top 3 coordinators by live Blue Dots.
  - Each row opens that row in the breakdown.
  - Facts only, no score.

### 5. Funnel and quality

The Seekers | MSMEs toggle lives here and also drives section 6.

- **Seekers**:
  - Funnel: Signed up → Started a profile → Live → Applied, each with % of signed up.
  - Completeness: one bar per field (Role wanted, Location, Experience, Age, Education), as "% of N live profiles". The denominator is profiles, not people, and says so.
- **MSMEs**:
  - Funnel for the MSME cohort: Joined → With a live job (`employers.withLiveJob`).
  - Jobs posted in the period: Live jobs (`posts.periodLive`), Open positions (`posts.periodOpenings`), With a real location (new count `posts.periodLocated`: live, created in period, `is_default_geo === false`; shown as % of live jobs).

### 6. Breakdown table

The current tree (district → org → coordinator; QR level), with these columns:

- **Seekers**: Signed up · Live · Drafts · Applied · Live %. Column names and definitions are identical to the headline.
- **MSMEs**: MSMEs joined · With a live job · Live jobs posted · Open positions. The first two use the MSME cohort and the last two use jobs posted in the period, exactly as the headline does. The column headers carry that split as a group label ("MSMEs who joined" | "Jobs posted").

Behaviour:
- Rows add up to the headline (same cohort functions).
- The "Not linked to an organisation" row stays.
- QR rows open the QR dialog.
- Coordinator rows open the existing drill-down (QR panel + people table), now also showing Joined date. The RPC's `status` (the New/Active/At risk/Inactive lifecycle) is not shown.
- Mobile cards show the same numbers with labels.
- CSV export writes the rows currently shown, at every open level.

### 7. Data notes

A collapsible "About these numbers" block:
- Definitions of every figure.
- Fixed caveats from the 16 Dec audit:
  - Most older accounts were migrated or bulk-uploaded.
  - About half of profiles lack a real location.
  - Completeness counts profiles.
- Time zone: IST.

## Roles

| Login | Scope (server) | Notes |
|---|---|---|
| admin | district picked (`?d=`) | The two district controls are merged into the toolbar's District menu. |
| jfc, jfc_readonly, user, hhh, samadhan | their district (UP JFC: Ghaziabad + Noida coordinators) | Unchanged. |
| owner | their organisation's coordinators | New: the extras read allows owners, with area = their arms (via `resolveAggregator`). |
| coordinator (bd_session or Keycloak) | their own arm | New: extras allows coordinators, area = [their arm]. |
| ecosystem, no session | legacy LiveBluedots | Untouched. |

For owner and coordinator, the `unattributed` and `NO_QR` arms and district-wide postings are excluded: the area filter already drops them. Group by District is hidden for coordinators. The drill-down functions (`scoped-seekers`, coordinator QRs) must also accept owners and coordinators for arms in their area, else the drill is hidden for them. The builder checks the current auth of each and applies the same area rule.

## Server additions (no DB change)

All inside `loadDistrictExtras` (`src/lib/district-extras.server.ts`), from data already read by `readRaw`:
- `trend`: IST-date buckets of the period, `{ day, seekersLive, seekersDraft, seekersOther, msmes }`, using the same cohort rules as `districtExtras`. Area and source filters are respected.
- `readAt`: the read time of the raw cache entry.
- `posts.periodLocated` in `districtExtras` (model change, no DB).
- Auth in `fetchDistrictExtras`: allow owner and coordinator scopes with `area` set as above. Every other rule stays as today.

## Removed

- Owner and coordinator lifecycle cards (New / Active / At risk / Inactive) and the activity score. They described activity, not totals, and misread new profiles (Parth's complaint).
- Decorative QR gradient line and the unlabeled "▲".
- Duplicate "Live vacancies" columns.
- Unused `readOnly` prop and unused HELP keys.

The old `AggregatorBluedots` and `CoordinatorBluedots` files are deleted once both roles render the new page.

## States

- **Loading**: skeletons per section. The extras read drives the page; the rollup (names only) loads alongside and never blanks the page.
- **Errors**: an error per section with Retry. Data that loaded stays visible.
- **Empty**: per-section copy naming the scope and period.
- **Large lists**: the people table keeps its cap and says so.
- **Long names**: break-all with a title tooltip.
- **Accessibility**: real buttons, `aria-sort` on sortable headers, 44px tap targets on mobile, reduced motion respected (no chart animation under prefers-reduced-motion).

## Tests (new)

- Rows add up to the headline for every group-by level (model test on the tree + arms).
- Trend buckets: day vs week, IST boundaries, live/draft split.
- Previous-window math.
- `fetchDistrictExtras` auth:
  - owner limited to own arms;
  - coordinator limited to own arm;
  - foreign arm refused;
  - JFC unchanged.
- CSV output for a small tree.

## Left to the builder

- Exact visual styling within the house shadcn/Tailwind system (follow design-taste-frontend for hierarchy and spacing, not its marketing-page rules).
- Splitting `UnifiedBluedots.tsx` into section components.
- Chart colours from the dataviz skill palette mapped to house tokens.

## Calls I made (Gaurav to check)

1. The headline shows both seekers and MSMEs. The Seekers/MSMEs toggle only drives the funnel and the table.
2. The default period stays Last 15 days.
3. Owner and coordinator logins move onto the new page, and their lifecycle cards and activity score go away.
4. "Needs attention" means zero sign-ups this period but some before, plus the top 3. No invented score.
5. No peer comparison, share links or outcome counts in this round.
6. The MSME headline counts jobs by when they were posted (Samadhan's ask), next to the MSMEs-joined cohort.
7. Trend stacks Live / Draft / No profile yet so it matches "Signed up".
8. "Read HH:MM" shows when we fetched, not how fresh the source tables are.
9. Admin keeps a "State" menu and the `?d=` URL.
