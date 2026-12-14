// A bot's own outcome funnel: each step rated against the step before it, with its sample size.

export type Step = { label: string; n: number | null };
export type FunnelRow = Step & { base: number | null; rate: number | null; thin: boolean; notNested: boolean; missing: boolean };

export const THIN = 30;

export function nestedFunnel(steps: Step[]): FunnelRow[] {
  let prev: number | null = null;
  return steps.map((s) => {
    if (s.n === null) return { ...s, base: null, rate: null, thin: false, notNested: false, missing: true };
    const base = prev;
    prev = s.n;
    return {
      ...s, base, rate: base ? s.n / base : null, thin: base !== null && base < THIN,
      notNested: base !== null && s.n > base, missing: false,
    };
  });
}

/** Answered = a person picked up: connected calls minus voicemail. */
export const answeredCalls = (connected: number, voicemail: number) => Math.max(0, connected - voicemail);

type Counts = Record<string, number | undefined>;
export const kkbSteps = (c: Counts, answered: number): Step[] => [
  { label: "Answered", n: answered },
  { label: "Engaged", n: c["Engaged"] ?? 0 },
  { label: "Jobs shown", n: c["Jobs shown"] ?? 0 },
  { label: "Applied", n: c["Applied"] ?? 0 },
  { label: "Services accepted", n: null }, // Raya does not report this field yet
];
export const dkbSteps = (c: Counts, answered: number): Step[] => [
  { label: "Answered", n: answered },
  { label: "Job checked", n: c["Job checked"] ?? 0 },
  { label: "Still open", n: c["Job still open"] ?? 0 },
  { label: "New job posted", n: c["New job posted"] ?? 0 },
  { label: "Agreed to post", n: c["Agreed to post"] ?? 0 },
];

/** "25.0% (n=100)", or "25.0%, thin (n=12)" under 30. */
export function rateLabel(n: number, base: number): string {
  if (!base) return "no base (n=0)";
  const pct = `${((n / base) * 100).toFixed(1)}%`;
  const size = `n=${base.toLocaleString("en-IN")}`;
  return base < THIN ? `${pct}, thin (${size})` : `${pct} (${size})`;
}

/** People reached, split by the attempt that first reached them (4 = 4th or later). */
export function firstAnswerShares(tries: { k: number; people: number }[]) {
  const n = tries.reduce((s, t) => s + t.people, 0);
  return { n, rows: tries.map((t) => ({ k: t.k, people: t.people, share: n ? t.people / n : 0 })) };
}
