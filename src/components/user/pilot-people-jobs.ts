// The pilot's People & Jobs: the at-a-glance sentences and the delta tone. Exact numbers, no shortage wording.
import type { ArmCounts } from "@/lib/district-extras.model";
import type { RoleRow } from "@/lib/bluedots-records.model";

const fmt = (n: number) => n.toLocaleString("en-IN");
const count = (n: number, one: string, many: string) => `${fmt(n)} ${n === 1 ? one : many}`;

export const toneOf = (cur: number, prev: number): "up" | "down" | "flat" => (cur > prev ? "up" : cur < prev ? "down" : "flat");

/** Two sentences for the period, plus one on job roles when there are any. */
export function glance(t: ArmCounts, roles: RoleRow[] | undefined, period: string): string[] {
  const s = t.seekers;
  const out = [
    `${period[0].toUpperCase()}${period.slice(1)}, ${count(s.signedUp, "job seeker", "job seekers")} joined and ${fmt(s.live)} of them ${s.live === 1 ? "is" : "are"} live now.`,
    `${count(t.employers.joined, "MSME", "MSMEs")} joined; live job posts from the period offer ${count(t.posts.periodOpenings, "vacancy", "vacancies")}.`,
  ];
  if (roles?.length) {
    const byVac = roles.reduce((a, b) => (b.vacancies > a.vacancies ? b : a));
    const bySeek = roles.reduce((a, b) => (b.seekers > a.seekers ? b : a));
    out.push(byVac.role === bySeek.role
      ? `${byVac.role} has the most vacancies (${fmt(byVac.vacancies)}) and the most job seekers (${fmt(bySeek.seekers)}).`
      : `${byVac.role} has the most vacancies (${fmt(byVac.vacancies)}); ${bySeek.role} has the most job seekers (${fmt(bySeek.seekers)}).`);
  }
  return out;
}
