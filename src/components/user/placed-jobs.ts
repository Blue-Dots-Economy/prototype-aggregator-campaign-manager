// The Jobs side by the job's own place (Parth, 31 Dec 2026): a picked district counts the job posts that are there, whoever
// brought the MSME in. MSMEs and job seekers stay with their coordinator's district.
import { emptyArm, sumArms, type ArmCounts } from "@/lib/district-extras.model";

type Posts = ArmCounts["posts"];
/** One area's job counts by coordinator arm, then QR row (`postsByArea` on the server). */
export type PlacedPosts = Record<string, Record<string, Posts>>;

const withPosts = (posts: Posts): ArmCounts => ({ ...emptyArm(), posts });
/** Adds job counts together. */
export const sumPosts = (list: Posts[]): Posts => sumArms(list.map(withPosts)).posts;
/** All job counts of an area, every coordinator. */
export const areaTotal = (area: PlacedPosts | undefined): Posts => sumPosts(Object.values(area ?? {}).flatMap(q => Object.values(q)));

/** Arms whose posts are only those placed in the area. An arm outside `keep` (its coordinator works in another district)
 *  keeps only those posts: its MSMEs and job seekers count in its own district. */
export function placedArms(arms: Record<string, ArmCounts>, area: PlacedPosts, keep: Set<string>): Record<string, ArmCounts> {
  const out: Record<string, ArmCounts> = {};
  for (const id of new Set([...Object.keys(arms), ...Object.keys(area)])) {
    const posts = sumPosts(Object.values(area[id] ?? {}));
    out[id] = keep.has(id) && arms[id] ? { ...arms[id], posts } : withPosts(posts);
  }
  return out;
}

/** The same for QR rows: coordinator, then QR link or how they joined. */
export function placedQrArms(qrArms: Record<string, Record<string, ArmCounts>>, area: PlacedPosts, keep: Set<string>): Record<string, Record<string, ArmCounts>> {
  const out: Record<string, Record<string, ArmCounts>> = {};
  for (const c of new Set([...Object.keys(qrArms), ...Object.keys(area)])) {
    const rows: Record<string, ArmCounts> = {};
    for (const q of new Set([...Object.keys(qrArms[c] ?? {}), ...Object.keys(area[c] ?? {})])) {
      const posts = area[c]?.[q] ?? emptyArm().posts, own = qrArms[c]?.[q];
      rows[q] = keep.has(c) && own ? { ...own, posts } : withPosts(posts);
    }
    out[c] = rows;
  }
  return out;
}
