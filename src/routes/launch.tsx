import { istDateKey } from "@/lib/bluedots-v2.model";
import { createFileRoute } from "@tanstack/react-router";
import { useState, useCallback, useRef, useMemo, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useProgram } from "@/programs/context";
import { useProgramOverrides } from "@/lib/program-overrides";
import {
  rayaCreateBatch,
  rayaStartBatch,
  rayaStopBatch,
  rayaFindBatchByName,
  validateContacts,
} from "@/lib/raya.functions";
import { listProgramAgents } from "@/lib/agents.functions";
import { recordLaunchedBatch, getNextCampaignDay } from "@/lib/launched-batches.functions";
import { useAuth } from "@/auth/context";
import { submitCampaignRequest } from "@/lib/campaign-requests.functions";
import { useConcurrencyUsage, useRefreshConcurrency } from "@/hooks/useConcurrencyUsage";
import { CONCURRENCY_CAP_DEFAULT as SERVER_LINE_CAP } from "@/lib/concurrency.functions";
import { Link } from "@tanstack/react-router";
import { registry, type ProgramId } from "@/programs/registry";
import { Panel } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Upload,
  FileText,
  Rocket,
  Check,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Loader2,
  X,
  Gauge,
  Layers,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { ScheduleEditor, type ScheduleState, makeDefaultSchedule, movePassedStart } from "@/components/ScheduleEditor";
import { appendLaunchLog } from "@/lib/launch-log";
import { cn } from "@/lib/utils";
import { loadSeekersAsync, type Seeker } from "@/lib/my-blue-dots-live.functions";
import { buildCohort, type CohortIntent, type ConfidenceBand } from "@/lib/cohort";
import { previewMasterCohort, createMasterBatch, type MasterFilters } from "@/lib/master-cohort.functions";
import { detectRegionFromFilename, languageMismatch, languageOf, parseCsv } from "@/lib/launch-safety";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { hasHubliLaunchMarker, rayaLaunchRefusal } from "@/lib/raya-launch-policy";

export const Route = createFileRoute("/launch")({
  head: () => ({ meta: [{ title: "Launch | Blue Dots Dashboard" }, { name: "description", content: "Create and schedule Blue Dots campaigns." }, { property: "og:title", content: "Launch | Blue Dots Dashboard" }, { property: "og:description", content: "Create and schedule Blue Dots campaigns." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: LaunchWizard,
});

const STEPS = [
  "Program",
  "Agent",
  "Audience",
  "Schedule",
  "Concurrency",
  "Review",
  "Launch",
] as const;

interface ValidationReport {
  total: number;
  valid: number;
  invalid: number;
  missingCols: string[];
  problems: { row: number; reason: string; phone?: string; name?: string }[];
  validRows: { name: string; phone: string; cc: string; extras: Record<string, string>; rowIndex: number }[];
  calledBefore?: { phone: string; batchId: string; at: string }[];
  calledBeforeCount?: number;
  calledBeforeError?: string | null;
}

type ParsedCsv = ReturnType<typeof parseCsv>;

function LaunchWizard() {
  const { programId: ctxProgram, config: ctxConfig, setProgramId } = useProgram();
  const [step, setStep] = useState(0);
  const [program, setProgram] = useState<ProgramId>(ctxProgram);
  const config = registry[program];
  const overrides = useProgramOverrides(program);
  const defaultAgentId = overrides.rayaAgentId || config.rayaAgentId || "";

  const [agentId, setAgentId] = useState<string>(defaultAgentId);
  const [agentName, setAgentName] = useState<string>("");

  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [region, setRegion] = useState<string>("");
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [validating, setValidating] = useState(false);
  const [proceedInvalid, setProceedInvalid] = useState(false);

  const [source, setSource] = useState<"upload" | "cohort" | "pick">("upload");
  const [pickConfidenceMin, setPickConfidenceMin] = useState<number | null>(null);
  const [pickMaxCampaigns, setPickMaxCampaigns] = useState<number | null>(null);
  const [pickCooldownDays, setPickCooldownDays] = useState<number | null>(null);
  const [pickRegion, setPickRegion] = useState<string>("");
  const [pickCount, setPickCount] = useState(0);
  const [cohortIntent, setCohortIntent] = useState<CohortIntent>("drive");
  const [profileStatuses, setProfileStatuses] = useState<string[]>(["Active", "At Risk"]);
  const [confidenceBand, setConfidenceBand] = useState<ConfidenceBand>("low");
  const [seekers, setSeekers] = useState<Seeker[] | null>(null);
  const [seekersLoading, setSeekersLoading] = useState(false);
  const [seekersError, setSeekersError] = useState<string | null>(null);

  const [schedule, setSchedule] = useState<ScheduleState>(() => makeDefaultSchedule());
  const [concurrency, setConcurrency] = useState(5);
  const qc = useQueryClient();
  const [maxRetries, setMaxRetries] = useState(2);
  const [retryAfterHrs, setRetryAfterHrs] = useState(24);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>(["Pending"]);

  const [batchName, setBatchName] = useState("");
  const [campaignDay, setCampaignDay] = useState<string>("Day 1");
  const [campaignDate, setCampaignDate] = useState<string>(() => istDateKey(Date.now()));
  const [launching, setLaunching] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [startStatus, setStartStatus] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [recordWarning, setRecordWarning] = useState<string | null>(null);
  const [startPending, setStartPending] = useState(false);
  const [createUncertain, setCreateUncertain] = useState(false);
  const [requested, setRequested] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [stopOpen, setStopOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [leaveOutRepeats, setLeaveOutRepeats] = useState(true);
  const [scheduleNote, setScheduleNote] = useState<string | null>(null);
  const WINDOW_ENDED = "Today's calling window has ended. Go back to Schedule and pick a new time.";
  const windowEnded = scheduleNote === WINDOW_ENDED;
  const { session } = useAuth();
  const canDirectLaunch = session?.role === "admin"; // the server allows only admins to create or start a batch

  const listAgentsFn = useServerFn(listProgramAgents);
  const validateFn = useServerFn(validateContacts);
  const createBatchFn = useServerFn(rayaCreateBatch);
  const findBatchFn = useServerFn(rayaFindBatchByName);
  const startBatchFn = useServerFn(rayaStartBatch);
  const stopBatchFn = useServerFn(rayaStopBatch);
  const recordBatchFn = useServerFn(recordLaunchedBatch);
  const submitRequestFn = useServerFn(submitCampaignRequest);
  const createMasterBatchFn = useServerFn(createMasterBatch);
  const nextDayFn = useServerFn(getNextCampaignDay);
  const usage = useConcurrencyUsage({ enabled: !launching, fresh: true });
  const refreshUsage = useRefreshConcurrency();
  // The server refuses a start above its own cap, whatever cap Settings stores locally.
  const available = usage.data?.available == null ? null : Math.max(0, Math.min(usage.data.available, SERVER_LINE_CAP - (usage.data.used ?? 0)));
  const usageUnknown = usage.isLoading || usage.isError || available === null || usage.data?.partial === true || Boolean(usage.data?.error);
  const cap = Math.min(usage.data?.cap ?? SERVER_LINE_CAP, SERVER_LINE_CAP);
  const linesValid = Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= SERVER_LINE_CAP;
  const fileValidationRef = useRef(0);
  const previousProgramRef = useRef(program);
  const startedBatchRef = useRef<string | null>(null);
  const startingBatchRef = useRef<string | null>(null);

  useEffect(() => {
    if (previousProgramRef.current === program) return;
    previousProgramRef.current = program;
    if (batchId) return;
    fileValidationRef.current++;
    setStep(1);
    setFile(null);
    setParsed(null);
    setReport(null);
    setProceedInvalid(false);
    setValidating(false);
  }, [program, batchId]);

  // Pick from master has its own region filter; the upload step's region does not apply to it.
  const launchRegion = source === "pick" ? (detectRegionFromFilename(pickRegion) ?? "") : region;
  // Derive language + city_campaign from region.
  const regionInfo = useMemo(() => {
    if (launchRegion === "GZB") return { language: "Hindi", city: "Ghaziabad" };
    return { language: "", city: "" };
  }, [launchRegion]);
  const repeatPhones = useMemo(() => new Set((report?.calledBefore ?? []).map((c) => c.phone)), [report]);
  const uploadRows = useMemo(
    () => (report?.validRows ?? []).filter((r) => !(leaveOutRepeats && repeatPhones.has(r.phone))),
    [report, leaveOutRepeats, repeatPhones],
  );
  const botLang = languageOf(agentName);
  const audienceRegion = source === "pick" ? detectRegionFromFilename(pickRegion) : detectRegionFromFilename(region);
  const wrongLanguage = languageMismatch(botLang, audienceRegion);
  const regionUnknownForPick = source === "pick" && !!botLang && !audienceRegion;
  const campaignType = useMemo(() => {
    const lang = regionInfo.language || launchRegion || "";
    const dayNum = (campaignDay.match(/\d+/) || ["1"])[0];
    const intentTag = source === "cohort" ? (cohortIntent === "drive" ? "DriveApplications" : "FillInfo") : "";
    return `${program.toUpperCase()}_${lang}_${intentTag ? intentTag + "_" : ""}Day${dayNum}`;
  }, [program, regionInfo.language, launchRegion, campaignDay, source, cohortIntent]);


  useEffect(() => {
    if (source === "cohort" && !seekers && !seekersLoading && !seekersError) {
      setSeekersLoading(true);
      loadSeekersAsync()
        .then((r) => setSeekers(r.seekers))
        .catch((error) => setSeekersError(error instanceof Error ? error.message : "My Blue Dots could not be loaded."))
        .finally(() => setSeekersLoading(false));
    }
  }, [source, seekers, seekersLoading, seekersError]);

  useEffect(() => {
    if (source === "cohort" && region !== "GZB") setRegion("GZB");
  }, [source, region]);

  const cohortContacts = useMemo(
    () => (seekers ? buildCohort(seekers, { intent: cohortIntent, profileStatuses, confidenceBand }) : []),
    [seekers, cohortIntent, profileStatuses, confidenceBand],
  );

  // A program switch must never retain the previous program's agent.
  useEffect(() => {
    setAgentId(defaultAgentId);
    setAgentName("");
    setPickCount(0);
    setCreateUncertain(false);
  }, [program, defaultAgentId]);

  // Fetch next campaign day suggestion when program changes.
  useEffect(() => {
    let cancelled = false;
    nextDayFn({ data: { program } }).then((r) => {
      if (!cancelled) setCampaignDay(r.next);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [program, nextDayFn]);

  // Auto-fill batchName to the computed campaign_type so they line up.
  useEffect(() => {
    if (campaignType) setBatchName(campaignType);
  }, [campaignType]);


  // A created batch keeps its program; before creation, switching clears the audience below.
  useEffect(() => {
    if (ctxProgram === program) return;
    if (launching || batchId || requesting || requested) setProgramId(program);
    else setProgram(ctxProgram);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctxProgram]);

  const agentsQuery = useQuery({
    queryKey: ["program-agents", program],
    queryFn: () => listAgentsFn({ data: { program } }),
    enabled: step >= 1,
    retry: false,
  });

  const launchAgents = useMemo(() => (agentsQuery.data ?? []).filter((agent) => rayaLaunchRefusal({
    agentId: agent.agent_id, agentName: agent.name,
  }) === null), [agentsQuery.data]);

  useEffect(() => {
    if (agentsQuery.data && agentId && !launchAgents.some((agent) => agent.agent_id === agentId)) {
      setAgentId("");
      setAgentName("");
    } else if (!agentName && agentId) {
      const found = launchAgents.find((a) => a.agent_id === agentId);
      if (found) setAgentName(found.name);
    }
  }, [agentsQuery.data, launchAgents, agentId, agentName]);

  const next = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));
  const back = () => setStep((s) => Math.max(0, s - 1));

  const canNext = useMemo(() => {
    if (step === 0) return !!program;
    if (step === 1) return launchAgents.some((agent) => agent.agent_id === agentId);
    if (step === 2) {
      if (source === "cohort") return seekers !== null && !seekersLoading && !seekersError && cohortContacts.length > 0;
      if (source === "pick") return pickCount > 0;
      if (validating || !report || !region) return false;
      if (report.missingCols.length > 0) return false;
      if (report.invalid === 0) return true;
      return proceedInvalid;
    }
    if (step === 3) return schedule.startTime < schedule.endTime && schedule.days.length > 0;
    if (step === 5 && windowEnded) return false;
    if (step === 4) {
      if (!(linesValid && maxRetries >= 0 && retryAfterHrs > 0)) return false;
      if (usageUnknown) return false;
      if (typeof available === "number" && concurrency > available) return false;
      return true;
    }
    return true;
  }, [step, program, agentId, launchAgents, report, validating, proceedInvalid, schedule, concurrency, linesValid, maxRetries, retryAfterHrs, available, usageUnknown, source, seekers, seekersLoading, seekersError, cohortContacts.length, pickCount, region, windowEnded]);

  const pickFilters = (): MasterFilters => ({
    program,
    confidenceMin: pickConfidenceMin,
    maxCampaigns: pickMaxCampaigns,
    cooldownDays: pickCooldownDays,
    region: pickRegion || null,
  });

  const onFile = useCallback(async (f: File) => {
    const requestId = ++fileValidationRef.current;
    setFile(f);
    setParsed(null);
    setReport(null);
    setProceedInvalid(false);
    // Hubli is not launched from this dashboard, so a KA file name leaves the region for the user to pick.
    const detected = detectRegionFromFilename(f.name);
    setRegion(detected === "GZB" ? detected : "");
    setValidating(true);
    try {
      const text = await f.text();
      if (requestId !== fileValidationRef.current) return;
      const p = parseCsv(text);
      setParsed(p);
      const res = await validateFn({ data: { headers: p.headers, rows: p.rows } });
      if (requestId !== fileValidationRef.current) return;
      setReport(res as ValidationReport);
    } catch (e) {
      if (requestId === fileValidationRef.current) toast.error(e instanceof Error ? e.message : "Validation failed");
    } finally {
      if (requestId === fileValidationRef.current) setValidating(false);
    }
  }, [validateFn]);

  const startCreatedBatch = async (id: string, logRows?: number) => {
    if (startedBatchRef.current === id || startingBatchRef.current === id) return;
    if (usageUnknown) {
      setLaunchError("Concurrency usage is unknown. Use Refresh concurrency before starting this batch.");
      setStartPending(true);
      return;
    }
    if (typeof available === "number" && concurrency > available) {
      setLaunchError(`Only ${available} concurrency available — reduce concurrency or stop a running batch before retrying.`);
      setStartPending(true);
      return;
    }
    setLaunching(true);
    setLaunchError(null);
    setStartPending(false);
    startingBatchRef.current = id;
    try {
      const started: any = await startBatchFn({
        data: {
          batchId: id,
          schedule: {
            timezone: schedule.timezone,
            start_time: schedule.startTime,
            end_time: schedule.endTime,
            days: schedule.days,
          },
          maxRetries,
          retryAfterHrs,
          concurrency,
          selectedStatuses: selectedStatuses.length ? selectedStatuses : ["Pending"],
        },
      });
      startedBatchRef.current = id;
      const status = started?.status ?? started?.batch?.status ?? "started";
      setStartStatus(String(status));
      appendLaunchLog({
        date: new Date().toISOString(),
        program,
        file: file?.name ?? batchName,
        rows: logRows ?? report?.valid ?? 0,
        status: "appended",
        batchId: id,
      });
      toast.success(`Batch launched · ${id}`);
      refreshUsage();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Start failed";
      if (startedBatchRef.current === id) {
        setRecordWarning("The batch started, but the local launch log could not be saved. Do not start it again.");
        setStartPending(false);
      } else {
        setLaunchError(`${msg}\nBatch ${id} was created but not started. Use Retry start to resume without creating a duplicate batch.`);
        setStartPending(true);
      }
      toast.error(msg.split("\n")[0]);
    } finally {
      startingBatchRef.current = null;
      setLaunching(false);
    }
  };

  const buildContacts = () =>
    source === "cohort"
      ? cohortContacts.map((c) => ({ ...c, _region: region }))
      : uploadRows.map((r) => ({
            contact_name: r.name,
            contact_phone: r.phone,
            country_code: r.cc,
            ...r.extras,
            _region: region,
          }));

  const requestCampaign = async () => {
    if (requesting) return;
    setRequesting(true);
    try { await submitCampaign(); } finally { setRequesting(false); }
  };

  const submitCampaign = async () => {
    if (!schedule.days.length || schedule.startTime >= schedule.endTime || !linesValid) {
      toast.error("Pick at least one day, an end time after the start, and valid concurrency.");
      return;
    }
    if (createUncertain) {
      toast.error("Verify or rename the unconfirmed Raya batch before requesting another campaign.");
      return;
    }
    if (source === "pick") {
      try {
        await submitRequestFn({ data: { request: {
          program, agent_id: agentId, agent_name: agentName, batch_name: batchName,
          campaign_day: campaignDay, campaign_date: campaignDate, campaign_type: campaignType,
          region: launchRegion, language: regionInfo.language, city_campaign: regionInfo.city, channel: "outbound",
          source: "pick", cohort_intent: null,
          cohort_filters: pickFilters() as unknown as Record<string, unknown>,
          contacts: [], contact_count: pickCount,
          schedule: { timezone: schedule.timezone, start_time: schedule.startTime, end_time: schedule.endTime, days: schedule.days },
          concurrency, max_retries: maxRetries, retry_after_hrs: retryAfterHrs,
          selected_statuses: selectedStatuses, requested_by: session?.email ?? "",
        } } });
        setRequested(true);
        void qc.invalidateQueries({ queryKey: ["campaign-requests"] });
        toast.success("Request saved. An admin or district lead launches it; tell them it is waiting.");
      } catch (e) { toast.error(e instanceof Error ? e.message : "Request failed"); }
      return;
    }
    const contacts = buildContacts();
    if (contacts.length === 0) {
      toast.error("No contacts to request.");
      return;
    }
    try {
      await submitRequestFn({
        data: {
          request: {
            program,
            agent_id: agentId,
            agent_name: agentName,
            batch_name: batchName,
            campaign_day: campaignDay,
            campaign_date: campaignDate,
            campaign_type: campaignType,
            region,
            language: regionInfo.language,
            city_campaign: regionInfo.city,
            channel: "outbound",
            source,
            cohort_intent: source === "cohort" ? cohortIntent : null,
            cohort_filters:
              source === "cohort"
                ? cohortIntent === "drive"
                  ? { profileStatuses }
                  : { confidenceBand }
                : null,
            contacts,
            schedule: {
              timezone: schedule.timezone,
              start_time: schedule.startTime,
              end_time: schedule.endTime,
              days: schedule.days,
            },
            concurrency,
            max_retries: maxRetries,
            retry_after_hrs: retryAfterHrs,
            selected_statuses: selectedStatuses,
            requested_by: session?.email ?? "",
          },
        },
      });
      setRequested(true);
      void qc.invalidateQueries({ queryKey: ["campaign-requests"] });
      toast.success("Request saved. An admin or district lead launches it; tell them it is waiting.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Request failed");
    }
  };

  const launch = async () => {
    if (launching) return;
    if (!schedule.days.length || schedule.startTime >= schedule.endTime) {
      setLaunchError("Pick at least one day and an end time after the start.");
      return;
    }
    if (!checkPassedStart()) {
      setLaunchError("The start time had passed. Check the new time on this page and press Launch again.");
      return;
    }
    if (wrongLanguage) {
      setLaunchError(`This bot speaks ${botLang}; the audience is ${audienceRegion}. Pick a matching bot or audience.`);
      return;
    }
    if (!linesValid) {
      setLaunchError(`Lines must be a whole number from 1 to ${SERVER_LINE_CAP}.`);
      return;
    }
    if (createUncertain) {
      setLaunchError("The previous create result is unverified. Rename the batch or verify it in Raya before trying again.");
      return;
    }
    if (usageUnknown) {
      const msg = usage.isLoading
        ? "Concurrency usage is still loading. Wait for the check before launching."
        : "Concurrency usage could not be verified. Use Refresh concurrency before launching.";
      setLaunchError(msg);
      toast.error(msg);
      return;
    }
    if (typeof available === "number" && concurrency > available) {
      const msg = `Only ${available} concurrency available — reduce concurrency or stop a running batch.`;
      setLaunchError(msg);
      toast.error(msg);
      return;
    }
    // The cached usage can be up to a minute old; re-read it so another launch can't push the account over the cap.
    // Mark launching first so a second click during the re-read can't start a second batch.
    setLaunching(true);
    const re = await usage.refetch();
    const fresh = re.isError || re.data?.available == null || re.data.partial === true || re.data.error
      ? null
      : Math.max(0, Math.min(re.data.available, SERVER_LINE_CAP - (re.data.used ?? 0)));
    if (fresh == null || concurrency > fresh) {
      const msg = fresh == null
        ? "Concurrency usage could not be verified. Use Refresh concurrency before launching."
        : `Only ${fresh} concurrency available — reduce concurrency or stop a running batch.`;
      setLaunchError(msg);
      toast.error(msg);
      setLaunching(false);
      return;
    }
    setLaunchError(null); setRecordWarning(null); setStartPending(false); setStartStatus(null);
    let reconcileCreate = false;
    // shortcut: compares Raya's clock to this browser's, with 5 min slack; a server-side timestamp would be exact.
    const attemptStartedAt = Date.now() - 5 * 60_000;
    const recordFailed = (e: unknown) => {
      console.error("recordLaunchedBatch failed", e);
      setRecordWarning(`The batch was created, but its campaign details were not saved (${e instanceof Error ? e.message : "unknown error"}). Results and the staging export may miss its day, city and language.`);
    };
    try {
      if (source === "pick") {
        if (pickCount === 0) { toast.error("Pick an audience first."); setLaunching(false); return; }
        reconcileCreate = true;
        const created = await createMasterBatchFn({ data: { filters: pickFilters(), agentId, batchName } });
        const id = created.batchId;
        setBatchId(id);
        try {
          await recordBatchFn({ data: { batchId: id, program, agentId, agentName, batchName, campaignDay, campaignDate, campaignType, language: regionInfo.language, cityCampaign: regionInfo.city, region: launchRegion, inputRows: [] } });
        } catch (e) { recordFailed(e); }
        await startCreatedBatch(id, created.count);
        return;
      }
      const contacts = buildContacts();
      if (contacts.length === 0) {
        toast.error("No contacts to launch.");
        setLaunching(false);
        return;
      }
      reconcileCreate = true;
      const created = await createBatchFn({ data: { agentId, batchName, contacts } }) as
        | { ok: true; batchId: string; contactsInserted?: number; totalRows?: number; message?: string }
        | { ok: false; batchId: null; validation: { message: string; totalRows?: number; validRows?: number; invalidRows?: number; errors: Array<{ row?: number; field?: string; message?: string; value?: any }> } };

      if (!created.ok) {
        reconcileCreate = false;
        const v = created.validation;
        const sample = (v.errors ?? []).slice(0, 5)
          .map((er) => `row ${er.row ?? "?"}${er.field ? ` · ${er.field}` : ""}${er.message ? `: ${er.message}` : ""}`)
          .join("\n");
        const more = (v.errors?.length ?? 0) > 5 ? `\n…and ${v.errors!.length - 5} more` : "";
        throw new Error(
          `${v.message}${typeof v.invalidRows === "number" ? ` (${v.invalidRows} invalid of ${v.totalRows ?? "?"})` : ""}${sample ? `\n${sample}${more}` : ""}`,
        );
      }

      const id = created.batchId;
      setBatchId(id);
      // Persist campaign metadata for the staging export to join on later.
      try {
        await recordBatchFn({
          data: {
            batchId: id,
            program,
            agentId,
            agentName,
            batchName,
            campaignDay,
            campaignDate,
            campaignType,
            language: regionInfo.language,
            cityCampaign: regionInfo.city,
            region,
            inputRows: contacts,
          },
        });
      } catch (e) {
        recordFailed(e);
      }
      await startCreatedBatch(id, contacts.length);
    } catch (e) {
      let msg = e instanceof Error ? e.message : "Launch failed";
      if (reconcileCreate) {
        try {
          const lookup = await findBatchFn({ data: { agentId, batchName } });
          // Only a batch made by this attempt counts; an older batch with the same name is not ours.
          const ours = lookup.matches.filter((m) => m.createdAt == null || Date.parse(m.createdAt) >= attemptStartedAt);
          if (lookup.complete && lookup.matches.length === 1 && ours.length === 0) {
            msg += `\nRaya has an older batch ${lookup.matches[0].batchId} with this name, not created by this launch. Rename the batch before retrying.`;
          } else if (lookup.complete && lookup.matches.length === 1) {
            const existing = lookup.matches[0];
            setBatchId(existing.batchId);
            setStartPending(true);
            setCreateUncertain(false);
            msg += `\nRaya already has batch ${existing.batchId} with this name. Use Retry start — do not create it again.`;
            try {
              await recordBatchFn({
                data: {
                  batchId: existing.batchId, program, agentId, agentName, batchName,
                  campaignDay, campaignDate, campaignType, language: regionInfo.language,
                  cityCampaign: regionInfo.city, region: launchRegion,
                  inputRows: source === "pick" ? [] : buildContacts(),
                },
              });
            } catch (recordError) { recordFailed(recordError); }
          } else if (!lookup.complete || lookup.matches.length > 1) {
            setCreateUncertain(true);
            msg += "\nThe create result could not be verified uniquely. Rename the batch or verify it in Raya before retrying.";
          }
        } catch (lookupError) {
          setCreateUncertain(true);
          msg += `\nCould not check whether Raya created the batch (${lookupError instanceof Error ? lookupError.message : "lookup failed"}). Rename it or verify in Raya before retrying.`;
        }
      }
      setLaunchError(msg);
      toast.error(msg.split("\n")[0]);
      appendLaunchLog({
        date: new Date().toISOString(),
        program,
        file: file?.name ?? batchName,
        rows: source === "cohort" ? cohortContacts.length : (report?.valid ?? 0),
        status: "failed",
      });
    } finally {
      setLaunching(false);
    }
  };


  const stopCampaign = async () => {
    if (!batchId || stopping) return;
    setStopping(true);
    try {
      await stopBatchFn({ data: { batchId } });
      setStopped(true);
      toast.success("Campaign stopped");
      refreshUsage();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Stop failed");
    } finally {
      setStopping(false);
    }
  };

  // A one-day schedule for today whose start has passed: move only the start, keep the chosen end.
  const checkPassedStart = (): boolean => {
    const moved = movePassedStart(schedule);
    if (moved === schedule) {
      if (windowEnded) setScheduleNote(null);
      return true;
    }
    if (moved) {
      setSchedule(moved);
      setScheduleNote(`Start time moved to ${moved.startTime} because the old one had passed. Calls still end at ${moved.endTime}.`);
    } else {
      setScheduleNote(WINDOW_ENDED);
    }
    return false;
  };
  useEffect(() => {
    if (step === 5 || step === 6) checkPassedStart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, schedule]);

  return (
    <div className="space-y-6">
      <Stepper step={step} />

      {step === 0 && (
        <Panel title="Step 1 · Program" description="Pick which program this batch belongs to">
          <div className="grid gap-3 sm:grid-cols-2 max-w-xl">
            {(["kkb", "dkb"] as ProgramId[]).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={program === p}
                onClick={() => { setProgram(p); setProgramId(p); }}
                className={cn(
                  "rounded-xl border-2 p-5 text-left transition-colors",
                  program === p ? "border-brand bg-brand-soft" : "border-border bg-card hover:bg-muted/40",
                )}
              >
                <div className="text-lg font-semibold">{registry[p].label}</div>
                <div className="text-xs text-muted-foreground mt-1">{registry[p].subtitle}</div>
              </button>
            ))}
          </div>
        </Panel>
      )}

      {step === 1 && (
        <Panel title="Step 2 · Agent" description={`Choose which saved ${program.toUpperCase()} agent will place the calls`}>
          {agentsQuery.isLoading && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading agents…</div>
          )}
          {agentsQuery.error && (
            <div className="rounded-md bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-400">
              {(agentsQuery.error as Error).message}
            </div>
          )}
          {agentsQuery.data && launchAgents.length === 0 && (
            <div className="rounded-md border border-dashed px-4 py-6 text-sm text-muted-foreground">
              No agents saved for {program.toUpperCase()}.{" "}
              <Link to="/settings" className="text-brand underline">Add one in the Agents section</Link>.
            </div>
          )}
          {agentsQuery.data && launchAgents.length > 0 && (
            <div className="space-y-2 max-w-xl">
              <Label>Raya agent</Label>
              <Select
                value={agentId}
                onValueChange={(v) => {
                  setAgentId(v);
                  setAgentName(launchAgents.find((a) => a.agent_id === v)?.name ?? "");
                }}
              >
                <SelectTrigger><SelectValue placeholder="Select an agent" /></SelectTrigger>
                <SelectContent>
                  {launchAgents.map((a) => (
                    <SelectItem key={a.id} value={a.agent_id}>
                      <div className="flex flex-col">
                        <span>{a.name} — <span className="font-mono text-[10px] opacity-60">{a.agent_id}</span></span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Manage agents in the <Link to="/settings" className="text-brand underline">Agents</Link> section.
              </p>
            </div>
          )}
        </Panel>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 max-w-3xl">
            {([
              { id: "upload", icon: Upload, title: "Bulk upload", desc: "Dial a CSV of contacts you provide." },
              { id: "pick", icon: Layers, title: "Pick from master", desc: "Auto-build from the campaign-manager master record." },
            ] as const).map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={source === o.id}
                onClick={() => setSource(o.id)}
                className={cn(
                  "rounded-xl border-2 p-4 text-left transition-colors flex items-start gap-3",
                  source === o.id ? "border-brand bg-brand-soft" : "border-border bg-card hover:bg-muted/40",
                )}
              >
                <span className="mt-0.5 text-brand"><o.icon className="h-5 w-5" /></span>
                <span>
                  <span className="block text-sm font-semibold">{o.title}</span>
                  <span className="block text-xs text-muted-foreground mt-0.5">{o.desc}</span>
                </span>
              </button>
            ))}
          </div>
          {source === "upload" ? (
            <UploadStep
              file={file}
              parsed={parsed}
              report={report}
              validating={validating}
              region={region}
              setRegion={setRegion}
              proceedInvalid={proceedInvalid}
              setProceedInvalid={setProceedInvalid}
              onFile={onFile}
              onReset={() => { fileValidationRef.current++; setValidating(false); setFile(null); setParsed(null); setReport(null); setProceedInvalid(false); }}
            />
          ) : source === "pick" ? (
            <PickDataStep
              program={program}
              confidenceMin={pickConfidenceMin}
              setConfidenceMin={(v) => { setPickConfidenceMin(v); setPickCount(0); }}
              maxCampaigns={pickMaxCampaigns}
              setMaxCampaigns={(v) => { setPickMaxCampaigns(v); setPickCount(0); }}
              cooldownDays={pickCooldownDays}
              setCooldownDays={(v) => { setPickCooldownDays(v); setPickCount(0); }}
              regionFilter={pickRegion}
              setRegionFilter={(v) => { setPickRegion(v); setPickCount(0); }}
              onResolved={setPickCount}
            />
          ) : (
            <CohortStep
              intent={cohortIntent}
              setIntent={setCohortIntent}
              profileStatuses={profileStatuses}
              setProfileStatuses={setProfileStatuses}
              confidenceBand={confidenceBand}
              setConfidenceBand={setConfidenceBand}
              loading={seekersLoading}
              error={seekersError}
              onRetry={() => { setSeekers(null); setSeekersError(null); }}
              count={cohortContacts.length}
            />
          )}
        </div>
      )}

      {step === 3 && (
        <Panel title="Step 4 · Schedule" description="Days, time window, and timezone for the call window">
          <div className="max-w-xl"><ScheduleEditor value={schedule} onChange={setSchedule} /></div>
        </Panel>
      )}

      {step === 4 && (
        <Panel title="Step 5 · Concurrency & retries" description="How aggressively Raya should dial">
          <div className="mb-4 max-w-2xl rounded-md border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-sm text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              Raya rate limit: <strong>1 call per 20 seconds</strong> by default. Keep concurrency low or launches will be throttled (HTTP 429).
            </div>
          </div>
          <div className={cn(
            "mb-4 max-w-2xl rounded-md border px-3 py-2 text-sm flex items-start gap-2",
            usageUnknown || available === 0
              ? "border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-400"
              : available !== null && available <= 5
                ? "border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                : "border-brand/20 bg-brand-soft text-brand",
          )}>
            <Gauge className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              <strong>{usage.isLoading ? "…" : available ?? "Unknown"}</strong> of {cap} concurrency available right now (account-wide, shared by KKB + DKB).
              {usageUnknown && (
                <div className="mt-1 flex flex-wrap items-center gap-2 font-medium">
                  <span>Launching is blocked until concurrency usage is loaded and complete.</span>
                  <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={usage.isFetching} onClick={() => void usage.refetch()}>
                  <RefreshCw className={cn("h-4 w-4", usage.isFetching && "animate-spin")} /> Refresh concurrency
                </Button>
                </div>
              )}
              {usage.data?.batches?.length ? (
                <span className="ml-1 opacity-80">In use by {usage.data.batches.length} batch{usage.data.batches.length === 1 ? "" : "es"}.</span>
              ) : null}
              {typeof available === "number" && concurrency > available && (
                <div className="mt-1 font-medium">Reduce concurrency to {available} or stop a running batch to proceed.</div>
              )}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3 max-w-2xl">
            <NumberField
              label="Concurrency"
              value={concurrency}
              onChange={setConcurrency}
              min={1}
              max={Math.max(1, Math.min(SERVER_LINE_CAP, typeof available === "number" ? available : SERVER_LINE_CAP))}
            />
            <NumberField label="Max retries" value={maxRetries} onChange={setMaxRetries} min={0} max={10} />
            <NumberField label="Retry after (hrs)" value={retryAfterHrs} onChange={setRetryAfterHrs} min={1} max={168} />
          </div>
          <div className="mt-4 max-w-2xl">
            <Label className="text-xs">Contacts to call (status)</Label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {(["Pending", "Unanswered", "Failed"] as const).map((s) => {
                const active = selectedStatuses.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedStatuses((prev) => {
                        const next = prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s];
                        return next.length === 0 ? ["Pending"] : next;
                      });
                    }}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium transition-colors flex items-center gap-1.5",
                      active
                        ? "border-brand bg-brand text-brand-foreground hover:bg-brand/90"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/40",
                    )}
                  >
                    {active && <Check className="h-3 w-3" />}
                    {s}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Pending = new / not-yet-called contacts. Add Unanswered or Failed to also re-call those from a previous run.
            </p>
          </div>

        </Panel>
      )}

      {step === 5 && (
        <Panel title="Step 6 · Review" description="Confirm everything before sending to Raya">
          <div className="grid gap-3 sm:grid-cols-2 text-sm max-w-3xl">
            <Field label="Program" value={config.label} />
            <Field label="Agent" value={agentName || agentId} mono />
            <Field label="Agent id" value={agentId} mono />
            <Field label="Batch name" value={batchName} />
            <Field label="Audience" value={source === "cohort" ? "Cohort · My Blue Dots" : source === "pick" ? "Master record · Pick" : "Bulk upload"} />
            {source === "cohort" ? (
              <>
                <Field label="Cohort intent" value={cohortIntent === "drive" ? "Drive Applications" : "Fill Missing Information"} />
                <Field label="Cohort filter" value={cohortIntent === "drive" ? profileStatuses.join(", ") : `Confidence ${confidenceBand}`} />
              </>
            ) : source === "upload" ? (
              <Field label="File" value={file?.name ?? "—"} />
            ) : null}
            <Field label="Region" value={launchRegion} />
            <Field label="Language" value={regionInfo.language || "—"} />
            <Field label="City campaign" value={regionInfo.city || "—"} />
            <Field label="Campaign day" value={campaignDay} />
            <Field label="Campaign date" value={campaignDate} />
            <Field label="Campaign type" value={campaignType} />
            <Field label="Contacts" value={source === "cohort" ? String(cohortContacts.length) : source === "pick" ? String(pickCount) : `${uploadRows.length} of ${report?.total ?? 0}`} />
            {source === "upload" && <Field label="Will skip" value={String((report?.invalid ?? 0) + (report?.valid ?? 0) - uploadRows.length)} />}
            <Field label="Days" value={dayLabels(schedule.days)} />
            <Field label="Time window" value={`${schedule.startTime}–${schedule.endTime}`} />
            <Field label="Timezone" value={schedule.timezone} />
            <Field label="Concurrency" value={String(concurrency)} />
            <Field label="Max retries" value={String(maxRetries)} />
            <Field label="Retry after" value={`${retryAfterHrs} hrs`} />
            <Field label="Statuses to call" value={selectedStatuses.join(", ")} />

          </div>
          {scheduleNote && (
            <p className="mt-3 max-w-3xl text-xs text-amber-700 dark:text-amber-400">{scheduleNote}</p>
          )}
          {source === "upload" && (report?.calledBeforeCount ?? 0) > 0 && (
            <div className="mt-4 max-w-3xl rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                {report!.calledBeforeCount} {report!.calledBeforeCount === 1 ? "person was" : "people were"} called in the last 7 days
              </div>
              <label className="mt-2 flex items-center gap-2 text-xs">
                <Checkbox checked={leaveOutRepeats} onCheckedChange={(v) => setLeaveOutRepeats(v === true)} />
                Leave them out
              </label>
            </div>
          )}
          {source === "upload" && report?.calledBeforeError && (
            <p className="mt-3 max-w-3xl text-xs text-amber-700 dark:text-amber-400">Could not check earlier calls: {report.calledBeforeError}</p>
          )}
          {wrongLanguage && (
            <p className="mt-3 max-w-3xl text-sm text-red-700 dark:text-red-400">This bot speaks {botLang}; the audience is {audienceRegion}. Pick a matching bot or audience.</p>
          )}
          {regionUnknownForPick && (
            <p className="mt-3 max-w-3xl text-xs text-amber-700 dark:text-amber-400">All regions picked: check that every person speaks {botLang}.</p>
          )}
          <div className="mt-6 grid gap-4 sm:grid-cols-3 max-w-3xl">
            <div>
              <Label htmlFor="bn" className="text-xs">Edit batch name</Label>
              <Input id="bn" value={batchName} onChange={(e) => { setBatchName(e.target.value); setCreateUncertain(false); }} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="cday" className="text-xs">Campaign day</Label>
              <Input id="cday" value={campaignDay} onChange={(e) => setCampaignDay(e.target.value)} placeholder="Day 1" className="mt-1" />
            </div>
            <div>
              <Label htmlFor="cdate" className="text-xs">Campaign date</Label>
              <Input id="cdate" type="date" value={campaignDate} onChange={(e) => setCampaignDate(e.target.value)} className="mt-1" />
            </div>
          </div>
        </Panel>
      )}

      {step === 6 && (
        <Panel title="Step 7 · Launch" description="Create the batch in Raya and start the schedule">
          <div className="space-y-4 max-w-xl">
            {!requested && !batchId && !launching && (
              <div className="space-y-3">
                <Button
                  onClick={requestCampaign}
                  className="bg-brand text-brand-foreground hover:bg-brand/90 gap-1.5"
                  size="lg"
                  disabled={createUncertain || requesting || wrongLanguage || windowEnded}
                >
                  {requesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />} Request campaign
                </Button>
                {canDirectLaunch && (
                  <div className="space-y-1">
                    <Button onClick={() => setConfirmOpen(true)} variant="outline" className="gap-1.5" disabled={createUncertain || requesting || wrongLanguage || windowEnded}>
                      <Rocket className="h-4 w-4" /> Launch campaign
                    </Button>
                    <p className="text-xs text-muted-foreground">Launch now (skips the request queue)</p>
                  </div>
                )}
                {wrongLanguage && (
                  <p className="text-sm text-red-700 dark:text-red-400">This bot speaks {botLang}; the audience is {audienceRegion}. Pick a matching bot or audience.</p>
                )}
              </div>
            )}
            {requested && !batchId && (
              <div className="rounded-md bg-brand-soft text-brand px-3 py-2 text-sm flex items-center gap-2">
                <Check className="h-4 w-4" /> Request saved — an admin or district lead launches it
              </div>
            )}
            {launching && (
              <div className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Creating batch and starting schedule…</div>
            )}
            {batchId && (
              <div className="rounded-md bg-brand-soft text-brand px-3 py-2 text-sm flex items-center gap-2">
                <Check className="h-4 w-4" /> Batch created · <span className="font-mono">{batchId}</span>
              </div>
            )}
            {startPending && batchId && !launching && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  onClick={() => startCreatedBatch(batchId)}
                  className="bg-brand text-brand-foreground hover:bg-brand/90 gap-1.5"
                >
                  <Rocket className="h-4 w-4" /> Retry start
                </Button>
                <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={usage.isFetching} onClick={() => void usage.refetch()}>
                    <RefreshCw className={cn("h-4 w-4", usage.isFetching && "animate-spin")} /> Refresh concurrency
                  </Button>
              </div>
            )}
            {startStatus && (
              <div className="rounded-md bg-brand-soft text-brand px-3 py-2 text-sm flex items-center gap-2">
                <Check className="h-4 w-4" /> Status: {stopped ? "stopped" : startStatus}
              </div>
            )}
            {startStatus && batchId && !stopped && (
              <Button variant="outline" className="gap-1.5 text-red-700" disabled={stopping} onClick={() => setStopOpen(true)}>
                {stopping && <Loader2 className="h-4 w-4 animate-spin" />} Stop campaign
              </Button>
            )}
            <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Start these calls?</AlertDialogTitle>
                  <AlertDialogDescription asChild>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                      <dt className="text-muted-foreground">People</dt>
                      <dd>{(source === "cohort" ? cohortContacts.length : source === "pick" ? pickCount : uploadRows.length).toLocaleString("en-IN")}</dd>
                      <dt className="text-muted-foreground">Lines</dt><dd>{concurrency} of {cap}</dd>
                      <dt className="text-muted-foreground">Window</dt><dd>{dayLabels(schedule.days)}, {schedule.startTime} to {schedule.endTime} IST</dd>
                      <dt className="text-muted-foreground">Retries</dt><dd>{maxRetries}, {retryAfterHrs} hrs apart</dd>
                      <dt className="text-muted-foreground">Bot</dt><dd>{agentName || agentId}</dd>
                    </dl>
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void launch()}>Start calls</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <AlertDialog open={stopOpen} onOpenChange={setStopOpen}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Stop this campaign?</AlertDialogTitle>
                  <AlertDialogDescription>Raya stops dialling batch {batchId}. People not yet called stay uncalled.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep calling</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void stopCampaign()}>Stop campaign</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            {launchError && (
              <div role="alert" className="rounded-md bg-red-500/15 text-red-700 dark:text-red-400 px-3 py-2 text-sm flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <div className="whitespace-pre-line">{launchError}</div>
              </div>
            )}
            {recordWarning && (
              <div role="alert" className="rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 px-3 py-2 text-sm flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <div className="whitespace-pre-line">{recordWarning}</div>
              </div>
            )}
          </div>
        </Panel>
      )}

      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={back} disabled={step === 0 || launching}>
          <ChevronLeft className="mr-1 h-4 w-4" /> Back
        </Button>
        {step < STEPS.length - 1 ? (
          <Button onClick={next} disabled={!canNext} className="bg-brand text-brand-foreground hover:bg-brand/90">
            Next <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        ) : (
          <Button variant="outline" onClick={() => { fileValidationRef.current++; setStep(0); setBatchId(null); setStartStatus(null); setStartPending(false); setCreateUncertain(false); setValidating(false); setFile(null); setParsed(null); setReport(null); setRequested(false); setLaunchError(null); setRecordWarning(null); setSource("upload"); setStopped(false); setLeaveOutRepeats(true); setScheduleNote(null); nextDayFn({ data: { program } }).then((r) => setCampaignDay(r.next)).catch(() => {}); }}>
            Start over
          </Button>
        )}
      </div>
    </div>
  );
}

function Stepper({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto">
      {STEPS.map((label, i) => {
        const done = i < step;
        const active = i === step;
        return (
          <div key={label} className="flex items-center gap-2 shrink-0">
            <div className={cn(
              "h-7 w-7 rounded-full text-xs font-semibold flex items-center justify-center border-2",
              done ? "bg-brand border-brand text-brand-foreground" :
              active ? "border-brand text-brand" : "border-border text-muted-foreground",
            )}>
              {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </div>
            <span className={cn("text-xs whitespace-nowrap", active ? "font-medium text-foreground" : "text-muted-foreground")}>
              {label}
            </span>
            {i < STEPS.length - 1 && <div className="w-6 h-px bg-border" />}
          </div>
        );
      })}
    </div>
  );
}

function UploadStep({
  file, parsed, report, validating, region, setRegion, proceedInvalid, setProceedInvalid, onFile, onReset,
}: {
  file: File | null;
  parsed: ParsedCsv | null;
  report: ValidationReport | null;
  validating: boolean;
  region: string;
  setRegion: (r: string) => void;
  proceedInvalid: boolean;
  setProceedInvalid: (v: boolean) => void;
  onFile: (f: File) => void;
  onReset: () => void;
}) {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Panel title="Step 3 · Upload & validate" description="Drop a CSV — we validate before any Raya call is made">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) onFile(f); }}
        onClick={() => inputRef.current?.click()}
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed py-10 cursor-pointer transition-colors",
          drag ? "border-brand bg-brand-soft" : "border-border bg-muted/40",
        )}
      >
        <div className="h-10 w-10 rounded-full bg-brand-soft flex items-center justify-center text-brand">
          <Upload className="h-5 w-5" />
        </div>
        <p className="text-sm font-medium">Drop CSV here, or click to browse</p>
        <p className="text-xs text-muted-foreground">Required: contact_name, contact_phone. Optional: country_code (default 91).</p>
        <input ref={inputRef} type="file" accept=".csv" hidden onClick={(e) => { e.currentTarget.value = ""; }} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      </div>

      {file && (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border bg-card p-3 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" /> File
              </div>
              <div className="text-sm font-medium truncate" title={file.name}>{file.name}</div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-muted-foreground hover:text-red-600"
              onClick={(e) => { e.stopPropagation(); onReset(); if (inputRef.current) inputRef.current.value = ""; }}
              title="Remove file"
              aria-label="Remove file"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <InfoTile label="Rows" value={parsed?.rows.length.toLocaleString("en-IN") ?? "—"} />
          <div className="rounded-lg border bg-card p-3">
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1">Region from file name (check it)</div>
            <Select value={region} onValueChange={setRegion}>
              <SelectTrigger className="h-8" aria-label="Region"><SelectValue placeholder="Pick the region" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="GZB">GZB · Hindi · Ghaziabad</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {validating && (
        <div className="mt-4 flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Validating…</div>
      )}

      {report && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-brand-soft text-brand hover:bg-brand-soft">{report.valid} valid</Badge>
            <Badge variant="secondary">{report.total} total</Badge>
            {report.invalid > 0 && <Badge className="bg-red-500/15 text-red-700 dark:text-red-400 hover:bg-red-500/25">{report.invalid} problems</Badge>}
          </div>
          {report.missingCols.length > 0 && (
            <div className="rounded-md bg-red-500/15 text-red-700 dark:text-red-400 px-3 py-2 text-sm">
              Missing required column{report.missingCols.length === 1 ? "" : "s"}: <span className="font-mono">{report.missingCols.join(", ")}</span>
            </div>
          )}
          {report.problems.length > 0 && (
            <div className="rounded-md border max-h-56 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Row</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.problems.map((p, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-xs">{p.row}</TableCell>
                      <TableCell className="text-xs">{p.reason}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {report.invalid > 0 && report.missingCols.length === 0 && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={proceedInvalid} onChange={(e) => setProceedInvalid(e.target.checked)} />
              Proceed with {report.valid} valid rows only (skip {report.invalid} problem rows)
            </label>
          )}
        </div>
      )}

      {parsed && parsed.headers.length > 0 && (
        <div className="mt-5">
          <p className="text-xs text-muted-foreground mb-2">Preview · first 20 rows</p>
          <div className="max-h-72 overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>{parsed.headers.map((h, i) => <TableHead key={i} className="whitespace-nowrap text-xs">{h}</TableHead>)}</TableRow>
              </TableHeader>
              <TableBody>
                {parsed.rows.slice(0, 20).map((r, i) => (
                  <TableRow key={i}>{r.map((c, j) => <TableCell key={j} className="text-xs whitespace-nowrap">{c}</TableCell>)}</TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </Panel>
  );
}

function NumberField({ label, value, onChange, min, max }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input type="number" aria-label={label} min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value) || 0)} className="mt-1" />
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-md border bg-card px-3 py-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("text-sm mt-0.5 break-all", mono && "font-mono")}>{value || "—"}</div>
    </div>
  );
}

function InfoTile({ icon, label, value, hint }: { icon?: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground mb-1">
        {icon}{label}
      </div>
      <div className="text-sm font-medium truncate">{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function dayLabels(days: number[]) {
  return days.slice().sort().map((d) => DAY_NAMES[d]).join(", ") || "—";
}

function CohortStep({
  intent, setIntent, profileStatuses, setProfileStatuses, confidenceBand, setConfidenceBand, loading, error, onRetry, count,
}: {
  intent: CohortIntent;
  setIntent: (v: CohortIntent) => void;
  profileStatuses: string[];
  setProfileStatuses: (v: string[]) => void;
  confidenceBand: ConfidenceBand;
  setConfidenceBand: (v: ConfidenceBand) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  count: number;
}) {
  const STATUSES = ["New", "Active", "At Risk", "Inactive"];
  const BANDS: { id: ConfidenceBand; label: string }[] = [
    { id: "low", label: "Low (< 40)" },
    { id: "medium", label: "Medium (40–70)" },
    { id: "high", label: "High (> 70)" },
  ];
  const toggleStatus = (s: string) =>
    setProfileStatuses(profileStatuses.includes(s) ? profileStatuses.filter((x) => x !== s) : [...profileStatuses, s]);

  return (
    <Panel title="Step 3 · Create cohort" description="Build an audience from My Blue Dots">
      <div className="grid gap-3 sm:grid-cols-2 max-w-xl mb-5">
        {([
          { id: "drive", icon: Rocket, title: "Drive Applications", desc: "Call seekers to push them to apply." },
          { id: "fill", icon: FileText, title: "Fill Missing Information", desc: "Call seekers to complete their profile." },
        ] as const).map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={intent === o.id}
            onClick={() => setIntent(o.id)}
            className={cn(
              "rounded-xl border-2 p-4 text-left transition-colors flex items-start gap-3",
              intent === o.id ? "border-brand bg-brand-soft" : "border-border bg-card hover:bg-muted/40",
            )}
          >
            <span className="mt-0.5 text-brand"><o.icon className="h-5 w-5" /></span>
            <span>
              <span className="flex items-center gap-2 text-sm font-semibold">
                {o.title}
                {o.id === "fill" && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">Mock</span>}
              </span>
              <span className="block text-xs text-muted-foreground mt-0.5">{o.desc}</span>
            </span>
          </button>
        ))}
      </div>

      {intent === "drive" ? (
        <div className="max-w-xl">
          <Label className="text-xs">Profile status · select one or more</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {STATUSES.map((s) => {
              const on = profileStatuses.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleStatus(s)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors flex items-center gap-1.5",
                    on ? "border-brand bg-brand text-brand-foreground hover:bg-brand/90" : "border-border bg-card text-muted-foreground hover:bg-muted/40",
                  )}
                >
                  {on && <Check className="h-3 w-3" />}{s}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="max-w-xl">
          <div className="mb-3 rounded-md border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            Confidence score isn't in the data yet — this is a mock using profile completeness as a stand-in until the field lands.
          </div>
          <Label className="text-xs">Confidence score · target a band</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {BANDS.map((b) => {
              const on = confidenceBand === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setConfidenceBand(b.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors flex items-center gap-1.5",
                    on ? "border-brand bg-brand text-brand-foreground hover:bg-brand/90" : "border-border bg-card text-muted-foreground hover:bg-muted/40",
                  )}
                >
                  {on && <Check className="h-3 w-3" />}{b.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-5 flex items-baseline gap-2 border-t border-border pt-4">
        {loading ? (
          <span className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading My Blue Dots…</span>
        ) : error ? (
          <div role="alert" className="flex items-center gap-3 text-sm text-destructive"><span>My Blue Dots could not be loaded: {error}</span><Button size="sm" variant="outline" onClick={onRetry}>Retry</Button></div>
        ) : (
          <>
            <span className="text-2xl font-semibold tabular-nums">{count.toLocaleString("en-IN")}</span>
            <span className="text-sm text-muted-foreground">blue dots match — they'll be called</span>
          </>
        )}
      </div>
    </Panel>
  );
}

function PickDataStep({
  program, confidenceMin, setConfidenceMin, maxCampaigns, setMaxCampaigns,
  cooldownDays, setCooldownDays, regionFilter, setRegionFilter, onResolved,
}: {
  program: ProgramId;
  confidenceMin: number | null; setConfidenceMin: (v: number | null) => void;
  maxCampaigns: number | null; setMaxCampaigns: (v: number | null) => void;
  cooldownDays: number | null; setCooldownDays: (v: number | null) => void;
  regionFilter: string; setRegionFilter: (v: string) => void;
  onResolved: (count: number) => void;
}) {
  const previewFn = useServerFn(previewMasterCohort);

  const filters: MasterFilters = useMemo(() => ({
    program: program as "kkb" | "dkb",
    confidenceMin, maxCampaigns, cooldownDays,
    region: regionFilter || null,
  }), [program, confidenceMin, maxCampaigns, cooldownDays, regionFilter]);

  const previewQuery = useQuery({
    queryKey: ["master-cohort-preview", filters],
    queryFn: () => previewFn({ data: filters }),
    staleTime: 15_000,
  });
  const preview = previewQuery.data;

  useEffect(() => {
    if (previewQuery.isError || preview?.available === false) onResolved(0);
  }, [previewQuery.isError, preview?.available, onResolved]);

  if (preview && preview.available === false) {
    return (
      <Panel title="Pick from master" description="Campaign-manager master record">
        <p className="text-sm text-muted-foreground">Master record source isn't configured yet (NEW_SUPABASE_* secrets missing).</p>
      </Panel>
    );
  }

  const numInput = (v: number | null, set: (n: number | null) => void, placeholder: string, label: string) => (
    <Input
      type="number" min={0} value={v ?? ""} placeholder={placeholder} aria-label={label}
      onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))}
    />
  );

  return (
    <Panel title="Pick from master" description="Filter the campaign-manager master record into an audience">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 max-w-4xl">
        <div>
          <Label htmlFor="master-region" className="text-xs">Region</Label>
          <Select value={regionFilter || "__all"} onValueChange={(v) => setRegionFilter(v === "__all" ? "" : v)}>
            <SelectTrigger id="master-region" className="mt-1"><SelectValue placeholder="All regions" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all">All regions</SelectItem>
              {(preview?.regions ?? []).filter((region) => !hasHubliLaunchMarker(region)).map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Confidence threshold (0–10)</Label>
          <div className="mt-1">
            <Input
              type="number" min={0} max={10} step={0.5} aria-label="Confidence threshold (0–10)"
              disabled={preview ? !preview.confidenceAvailable : true}
              value={confidenceMin ?? ""} placeholder="e.g. 6"
              onChange={(e) => setConfidenceMin(e.target.value === "" ? null : Number(e.target.value))}
            />
          </div>
          {preview && !preview.confidenceAvailable && (
            <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
              Confidence score not populated yet — filter will activate once the master table is scored.
            </p>
          )}
        </div>
        <div>
          <Label className="text-xs">Max campaigns already run</Label>
          <div className="mt-1">{numInput(maxCampaigns, setMaxCampaigns, "e.g. 3", "Max campaigns already run")}</div>
        </div>
        <div>
          <Label className="text-xs">Cooldown days since last call</Label>
          <div className="mt-1">{numInput(cooldownDays, setCooldownDays, "e.g. 14", "Cooldown days since last call")}</div>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <span className="text-sm font-medium">
          {previewQuery.isLoading ? (
            <span className="inline-flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Counting…</span>
          ) : previewQuery.isError ? (
            <span role="alert" className="text-destructive">Couldn't count this audience.</span>
          ) : (
            <><strong>{preview?.total ?? 0}</strong> people match — they'll be called</>
          )}
        </span>
        {previewQuery.isError && <Button size="sm" variant="outline" onClick={() => void previewQuery.refetch()}>Retry</Button>}
        <Button
          size="sm"
          className="bg-brand text-brand-foreground hover:bg-brand/90"
          disabled={previewQuery.isFetching || previewQuery.isError || !preview || preview.total === 0}
          onClick={() => {
            onResolved(preview?.total ?? 0);
            toast.success(`Audience locked in · ${preview?.total ?? 0} people`);
          }}
        >
          <Check className="h-4 w-4 mr-1" />
          Use this audience
        </Button>
      </div>

      {!previewQuery.isError && (preview?.sample?.length ?? 0) > 0 && (
        <div className="mt-4 max-h-72 overflow-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Phone number</TableHead>
                <TableHead>Region</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Confidence</TableHead>
                <TableHead>Campaigns</TableHead>
                <TableHead>Last call</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview!.sample.map((p, i) => (
                <TableRow key={i}>
                  <TableCell className="font-mono text-xs">{p.phone_masked}</TableCell>
                  <TableCell>{p.region || "—"}</TableCell>
                  <TableCell>{p.status || "—"}</TableCell>
                  <TableCell>{p.category || "—"}</TableCell>
                  <TableCell>{p.confidence ?? "—"}</TableCell>
                  <TableCell>{p.total_campaigns}</TableCell>
                  <TableCell className="text-xs">{p.last_call_date || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Panel>
  );
}
