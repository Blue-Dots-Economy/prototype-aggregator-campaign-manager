import { describe, expect, it } from "vitest";
import { emptyArm } from "@/lib/district-extras.model";
import { glance, toneOf } from "./pilot-people-jobs";

const arm = (s: number, l: number, j: number, v: number) => { const a = emptyArm(); a.seekers.signedUp = s; a.seekers.live = l; a.employers.joined = j; a.posts.periodOpenings = v; return a; };
const role = (r: string, vacancies: number, seekers: number) => ({ role: r, vacancies, msmes: 1, seekers, names: [r] });

describe("toneOf", () => {
  it("up, down, flat", () => { expect(toneOf(5, 3)).toBe("up"); expect(toneOf(3, 5)).toBe("down"); expect(toneOf(4, 4)).toBe("flat"); });
});
describe("glance", () => {
  it("three sentences with exact numbers", () => {
    expect(glance(arm(1240, 860, 312, 3410), [role("Delivery", 640, 100), role("Helper", 20, 410)], "last 15 days")).toEqual([
      "Last 15 days, 1,240 job seekers joined and 860 of them are live now.",
      "312 MSMEs joined; live job posts from the period offer 3,410 vacancies.",
      "Delivery has the most vacancies (640); Helper has the most job seekers (410).",
    ]);
  });
  it("singulars, same role, no roles", () => {
    const [a, b] = glance(arm(1, 1, 1, 1), undefined, "Today");
    expect(a).toBe("Today, 1 job seeker joined and 1 of them are live now.".replace("of them are", "of them is"));
    expect(b).toBe("1 MSME joined; live job posts from the period offer 1 vacancy.");
    expect(glance(arm(1, 1, 1, 1), [], "Today")).toHaveLength(2);
    expect(glance(arm(1, 1, 1, 1), [role("Tailor", 9, 7)], "Today")[2]).toBe("Tailor has the most vacancies (9) and the most job seekers (7).");
  });
});
