<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Rules

- Where code lives: `docs/CODEMAP.md`.

- Non-cutover KKB snapshot sync uses lean server-only master-sheet pulls and service-only per-source cursors saved after successful page upserts; capped keyset backfill switches to a recent-date incremental window so retries resume safely without altering DKB Sheets sync or the read layer.

- My Blue Dots reads count and member RPCs directly from the campaign-manager source DB (no local mirror sync) with a shared pure hierarchy projection; initial responses contain bounded counts, while IDs load lazily through the scoped member RPC.
- Blue Dots server functions require a signed httpOnly login credential and registry-validated persona scope, never a client-set role.
- Blue Dots data is keyed by instance plus source ID because UP and KA reuse user and item IDs.
- My Blue Dots uses the model's single statsFor selector via pure view projections for all participant-dependent surfaces; coverage excludes zero-dot units while tables retain them.

- Server functions must never return whole tables: responses are bounded by a framework size cap, so large lists are read in slices and stitched together client-side (see `fetchReviewCalls` + `useReviewCalls`). Keep slice steps derived from rows actually returned, because the database may hand back fewer rows than asked.
- Review-list reads must not select the heavy `data` jsonb column; only single-call detail fetches may (detoasting transcripts is what made the list time out).

- Content-write endpoints validate the signed login credential against the active app-user registry and reject read-only roles; browser roles only control affordances.

- The default My Blue Dots profile view reads bounded keyset slices from the pipeline, joins instance-scoped apply actions, and stitches slices client-side so full-table responses never exceed the framework cap; role hierarchy RPC views remain separate.

- Scoped seeker drawers use one source get_bluedot_seekers RPC capped at 1,000 rows; preserve previous query results during scope changes to avoid blanking the view.

- My Blue Dots V2 (`UnifiedBluedotsV2`) is an email-gated pilot (`BLUEDOTS_V2_PILOT_EMAILS`); V1 and V2 stay separate and V2 extras come only from the pilot-checked `fetchV2District`. Both views may share pure IST period/date helpers without enabling pilot extras. The pilot-only model projects live and live+draft cohorts plus fixed-order profile-denominator field bars server-side; periods use IST calendar boundaries and month windows, and listings/openings share the selected posting window.
- Coordinator names are only shown masked via `src/lib/mask-name.ts` (source already pre-masks `coordinator_name_masked`); never read or display raw coordinator names.
- Campaign Overview V2 pilot extras (KKB inbound district scoping by campaign name, cheap header sync label, reason-specific empty states, DKB hiring wording and concurrency explanation) are gated by `isBlueDotsV2Pilot` and only read via existing RPCs or the pilot-checked `fetchV2SyncStatus`; non-pilot render paths stay unchanged.

- Campaign reads apply registry-verified signed-session scopes server-side, including background Overview comparisons and Review detail reads; browser roles only control read-only affordances.
- Shared admin/read/write guards live in `write-auth.server.ts` and return the verified email so identity fields cannot be spoofed; `campaignReadScope` fails closed because public reads must not bypass VoiceEra scope, and `session.functions.ts` clears both server login cookies on logout.
- Session-loss auto-logout applies to every user via `fetchSessionAlive` (bd_session or verified cm_tokens); verified coordinator tokens may read without an app_users row.
- Pilot session restore uses `fetchPilotSession` to verify the signed cookie and active registry row before replacing browser state; shared query/mutation expiry handling and login-page notices remain gated by `isBlueDotsV2Pilot`, while admins are never silently restored.
- Unit tests use the dedicated Vitest config without the app's RPC transformer so handler authorization is actually executed.
- Combined Blue Dots coordinator scopes are verified through `get_bluedot_rollup` in `rollup.server.ts`; never authorize against `bluedot_aggregators`, and keep coordinator-name masking idempotent.
- Sheet sync rejects renamed configured tabs before reconciliation and stops only on an empty page; KKB shares the DKB claim, while Raya launches fail closed on unknown concurrency and reconcile ambiguous creates by exact batch name.
- The typed Raya mirror keeps list rows separate from transcripts/outputs, uses per-agent watermarks plus resume offsets, and exposes only bounded admin dashboard DTOs; list fields are privacy-safe derived short answers, raw outputs/transcripts stay in service-only details, end stages come from transcripts with a bounded two-hour unknown fallback, and retired agents still sync and count. Individual detail failures are recorded for bounded retries without blocking the pass, and its public cron hook fails closed without `RAYA_SYNC_SECRET`.
- Scheduler routes authenticate through `cronRequestRejection` in `cron-secret.server.ts`: the database-generated key from service-only `get_cron_secret` (cached 5 min) or the legacy per-route env secret when set; 401 on mismatch, 503 when neither exists. Dispatch functions read the same key at call time and target the published host; drafts cannot author HTTP cron, so schedules are created on main after acceptance.

- Results reads only the local Raya mirror through service-only aggregate RPCs after requireSessionRead and campaignReadScope; registered-agent city intersections and date bounds apply to options and comparisons too, preventing metadata or historical scope leaks.
- Results keeps source contribution math in results-moved.ts and client-safe projections in results.model.ts; unknown raw flags stay unavailable rather than becoming negative results.
- Campaign batch reporting is read-only, excludes test calls, uses bounded service-only aggregates, derives registered bot cities through the Results projection, and rechecks VoiceEra launch/city scope for stats, deep dives and peers; never add dial or launch behavior to these reads.
- Bot Doctor uses service-only masked scans; admin/JFC reads, admin writes; `BOT_DOCTOR_SECRET` fails closed.
- Autopilot builds keep bounded local drafts and `AUTOPILOT_SECRET`; `SCHEDULED_CITIES` is Ghaziabad-only because Hubli moved platforms on 2026-12-15. Pilot-first signed admin/JFC approval uses atomic claims, re-checks and independent list outcomes. Historical Hubli plans stay read-only; builds, reads and cron never launch them.

- Launch writes and unmasked batch-contact reads use requireLaunch (active admin/JFC); every new Raya create/start/call/master path also applies `raya-launch-policy.ts` against KA/Hubli/Kannada. Historical reads/sync and existing-batch stop/update remain allowed; other write guards stay separate.
- Cron hooks share a length-checked timingSafeEqual secret comparison and reject unset secrets; this prevents unauthenticated scheduler execution.
- Raya list upserts separate rows with and without outputs, preserve detail-derived columns, and revisit the previous three hours; one running slot covers every trigger and expires at the run budget plus two minutes to avoid races and stale final statuses.
- Sheet job arrays retain structured JSON elements; only the server-function response boundary narrows them to serializable JSON because unknown[] is not an RPC-safe type.

## Public server functions (no auth middleware, by owner decision)
- `getLiveJobCounts` (`src/lib/live-jobs.functions.ts`) and the `/live-jobs` page: aggregate UP/KA job counts only, 5 s shared cache; never add names, contacts or IDs to its response.
- `setFirstPassword` (`src/lib/samadhan-users.functions.ts`): first sign-in of a Samadhan login whose password someone else chose. It must prove that password, except for the two `CREATE_PASSWORD_EMAILS` logins while they have none; `resolveLogin` gives such a login no session.
- The sign-in circle transition sets `signInTransition.active` (`src/lib/reveal.ts`) so AuthGate does not redirect off /login mid-animation.
