import { HUBLI_LAUNCH_MESSAGE } from "@/lib/raya-launch-policy";
import { cityLabel, isScheduledCity, weekdayIst } from "./model";
import { isCallable } from "./status";

export interface ApprovablePlan {
  status: string;
  day: string;
  builtAt: string | null;
  completedAt: string | null;
}

export type ApprovalDecision = { ok: true } | { ok: false; message: string };

export function scheduledCityRefusal(city: string): string | null {
  return isScheduledCity(city) ? null : HUBLI_LAUNCH_MESSAGE;
}

export function approvalDeadline(day: string): Date {
  return new Date(`${day}T20:00:00+05:30`);
}

/** Pure approval gate shared by the no-write preview and the real claim. */
export function approvable(plan: ApprovablePlan, now = new Date()): ApprovalDecision {
  if (plan.status === "approved" || plan.status === "approving") {
    return { ok: false, message: "This plan is already approved." };
  }
  if (plan.status === "rejected") return { ok: false, message: "This plan has been rejected." };
  if (plan.status === "expired") return { ok: false, message: "This plan has expired." };
  if (plan.status !== "draft") return { ok: false, message: "This plan cannot be approved." };
  if (!plan.builtAt || !plan.completedAt) return { ok: false, message: "This plan has not finished building." };
  if (now.getTime() >= approvalDeadline(plan.day).getTime()) {
    return { ok: false, message: "The 20:00 IST approval deadline for this plan has passed." };
  }
  return { ok: true };
}

export function approvalConfirmation(city: string, day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const shortDay = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC", day: "numeric", month: "short",
  }).format(date);
  return `${cityLabel(city)} ${shortDay}`;
}

export function confirmationError(expected: string, typed: string): string | null {
  return typed.trim() === expected ? null : `Type "${expected}" to approve.`;
}

export function buildIsStale(shownBuiltAt: string, currentBuiltAt: string | null): boolean {
  return !currentBuiltAt || shownBuiltAt !== currentBuiltAt;
}

export interface ApprovalTiming {
  startNow: boolean;
  startTime: string;
  endTime: "21:00";
  weekday: number;
  share: number;
}

function istTime(now: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(now);
}

/** Before 17:00 IST lists use the 17:00 schedule; afterwards they start immediately. */
export function approvalTiming(day: string, now = new Date()): ApprovalTiming {
  const start = Date.parse(`${day}T17:00:00+05:30`);
  const end = Date.parse(`${day}T21:00:00+05:30`);
  // Within two minutes of 17:00, starting now avoids submitting a schedule already at its boundary.
  const startNow = now.getTime() >= start - 2 * 60 * 1000;
  const share = Math.max(0, Math.min(1, (end - now.getTime()) / (4 * 60 * 60 * 1000)));
  return {
    startNow,
    startTime: startNow ? istTime(now) : "17:00",
    endTime: "21:00",
    weekday: weekdayIst(day),
    share,
  };
}

export interface ContactRecheck {
  key: string | null;
  duplicate: boolean;
  day: string;
  status?: { status: string; nextDue: string | null; lastDay: string | null };
  calledToday: boolean;
  activeCampaign: boolean;
  doNotCall: boolean;
}

export type ContactExclusion = "invalid" | "duplicate" | "not_callable" | "callback_not_due"
  | "called_today" | "active_campaign" | "do_not_call" | null;

/** First-match-wins safety decision; the server supplies only normalized keys and current flags. */
export function contactExclusion(input: ContactRecheck): ContactExclusion {
  if (!input.key) return "invalid";
  if (input.duplicate) return "duplicate";
  if (input.doNotCall) return "do_not_call";
  if (input.status && !isCallable(input.status.status)) return "not_callable";
  if (input.status?.status === "callback" && input.status.nextDue !== null && input.status.nextDue > input.day) return "callback_not_due";
  if (input.calledToday || input.status?.lastDay === input.day) return "called_today";
  if (input.activeCampaign) return "active_campaign";
  return null;
}

/** Late approval retains the build-order prefix and never exceeds the remaining-time share. */
export function cutForTime<T>(contacts: T[], share: number): { kept: T[]; trimmed: number } {
  const bounded = Math.max(0, Math.min(1, share));
  const count = Math.floor(contacts.length * bounded);
  return { kept: contacts.slice(0, count), trimmed: contacts.length - count };
}

export function allocateListLines(requested: number, free: number): { lines: number; remaining: number } {
  const available = Math.max(0, Math.floor(free));
  const lines = Math.min(Math.max(0, Math.floor(requested)), available);
  return { lines, remaining: available - lines };
}

/** A resolved Raya response can still refuse the start; treat that list as failed. */
export function startRefusal(started: Record<string, any>): string | null {
  const status = String(started?.status ?? started?.batch?.status ?? "").trim().toLowerCase();
  if (started?.ok === false || started?.success === false || ["error", "failed", "refused", "rejected"].includes(status)) {
    return String(started?.message ?? started?.error ?? "Raya refused to start the batch.");
  }
  return null;
}
