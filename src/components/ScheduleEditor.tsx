import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface ScheduleState {
  timezone: string;
  startTime: string;
  endTime: string;
  days: number[]; // 1=Mon … 7=Sun
}

export const defaultSchedule: ScheduleState = {
  timezone: "Asia/Kolkata",
  startTime: "09:00",
  endTime: "18:00",
  days: [1, 2, 3, 4, 5],
};

// Start at least 15 min out, on a quarter hour, ending 21:00 IST.
// If that start is after 18:00 IST, use the next day 10:00-13:00 instead.
export function makeDefaultSchedule(now: Date = new Date()): ScheduleState {
  const tz = "Asia/Kolkata";
  const IST_MS = 330 * 60_000;
  const local = new Date(now.getTime() + IST_MS); // read UTC fields as IST wall clock
  const weekday = (d: Date) => ((d.getUTCDay() + 6) % 7) + 1; // 1=Mon … 7=Sun
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes() + (local.getUTCSeconds() > 0 ? 1 : 0);
  const startMin = Math.ceil((minutes + 15) / 15) * 15;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (startMin > 18 * 60) {
    const next = new Date(local.getTime() + 86_400_000);
    return { timezone: tz, startTime: "10:00", endTime: "13:00", days: [weekday(next)] };
  }
  return {
    timezone: tz,
    startTime: `${pad(Math.floor(startMin / 60))}:${pad(startMin % 60)}`,
    endTime: "21:00",
    days: [weekday(local)],
  };
}

/** True when a one-day schedule for today (IST) starts at or before now: Raya would wait a week. */
export function scheduleStartPassed(s: ScheduleState, now: Date = new Date()): boolean {
  if (s.days.length !== 1) return false;
  const local = new Date(now.getTime() + 330 * 60_000);
  const today = ((local.getUTCDay() + 6) % 7) + 1;
  if (s.days[0] !== today) return false;
  const pad = (n: number) => String(n).padStart(2, "0");
  return s.startTime <= `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}

/** A passed start moves to the next quarter hour at least 15 min out, keeping the chosen end and days.
 *  Returns the schedule unchanged when the start has not passed, or null when today's window has no room. */
export function movePassedStart(s: ScheduleState, now: Date = new Date()): ScheduleState | null {
  if (!scheduleStartPassed(s, now)) return s;
  const local = new Date(now.getTime() + 330 * 60_000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes() + (local.getUTCSeconds() > 0 ? 1 : 0);
  const startMin = Math.ceil((minutes + 15) / 15) * 15;
  const pad = (n: number) => String(n).padStart(2, "0");
  const start = `${pad(Math.floor(startMin / 60))}:${pad(startMin % 60)}`;
  if (startMin >= 24 * 60 || start >= s.endTime) return null;
  return { ...s, startTime: start };
}

/** IST date (YYYY-MM-DD) of the first calling day: today while its window is still open, else the next picked weekday. */
export function firstCallDate(s: ScheduleState, now: Date = new Date()): string {
  const local = new Date(now.getTime() + 330 * 60_000);
  for (let i = 0; i <= 7; i++) {
    const day = new Date(local.getTime() + i * 86_400_000);
    if (!s.days.includes(((day.getUTCDay() + 6) % 7) + 1)) continue;
    if (i === 0 && local.toISOString().slice(11, 16) >= s.endTime) continue;
    return day.toISOString().slice(0, 10);
  }
  return local.toISOString().slice(0, 10);
}

const DAYS: { v: number; label: string }[] = [
  { v: 1, label: "Mon" },
  { v: 2, label: "Tue" },
  { v: 3, label: "Wed" },
  { v: 4, label: "Thu" },
  { v: 5, label: "Fri" },
  { v: 6, label: "Sat" },
  { v: 7, label: "Sun" },
];

export function ScheduleEditor({
  value,
  onChange,
}: {
  value: ScheduleState;
  onChange: (next: ScheduleState) => void;
}) {
  const toggleDay = (d: number) => {
    const has = value.days.includes(d);
    const days = has ? value.days.filter((x) => x !== d) : [...value.days, d].sort();
    onChange({ ...value, days });
  };

  const timeInvalid = value.startTime >= value.endTime;
  const noDays = value.days.length === 0;

  return (
    <div className="space-y-3">
      <div>
        <Label className="text-xs">Days of week</Label>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {DAYS.map((d) => {
            const on = value.days.includes(d.v);
            return (
              <button
                key={d.v}
                type="button"
                aria-pressed={on}
                onClick={() => toggleDay(d.v)}
                className={cn(
                  "h-11 min-w-11 px-2 rounded-md text-xs font-medium border transition-colors sm:h-8 sm:min-w-10",
                  on
                    ? "bg-brand text-brand-foreground border-brand"
                    : "bg-card text-foreground border-border hover:bg-muted",
                )}
              >
                {d.label}
              </button>
            );
          })}
        </div>
        {noDays && <p className="text-[11px] text-destructive mt-1">Pick at least one day.</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="start" className="text-xs">Start time</Label>
          <Input
            id="start"
            type="time"
            value={value.startTime}
            onChange={(e) => onChange({ ...value, startTime: e.target.value })}
            className="mt-1"
          />
        </div>
        <div>
          <Label htmlFor="end" className="text-xs">End time</Label>
          <Input
            id="end"
            type="time"
            value={value.endTime}
            onChange={(e) => onChange({ ...value, endTime: e.target.value })}
            className="mt-1"
          />
        </div>
      </div>
      {timeInvalid && (
        <p className="text-[11px] text-destructive">End time must be after start time.</p>
      )}

      <div>
        <Label htmlFor="tz" className="text-xs">Timezone (IANA)</Label>
        <Input
          id="tz"
          value={value.timezone}
          // Read-only: passed-start checks, defaults and the confirm summary all assume IST.
          readOnly
          className="mt-1"
          placeholder="Asia/Kolkata"
        />
      </div>
    </div>
  );
}
