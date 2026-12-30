import type { Seeker } from "./my-blue-dots-live.model";

export type CohortIntent = "drive" | "fill";
export type ConfidenceBand = "low" | "medium" | "high";

export interface CohortContact {
  contact_name: string;
  contact_phone: string;
  country_code: string;
  [k: string]: string;
}

// Mock confidence until the real field exists: stand in with profile completeness.
export function mockConfidence(s: Seeker): number {
  return s.profileCompletion;
}
export function confidenceBandOf(score: number): ConfidenceBand {
  return score < 40 ? "low" : score <= 70 ? "medium" : "high";
}

export interface CohortOpts {
  intent: CohortIntent;
  profileStatuses?: string[];
  confidenceBand?: ConfidenceBand;
}

export function buildCohort(seekers: Seeker[], opts: CohortOpts): CohortContact[] {
  const withPhone = seekers.filter((s) => (s.phone ?? "").replace(/\D/g, "").length >= 10);
  let picked: Seeker[];
  if (opts.intent === "drive") {
    const set = new Set(opts.profileStatuses ?? []);
    picked = opts.profileStatuses === undefined ? withPhone : withPhone.filter((s) => set.has(s.status));
  } else {
    const band = opts.confidenceBand ?? "low";
    picked = withPhone.filter((s) => confidenceBandOf(mockConfidence(s)) === band);
  }
  // Same rule as validateContacts: one bad number makes Raya reject the whole batch,
  // and a phone shared by two profiles must be dialled once.
  const seen = new Set<string>();
  const out: CohortContact[] = [];
  for (const s of picked) {
    const phone = (s.phone ?? "").replace(/\D/g, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(phone) || seen.has(phone)) continue;
    seen.add(phone);
    out.push({
      contact_name: s.name || "Seeker",
      contact_phone: phone,
      country_code: "91",
      seeker_id: s.id,
      role: s.role,
      location: s.location,
    });
  }
  return out;
}
