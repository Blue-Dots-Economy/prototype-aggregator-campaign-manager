// Pure maths behind My Blue Dots: comparison window and which rows show.
import type { ArmCounts } from "@/lib/district-extras.model";
type View = "provider" | "seeker";

const DAY = 86_400_000;

/** [from, to) moved back by whole days (open or future `to` = now), so a part-day period compares with the same hours, not with a late slice of the day before. None for All time or spans over 366 days. */
export function previousWindow(from: string | null, to: string | null, now: number): { from: string; to: string; days: number } | null {
  if (!from) return null;
  const start = Date.parse(from), end = to ? Math.min(Date.parse(to), now) : now;
  const span = end - start;
  if (!Number.isFinite(span) || span <= 0 || span > 366 * DAY) return null;
  const days = Math.max(1, Math.ceil(span / DAY - 1e-9));
  return { from: new Date(start - days * DAY).toISOString(), to: new Date(end - days * DAY).toISOString(), days };
}

/** "+12 vs previous 15 days"; "No change …" at 0. */
export function deltaText(cur: number, prev: number, days: number): string {
  const d = cur - prev;
  const window = days === 1 ? "the day before" : `the ${days} days before`;
  return d === 0 ? `Same as ${window}` : `${Math.abs(d).toLocaleString("en-IN")} ${d > 0 ? "more" : "fewer"} than ${window}`;
}

/** Whether an arm has anything to count on one side of the page. */
export const hasCounts = (c: ArmCounts | undefined, view: View, windowed: boolean) => !!c && (view === "provider" ? (windowed ? c.employers.joined + c.posts.periodLive > 0 : c.employers.joined + c.posts.live + c.posts.draft > 0) : (windowed ? c.seekers.signedUp > 0 : c.seekers.signedUp + c.seekers.live > 0));
/** Whether a table row shows on one side. Counts still loading keep their row; for all time every listed organisation and coordinator shows under Job seekers (`strict` rows, QR codes and "No coordinator", never do that). */
export const rowShows = (c: ArmCounts | undefined, view: View, windowed: boolean, strict = false) => strict ? hasCounts(c, view, windowed) : !c || (view === "seeker" && !windowed) || hasCounts(c, view, windowed);
/** A login name that is really a record id (UUID, or a long run without spaces that has digits). */
export const looksLikeId = (s: string) => /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(s) || /^(?=.*\d)[\w-]{16,}$/.test(s);
