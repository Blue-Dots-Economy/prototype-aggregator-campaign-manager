import { createHash } from "node:crypto";
import { addDays, daysBetween } from "./status";

export const HOLDOUT_EPOCH = "2026-11-18";

export function cycleStart(day: string): string {
  const elapsed = daysBetween(HOLDOUT_EPOCH, day);
  const cycle = Math.floor(elapsed / 15) * 15;
  return addDays(HOLDOUT_EPOCH, cycle);
}

/** Matches ('x' || substr(md5(key || cycle), 1, 8))::bit(32)::bigint % 10 === 0. */
export function holdoutBucket(key: string, cycle: string): number {
  const hash = createHash("md5").update(key + cycle).digest("hex").slice(0, 8);
  return Number(BigInt(`0x${hash}`) % 10n);
}

export function heldOut(key: string, cycle: string): boolean {
  return holdoutBucket(key, cycle) === 0;
}
