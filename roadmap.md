# Roadmap

- [x] Require pilot access before launch-role authorization for Autopilot approval; hide approval from non-pilot users and verify tests/build.
- [x] Restrict Autopilot builds, Tonight and approval to Ghaziabad while retaining read-only Hubli plans and saved rules.
- [x] Remove Hubli from new-launch choices and enforce one shared server refusal without changing sync, reads, stop or update.
- [x] Add Hubli/GZB policy regression tests; verify typecheck, full suite and production build without SQL or live launches.
- [x] Add typed, atomically claimed Autopilot approval with a no-write preview and final per-person safety re-check.
- [x] Launch approved lists through shared Raya helpers with late cuts, free-line allocation and independent per-list outcomes.
- [x] Update Tonight/plan states and glossary; run rule, authorization, typecheck, build and non-dialling browser checks.
- [x] Add private Autopilot Phase A settings, draft plans, contact statuses, holdouts, DNC and count-only audit storage.
- [x] Add tested status/holdout/list-sizing rules, atomic local plan builds, admin edits, Tonight and settings pages, legacy redirects and fail-closed cron jobs.
- [x] Verify no Raya calls or batch writes, admin-only navigation/pages, local draft build/edit/save/DNC flows, typecheck, production build and browser states.
- [ ] Activate Autopilot build/refill/expire HTTP schedules — keys and senders ready; schedules run on main after acceptance and a publish.

- [x] Add private Bot Doctor detectors, scans, issue lifecycle, alerts and bounded campaign/bot reports.
- [x] Add the role-restricted Bot Doctor page, URL filters, exports and admin scan/status controls.
- [x] Verify authorization, appendix parity, tests, typecheck, build and browser states without a live scan.
- [ ] Activate the Bot Doctor HTTP schedule — keys and senders ready; schedule runs on main after acceptance and a publish.

- [x] Add bounded service-only Campaign batch stats and deep-dive reads with signed session and city scopes.
- [x] Add live-batch call stats, Needs attention filtering, batch results links and the standalone batch deep dive.
- [x] Add the campaign-level Raya deep dive and verify pure helpers, authorization, SQL aggregates, typecheck, tests and build.

- [x] Add service-only bounded Results aggregates and scoped read functions.
- [x] Add the standalone Results page, URL filters, reporting sections and navigation.
- [x] Test Results calculations, authorization and permissions; verify typecheck, full suite, build and browser.

- [x] Add service-only Raya call, detail, batch, agent and sync-run tables with an authenticated scheduler dispatcher.
- [x] Implement bounded, resumable Raya agent/call/detail/batch sync with IST and phone normalization.
- [x] Add the admin-only Data & sync page, bounded dashboard reads, manual sync and resumable backfill controls.
- [x] Test mapping, watermark/resume, run locking and hook authorization; verify the page without a real sync or backfill.
- [x] Record isolated call-detail failures for bounded retries without stalling offsets or watermarks; show missing-detail coverage.
- [x] Store privacy-safe derived fields, transcript-based end stages, IST callbacks and retired-agent status; backfill stored details in bounded batches.
- [ ] Activate the 15-minute Raya HTTP schedule — keys and senders ready; schedule runs on main after acceptance and a publish.

- [x] Apply batch 1 server authorization, scoped-read, sign-out, webhook and CSV safety fixes.
- [x] Add focused auth regression tests; run the full suite and typecheck, then verify preserved login paths.
- [x] Apply batch 2 coordinator-scope corrections and server data/campaign fixes.
- [x] Add focused batch 2 regression tests; run typecheck, the full suite and the production build.
- [x] Apply batch 3 client error-state, program-switch, audience, role, navigation and IST date fixes.
- [x] Add focused batch 3 regression tests; run typecheck, the full suite, production build and browser checks.

- [x] Address Parth's My Blue Dots V2 and Campaign Overview feedback with pilot-only IST periods, live/draft reconciliation, field-level completion, QR downloads, and source-aware empty states.
- [x] Diagnose inbound/sync/jobs definitions with read-only production checks; verify lifecycle invariants and run the full regression suite.

- [x] Add private KKB sync cursors and lean, capped resumable backfill with recent-date incremental sync.
- [x] Verify KKB cursor/cap/date-window tests and clean compilation without running a live backfill.

- [x] Replace default My Blue Dots CSV with scoped, paginated live pipeline profiles and the real apply funnel.
- [x] Remove participant CSV assets/controls; test privacy-safe completeness and verify live counts, filters, refresh, and errors.

- [x] Add read-only JFC access and server-side write protection; create the permanent EkStep account.
- [x] Verify EkStep pages, blocked actions and normal JFC behavior; run permission and regression tests.

- [x] Mirror Blue Dots into local Cloud, add SQL rollup and authenticated sync; initial sync complete.
- [x] Switch persona counts to fast rollup and participant drill-downs to lazy mirror reads; show freshness and refresh.
- [x] Compare live counts and timings, test toggles/drills, and delete temporary verification accounts.
- [ ] Activate hosted four-hour Blue Dots sync — schedule exists; waits for publishing the new endpoint (hosted preview endpoint returned 404).

- [x] Audit and fix participant-view totals, ordering, attention and network/coverage in district and owner views.
- [x] Test toggle rules and verify all three live states with temporary accounts; delete accounts afterward.

- [x] Use live coordinator organisation names with same-org collision suffixes; test district/owner and delete temporary accounts.

- [x] Verify live Blue Dots hierarchy and replace all three persona samples.
- [x] Test hierarchy/lifecycle rules and verify district/owner drill-downs; delete temporary accounts.

- [x] Sapijodzi donation flow: `/donera` form, Zeffy prefill handoff, webhook, CSV to Agnes, DB tables
- [x] ATLAS urgency score: `atlas_cohort_members` migration + optional urgency in
      `atlasBuildCohort` + planner inputs and members table in `/atlas`
- [ ] Donation flow config — needs the user to add secrets: `ZEFFY_API_KEY`, `ZEFFY_WEBHOOK_TOKEN`
      (same value pasted into Zeffy's webhook config), `RESEND_API_KEY`,
      `ZEFFY_FORM_ONETIME_URL`, `ZEFFY_FORM_MONTHLY_URL`

- [x] Replace scoped seeker paging with one bounded RPC and preserve previous filter results with subtle updating opacity.
- [x] Verify scoped seeker mapping/cap, regression tests, and live drawer/filter updates.

- [x] Finish pilot-only live/combined lifecycle, signal and coordinator field aggregates; inspect source job descriptions.
- [x] Test pilot aggregate rules, authorization and real-source reconciliation.
- [ ] Verify pilot/non-pilot pages signed in locally — blocked: neither named app account exists in this draft; no registry writes or production credential copying performed.

- [x] Add scoped read-only VoiceEra Overview/Review access, KA transcript fallback, and role migration; test without provisioning accounts.
- [ ] Verify VoiceEra's complete signed-in flow — waits for the user-provisioned VoiceEra login; no account was seeded.

## Main audit fixes (14 December)
- [x] A1–8: launch/read/admin authorization, scoped campaign reads, cron checks and DNC consistency.
- [x] B9–18: Raya sync lookback, enrichment preservation, privacy, callbacks, run lock and deadlines; additive migration.
- [x] C19–23: funnel denominators, visible batch statistics, IST dates, retry errors and retryable scan claims.
- [x] D24–30: structured jobs, district picker, launch source/date, mobile link, nullable intent and outcome retry.
- [x] Run regression tests, inspect compilation/build signals and verify affected UI. Item 27 already uses shared permission-filtered navigation, with no positional lookup. Live KA district data remains unavailable from its source; no out-of-scope source-routing change made.
- [x] Commit the requested audit changes.

## Current-copy bug verification (30 December)
- [x] Check all 22 reports; skip removed code and preserve prohibited areas.
- [x] Fix remaining launch, cache, transcript, number and display issues without database access.
- [ ] Run isolated regression tests, typecheck, full suite and production build; verify layout without live reads.
