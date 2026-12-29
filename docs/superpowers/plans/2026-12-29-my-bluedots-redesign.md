# My Blue Dots redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `/user-level-analysis` as one story page (headline → trend + attention → funnel + quality → breakdown → notes) for district, owner and coordinator logins.

**Architecture:** Server adds `trend`, `readAt` and `posts.periodLocated` to the existing extras read and lets owner/coordinator scopes call it with `area` = their arms. The client keeps `UnifiedBluedots.tsx` as the page shell and moves new sections into small files; pure maths lives in `bluedots-metrics.ts` with tests. The old owner/coordinator pages are deleted.

**Tech Stack:** TanStack Start server functions, React 19, React Query, Tailwind v4/shadcn, recharts via `components/ui/chart.tsx`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-29-my-bluedots-redesign-design.md`

## Global Constraints

- No database change; no new dependency.
- Legacy `LiveBluedots` path untouched.
- Every server function checks `blueDotsScope` in its handler (house pattern for blue-dots functions).
- Default period stays Last 15 days; filters persist in sessionStorage.
- Labels identical between headline, funnel and table: Signed up, Live, Drafts, Applied, Live %, MSMEs joined, With a live job, Live jobs posted, Open positions.
- 44px tap targets on mobile; no chart animation under prefers-reduced-motion.

## Review Focus

- Owner whose `node_name` is an arm id, not an org id: must still get their organisation's arms (test in Task 1).
- Coordinator calling extras: must never see the `unattributed` arm or other coordinators (test in Task 1).
- All time and long custom ranges: no delta, trend falls back to week/month buckets without thousands of points (tests in Tasks 2, 3).
- Rollup (names) failing or slow: headline and trend still render from extras (manual check in Task 5).
- Commas and quotes in organisation names in CSV (test in Task 3).

---

### Task 1: Extras auth for owner and coordinator

**Files:** Modify `src/lib/district-extras.functions.ts`, `src/lib/district-extras.server.ts`. Delete `fetchOwnerCoordDistricts`, `ownerCoordDistricts`, `src/lib/owner-coord-districts.test.ts` (their only caller, AggregatorBluedots, goes in Task 6). Test: `src/lib/district-extras-auth.test.ts`.

**Interfaces:** Produces `ownerArms(instance: string, orgId: string): Promise<string[]>` in `district-extras.server.ts`.

- [ ] Tests: owner scope → `loadDistrictExtras` called with `ownerArms(...)` result; coordinator scope → area `[coordinatorId]`; JFC areaCoords passed through; district role → area undefined.
- [ ] Handler: `area = scoped.coordinatorId ? [scoped.coordinatorId] : scoped.aggregatorId ? await ownerArms(...) : scoped.areaCoords`.
- [ ] Run `npx vitest run src/lib/district-extras-auth.test.ts` → PASS.

### Task 2: Server additions (trend, readAt, periodLocated)

**Files:** Modify `src/lib/district-extras.model.ts`, `src/lib/district-extras.server.ts`. Test: `src/lib/district-extras.model.test.ts`.

**Interfaces:** Produces `type TrendPoint = { key: string; live: number; draft: number; other: number; msmes: number }`, `type Trend = { unit: "day" | "week" | "month"; points: TrendPoint[] }`, `extrasTrend(users, profiles, providers, armIds: Set<string>, scope, now): Trend`; `CoordPostings.periodLocated`; `loadDistrictExtras` result gains `trend` and `readAt: number`.

- [ ] Tests: ≤31 days → day buckets with zero-filled gaps; 32–366 days → IST-Monday weeks; longer or open → months; live/draft/other sum to signed up; IST midnight boundary; `periodLocated` counts live, in-period, `is_default_geo === false`.
- [ ] Implement; users outside `armIds ∪ {unattributed}` are skipped exactly like `districtExtras`.

### Task 3: Pure page maths

**Files:** Create `src/components/user/bluedots-metrics.ts`, test `bluedots-metrics.test.ts`.

**Interfaces:** `previousWindow(from: string | null, to: string | null, now: number): { from: string; to: string; days: number } | null` (null for All time or > 366 days); `needsAttention(cur, prev, rows: {id,name}[], limit)`; `topBy(...)`; `toCsv(rows: (string | number)[][]): string`.

- [ ] Tests for each, including CSV quoting of `,`, `"` and newline.

### Task 4: Section components

**Files:** Create `src/components/user/BluedotsSections.tsx` (Headline, TrendCard, AttentionCard, AboutNumbers).

- [ ] Headline: six figures in two groups with delta text "+12 vs previous 15 days"; not-linked line.
- [ ] Trend: recharts stacked bars Live/Draft/No profile yet + MSMEs line, ChartContainer, empty state.
- [ ] Attention: up to 5 coordinators, 5 QR codes, top 3; each button calls `onPick(id)`.

### Task 5: Page shell

**Files:** Modify `src/components/user/UnifiedBluedots.tsx`.

- [ ] Header with "Read HH:MM IST", Refresh, Export CSV. Toolbar adds "This year" and an optional `stateMenu` slot. Seekers/MSMEs toggle moves to the funnel section. Table columns as Global Constraints. Rollup loading/error no longer blanks the page.
- [ ] Props: `scopeKind: "district" | "owner" | "coordinator"`, `scopeName?: string`, `stateMenu?: ReactNode`. Coordinator: Group by Coordinator/QR only, no District menu.

### Task 6: Routing and cleanup

**Files:** Modify `src/routes/user-level-analysis.tsx`; delete `AggregatorBluedots.tsx`, `CoordinatorBluedots.tsx`.

- [ ] Owner/coordinator render `UnifiedBluedots`; admin state picker passed as `stateMenu` (keeps `?d=`).
- [ ] `npx tsc --noEmit -p .`, `npx vitest run`, `npx vite build`, lint baseline ≤ 190 errors. Commit.
