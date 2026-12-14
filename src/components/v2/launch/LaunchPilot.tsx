// Pilot-only additions to the Campaign Launcher wizard. src/routes/launch.tsx renders these only when useExplain() is true.
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Loader2, Rocket, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { ScheduleState } from "@/components/ScheduleEditor";
import { rayaCreateBatch, rayaFindBatchByName, rayaStartBatch, rayaStopBatch, type RayaContact } from "@/lib/raya.functions";
import { recordLaunchedBatch } from "@/lib/launched-batches.functions";
import { BATCH_SIZES, IST_PRESETS, batchNames, formatIst, retryTimeline, splitIntoBatches, type CheckItem } from "@/lib/v2/launch-plan";
import { cn } from "@/lib/utils";

export function WindowPresets({ value, onChange }: { value: ScheduleState; onChange: (s: ScheduleState) => void }) {
  const current = IST_PRESETS.find((p) => p.start === value.startTime && p.end === value.endTime)?.id ?? "";
  return (
    <div className="mb-4 space-y-1.5">
      <p className="text-xs font-medium">Calling window (IST)</p>
      <ToggleGroup type="single" size="sm" variant="outline" value={current} aria-label="Calling window presets" className="flex-wrap justify-start"
        onValueChange={(id) => { const p = IST_PRESETS.find((x) => x.id === id); if (p) onChange({ ...value, timezone: "Asia/Kolkata", startTime: p.start, endTime: p.end }); }}>
        {IST_PRESETS.map((p) => <ToggleGroupItem key={p.id} value={p.id} className="text-xs">{p.label} {p.start} to {p.end}</ToggleGroupItem>)}
      </ToggleGroup>
      <p className="text-xs text-muted-foreground">Sets the times below. Days stay as picked.</p>
    </div>
  );
}

export function RetriesTimeline({ schedule, maxRetries, retryAfterHrs }: { schedule: ScheduleState; maxRetries: number; retryAfterHrs: number }) {
  const attempts = retryTimeline(schedule, maxRetries, retryAfterHrs, new Date());
  return (
    <div className="mt-4 max-w-2xl rounded-md border p-3">
      <p className="text-xs font-medium">When each attempt happens</p>
      {attempts.length === 0 ? <p className="mt-1 text-xs text-muted-foreground">No calling window in the next 14 days. Check the schedule.</p> : (
        <ol className="mt-2 space-y-1 text-xs tabular-nums">
          {attempts.map((a) => (
            <li key={a.attempt} className="flex gap-3"><span className="w-20 text-muted-foreground">Attempt {a.attempt}</span><span>{a.attempt === 1 ? "" : "about "}{formatIst(a.at)}</span></li>
          ))}
        </ol>
      )}
      <p className="mt-2 text-xs text-muted-foreground">Retries go to people who did not pick up, {retryAfterHrs} hrs after the last try. A retry that falls outside the window waits for the next one.</p>
    </div>
  );
}

export function BatchSizeChoice({ value, onChange, people, lines }: { value: number | null; onChange: (v: number | null) => void; people: number; lines: number }) {
  const count = value ? Math.ceil(people / value) : 1;
  return (
    <div className="mt-4 max-w-2xl space-y-1.5">
      <p className="text-xs font-medium">Batch size</p>
      <ToggleGroup type="single" size="sm" variant="outline" value={value ? String(value) : "all"} aria-label="Batch size" className="flex-wrap justify-start"
        onValueChange={(v) => { if (v) onChange(v === "all" ? null : Number(v)); }}>
        <ToggleGroupItem value="all" className="text-xs">All at once</ToggleGroupItem>
        {BATCH_SIZES.map((s) => <ToggleGroupItem key={s} value={String(s)} className="text-xs">{s}</ToggleGroupItem>)}
      </ToggleGroup>
      <p className="text-xs text-muted-foreground">
        {count > 1
          ? `${people.toLocaleString("en-IN")} people in ${count} batches, launched one after another in the same window. Raya counts every batch's lines, so this needs ${lines * count} free lines. Each batch can be stopped on its own.`
          : "One batch for everyone."}
      </p>
    </div>
  );
}

export function SafetyChecklist({ items }: { items: CheckItem[] }) {
  const ok = items.every((i) => i.ok);
  return (
    <section aria-label="Safety check" className={cn("mb-4 max-w-3xl rounded-md border p-3", ok ? "border-brand/30 bg-brand-soft" : "border-red-500/40 bg-red-500/10")}>
      <p className="text-sm font-medium">{ok ? "Safe to launch" : "Launch is blocked until every check passes"}</p>
      <ul className="mt-2 space-y-1.5">
        {items.map((i) => (
          <li key={i.id} className="flex items-start gap-2 text-sm">
            {i.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-label="Pass" /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-label="Fail" />}
            <span><span className="font-medium">{i.label}.</span> <span className="text-muted-foreground">{i.detail}</span></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Result = { name: string; batchId: string | null; state: "started" | "created" | "failed" | "stopped"; error?: string };

/** Creates and starts one Raya batch per chunk, in order, with the same schedule. Each start passes the server line check. */
export function SplitLaunch({ contacts, size, base, agentId, start, record, disabled, beforeLaunch, onUsageChange, onLock, onRunningChange }: {
  contacts: RayaContact[];
  size: number;
  base: string;
  agentId: string;
  start: { schedule: { timezone: string; start_time: string; end_time: string; days: number[] }; maxRetries: number; retryAfterHrs: number; concurrency: number; selectedStatuses: string[] };
  record: { program: "kkb" | "dkb"; agentName: string; campaignDay: string; campaignDate: string; campaignType: string; language: string; cityCampaign: string; region: string };
  disabled: boolean;
  /** Re-checks the start time; false stops the launch. */
  beforeLaunch: () => boolean;
  onUsageChange: () => void;
  /** Called once the first create is sent: the wizard locks Back and the request path. */
  onLock: () => void;
  onRunningChange: (running: boolean) => void;
}) {
  const createFn = useServerFn(rayaCreateBatch);
  const startFn = useServerFn(rayaStartBatch);
  const stopFn = useServerFn(rayaStopBatch);
  const recordFn = useServerFn(recordLaunchedBatch);
  const findFn = useServerFn(rayaFindBatchByName);
  const started = useRef(false);
  const chunks = splitIntoBatches(contacts, size);
  const names = batchNames(base, chunks.length);
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);

  const run = async () => {
    // A ref, not state: a double click must never start a second run.
    if (started.current || !beforeLaunch()) return;
    started.current = true;
    onLock();
    setRunning(true);
    onRunningChange(true);
    const out: Result[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const r: Result = { name: names[i], batchId: null, state: "failed" };
      out.push(r);
      try {
        let created: { ok: boolean; batchId: string | null; validation?: { message: string } };
        try {
          created = await createFn({ data: { agentId, batchName: names[i], contacts: chunks[i] } }) as typeof created;
        } catch (e) {
          // The create may have reached Raya before the error: look it up so Stop all can reach it.
          const msg = e instanceof Error ? e.message : "Create failed";
          const found = await findFn({ data: { agentId, batchName: names[i] } }).catch(() => null);
          if (found?.complete && found.matches.length === 1) {
            r.batchId = found.matches[0].batchId;
            r.state = "created";
            throw new Error(`${msg}\nRaya did create this batch; it was not started. Stop it below or start it in Raya.`);
          }
          throw new Error(`${msg}\nCould not confirm whether Raya created this batch. Check Raya for "${names[i]}" before doing anything else.`);
        }
        if (!created.ok || !created.batchId) throw new Error(created.validation?.message ?? "Raya did not create the batch.");
        r.batchId = created.batchId;
        r.state = "created";
        try {
          await recordFn({ data: { batchId: created.batchId, agentId, batchName: names[i], inputRows: chunks[i], ...record } });
        } catch (e) {
          console.error("recordLaunchedBatch failed", e);
          toast.warning(`${names[i]}: started without a launch record, so later repeat checks will miss these people.`);
        }
        await startFn({ data: { batchId: created.batchId, ...start } });
        r.state = "started";
      } catch (e) {
        r.error = e instanceof Error ? e.message : "Launch failed";
        setResults([...out]);
        toast.error(`${names[i]}: ${r.error.split("\n")[0]}. Later batches were not launched.`);
        break;
      }
      setResults([...out]);
    }
    onUsageChange();
    setRunning(false);
    onRunningChange(false);
  };

  const stopAll = async () => {
    const next = [...results];
    for (const r of next) {
      if (!r.batchId || r.state === "stopped" || r.state === "failed") continue;
      try { await stopFn({ data: { batchId: r.batchId } }); r.state = "stopped"; }
      catch (e) { toast.error(`${r.name}: ${e instanceof Error ? e.message : "Stop failed"}`); }
    }
    setResults(next);
    onUsageChange();
  };

  const live = results.some((r) => r.state === "started" || r.state === "created");
  return (
    <div className="space-y-3">
      {results.length === 0 && (
        <Button onClick={() => setConfirm(true)} variant="outline" className="gap-1.5" disabled={disabled || running}>
          <Rocket className="h-4 w-4" /> Launch {chunks.length} batches
        </Button>
      )}
      {running && <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Launching batch {results.length + 1} of {chunks.length}...</p>}
      {results.length > 0 && (
        <ol className="space-y-1 text-sm">
          {results.map((r) => (
            <li key={r.name} className="flex flex-wrap gap-x-2">
              <span className="font-medium">{r.name}</span>
              <span className="text-muted-foreground">{r.state === "started" ? "started" : r.state === "stopped" ? "stopped" : r.state === "created" ? "created, not started" : "failed"}</span>
              {r.batchId && <span className="font-mono text-xs">{r.batchId}</span>}
              {r.error && <span className="w-full whitespace-pre-line text-xs text-red-700 dark:text-red-400">{r.error}</span>}
            </li>
          ))}
          {!running && results.length < chunks.length && <li className="text-xs text-muted-foreground">{chunks.length - results.length} batches not launched. Check Raya before launching the rest by hand.</li>}
        </ol>
      )}
      {live && !running && <Button variant="outline" className="text-red-700" onClick={() => setConfirmStop(true)}>Stop all batches</Button>}
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start these calls?</AlertDialogTitle>
            <AlertDialogDescription>
              {contacts.length.toLocaleString("en-IN")} people in {chunks.length} batches of up to {size}, each on {start.concurrency} lines, {start.schedule.start_time} to {start.schedule.end_time} IST. Batches are launched one after another; if one fails, the rest are not launched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void run()}>Start calls</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmStop} onOpenChange={setConfirmStop}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop all batches?</AlertDialogTitle>
            <AlertDialogDescription>Raya stops dialling every batch launched here. People not yet called stay uncalled.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep calling</AlertDialogCancel>
            <AlertDialogAction onClick={() => void stopAll()}>Stop all</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
