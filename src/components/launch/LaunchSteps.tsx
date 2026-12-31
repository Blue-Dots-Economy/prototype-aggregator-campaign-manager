// Launch wizard pieces: the stepper, each audience step and the small read-only fields of the review step.
import { useState, useRef, useMemo, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import type { ProgramId } from "@/programs/registry";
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
  Loader2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { type CohortIntent, type ConfidenceBand } from "@/lib/cohort";
import { previewMasterCohort, type MasterFilters } from "@/lib/master-cohort.functions";
import { parseCsv } from "@/lib/launch-safety";
import { hasHubliLaunchMarker } from "@/lib/raya-launch-policy";

export const STEPS = [
  "Program",
  "Agent",
  "Audience",
  "Schedule",
  "Concurrency",
  "Review",
  "Launch",
] as const;

export interface ValidationReport {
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

export type ParsedCsv = ReturnType<typeof parseCsv>;

export function Stepper({ step }: { step: number }) {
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

export function UploadStep({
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

export function NumberField({ label, value, onChange, min, max }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input type="number" aria-label={label} min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value) || 0)} className="mt-1" />
    </div>
  );
}

export function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-md border bg-card px-3 py-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("text-sm mt-0.5 break-all", mono && "font-mono")}>{value || "—"}</div>
    </div>
  );
}

export function InfoTile({ icon, label, value, hint }: { icon?: React.ReactNode; label: string; value: string; hint?: string }) {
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
export function dayLabels(days: number[]) {
  return days.slice().sort().map((d) => DAY_NAMES[d]).join(", ") || "—";
}

export function CohortStep({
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
    <Panel title="Step 3 · Create cohort" description="Build an audience from People & Jobs">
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
          <span className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading People & Jobs…</span>
        ) : error ? (
          <div role="alert" className="flex items-center gap-3 text-sm text-destructive"><span>People & Jobs could not be loaded: {error}</span><Button size="sm" variant="outline" onClick={onRetry}>Retry</Button></div>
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

export function PickDataStep({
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
