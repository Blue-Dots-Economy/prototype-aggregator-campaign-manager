// Bounded keyset paging for the Blue Dots reads (My Blue Dots extras, market map).
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
/** One chain of pages after `start`. `seen.longest` is the longest page so far: a shorter one is the last page, whatever row cap the server uses. */
async function chain<T>(key: keyof T, page: (lastKey: string | null, size: number) => Page<T>, size: number, maxPages: number, start: string | null, seen: { longest: number }): Promise<T[]> {
  const out: T[] = [];
  let lastKey = start;
  for (let i = 0; i < maxPages; i++) {
    const { data, error } = await page(lastKey, size);
    if (error) throw new Error(error.message);
    if (!data?.length) return out;
    for (const r of data) out.push(r);
    if (data.length < seen.longest) return out;
    seen.longest = data.length;
    const nextKey = data[data.length - 1]?.[key];
    if (typeof nextKey !== "string") throw new Error("Pilot source returned an invalid paging key");
    lastKey = nextKey;
  }
  throw new Error("Pilot source exceeds the bounded read limit");
}
/** Bounded keyset paging: steps from the last row returned, so concurrent inserts cannot shift pages. */
export function readAll<T>(key: keyof T, page: (lastKey: string | null, size: number) => Page<T>, size = 1000, maxPages = 150): Promise<T[]> {
  return chain(key, page, size, maxPages, null, { longest: 0 });
}
// Full UUIDs, so they are valid bounds for a uuid column too. Any other text id still falls in exactly one part.
const BOUNDS = ["2", "4", "6", "8", "a", "c", "e"].map(c => `${c}0000000-0000-0000-0000-000000000000`);
/** The same rows as readAll for a big table, read as eight key ranges at once instead of one page after another.
 *  `page` must keep only keys above `lastKey` and, when `until` is set, not above `until`. */
export async function readAllParts<T>(key: keyof T, page: (lastKey: string | null, size: number, until: string | null) => Page<T>, size = 1000, maxPages = 1000): Promise<T[]> {
  const seen = { longest: 0 };
  const parts = await Promise.all([...BOUNDS, null].map((until, i) => chain<T>(key, (lastKey, n) => page(lastKey, n, until), size, maxPages, i ? BOUNDS[i - 1] : null, seen)));
  return parts.flat();
}
