# Code map

Where things live, so a change starts in the right file. Rules for how code must behave are in `AGENTS.md`.

## Stack

TanStack Start (file routes in `src/routes`, server functions via `createServerFn`), React 19, React Query, Tailwind + shadcn (`src/components/ui`), Supabase service-role clients on the server, Cloudflare Workers runtime, Vitest.

Checks: `npx tsc --noEmit -p .`, `npx vitest run`, `npx vite build`.

## File name suffixes in `src/lib`

| Suffix | Runs | Holds |
| --- | --- | --- |
| `*.functions.ts` | client calls, server runs | `createServerFn` endpoints. Each handler calls its guard first (see Auth). |
| `*.server.ts` | server only | DB reads/writes, external APIs, caches. Import with `await import()` from a handler. |
| `*.model.ts` | both | Pure functions and types: counting, grouping, formatting. Put tests here. |
| `*.test.ts` | Vitest | Next to the file they test. |

## Auth

- Guards are called inside each handler, not as middleware: `requireAdmin`, `requireSessionRead`, `requireWriteAccess`, `requireLaunch` in `src/lib/write-auth.server.ts`; `campaignReadScope` and `blueDotsScope` in `src/lib/blue-dots-auth.server.ts`.
- Identity is the signed `bd_session` cookie (or verified Keycloak tokens). Browser roles in `src/auth/` only show or hide buttons.
- Public by design: see the list at the end of `AGENTS.md`.

## Workers rule

Module-level caches may hold finished values only. Never keep a pending promise across requests (see `district-extras.server.ts` and `market-map.server.ts` for the pattern).

## Pages

| Page | Route file | Main code |
| --- | --- | --- |
| My Blue Dots | `routes/user-level-analysis.tsx` | `components/user/UnifiedBluedots.tsx` (page), `BluedotsSections.tsx` (cards, Top jobs, zones), `BluedotsDrawer.tsx` (records behind a number), `QrDetail.tsx` (QR dialog); data in `lib/district-extras.*`, `lib/bluedots-records.model.ts`, district rules in `lib/district-dashboard.model.ts` |
| Launch a campaign | `routes/launch.tsx` | Wizard state and launch flow in the route; step UI in `components/launch/LaunchSteps.tsx`; Raya calls in `lib/raya-launch.server.ts`, `lib/raya.functions.ts`, safety checks in `lib/launch-safety.ts`, `lib/raya-launch-policy.ts` |
| Campaigns | `routes/campaigns.tsx`, `campaigns_.$campaign.tsx` | `components/campaigns/*`, `lib/raya-live.functions.ts`, `lib/raya-export.functions.ts` |
| Call review | `routes/review.tsx`, `review_.$callId.tsx` | `lib/review.functions.ts`, `components/review/*` |
| Results (pilot) | `routes/results*.tsx` | `components/results-home`, `pilot-calls`, `pilot-campaigns`, `pilot-calendar`, `bot-doctor`, `market-map` |
| Overview metrics | `routes/index.tsx` | `components/metrics/*`, `programs/useProgramAggregates.ts`, `lib/snapshot.functions.ts` |
| Settings | `routes/settings.tsx` | `components/settings/*`, `lib/app-users.functions.ts`, `lib/connections.functions.ts`, `lib/agents.functions.ts` |
| App shell | `routes/__root.tsx` | `components/layout/*` |

## Shared helpers worth reusing

- `lib/read-all.server.ts`: keyset paging that reads every row and throws on errors (Supabase returns at most 1,000 rows per read).
- `lib/call-scope.ts`: `nextDay` date bound and the Ghaziabad `call_rows` filter used by Calls, Review and Bot Doctor.
- `lib/bluedots-v2.model.ts`: IST period windows (`v2TimeRange`, `istDateKey`, `v2DateInScope`).
- `lib/mask-name.ts`, `lib/mask-phone.ts`: always mask coordinator names and phones.
- `components/user/bluedots-metrics.ts`: `toCsv` (RFC 4180 with formula guard).

## Off-limits without the owner's say

ATLAS (`atlas*`), ecosystem (`ecosystem*`, `routes/ecosystem-view.tsx`, the ecosystem branch of `user-level-analysis.tsx`), login and legacy credentials, and any database migration or RPC change.
