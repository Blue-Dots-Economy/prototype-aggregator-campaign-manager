import { describe, expect, it } from "vitest";
import { emptyArm } from "@/lib/district-extras.model";
import { areaTotal, placedArms, placedQrArms, type PlacedPosts } from "./placed-jobs";

const posts = (live: number, openings: number) => ({ ...emptyArm().posts, live, openings, total: live });
const arm = (joined: number, live: number) => { const a = emptyArm(); a.employers.joined = joined; a.posts = posts(live, live * 2); return a; };

describe("jobs placed by their own point", () => {
  const area: PlacedPosts = { kanpurCoord: { qr1: posts(3, 10) }, lucknowCoord: { qr2: posts(2, 5), none: posts(1, 1) } };

  it("adds every coordinator's placed jobs for the area", () => {
    expect(areaTotal(area)).toMatchObject({ live: 6, openings: 16 });
    expect(areaTotal(undefined).live).toBe(0);
  });

  it("keeps MSMEs only for coordinators of the district, and swaps in placed posts", () => {
    const out = placedArms({ kanpurCoord: arm(7, 99), lucknowCoord: arm(4, 50) }, area, new Set(["kanpurCoord"]));
    expect(out.kanpurCoord.employers.joined).toBe(7);
    expect(out.kanpurCoord.posts.live).toBe(3);
    expect(out.lucknowCoord.employers.joined).toBe(0);
    expect(out.lucknowCoord.posts).toMatchObject({ live: 3, openings: 6 });
  });

  it("zeroes posts of a district coordinator whose jobs are all elsewhere", () => {
    const out = placedArms({ kanpurCoord: arm(7, 99), other: arm(2, 8) }, area, new Set(["kanpurCoord", "other"]));
    expect(out.other.employers.joined).toBe(2);
    expect(out.other.posts.live).toBe(0);
  });

  it("does the same per QR row", () => {
    const out = placedQrArms({ kanpurCoord: { qr1: arm(5, 40), qr9: arm(1, 4) } }, area, new Set(["kanpurCoord"]));
    expect(out.kanpurCoord.qr1).toMatchObject({ employers: { joined: 5 }, posts: { live: 3 } });
    expect(out.kanpurCoord.qr9.posts.live).toBe(0);
    expect(out.lucknowCoord.none).toMatchObject({ employers: { joined: 0 }, posts: { live: 1 } });
  });
});
