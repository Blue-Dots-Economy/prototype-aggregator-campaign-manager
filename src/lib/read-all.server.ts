// Bounded keyset paging for the Blue Dots reads (My Blue Dots extras, market map).
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
/** Bounded keyset paging: steps from the last row returned, so concurrent inserts cannot shift pages. */
export async function readAll<T>(key: keyof T, page: (lastKey: string | null, size: number) => Page<T>, size = 1000, maxPages = 150): Promise<T[]> {
  const out: T[] = [];
  let lastKey: string | null = null;
  for (let i = 0; i < maxPages; i++) {
    const { data, error } = await page(lastKey, size);
    if (error) throw new Error(error.message);
    if (!data?.length) return out;
    out.push(...data);
    const nextKey = data[data.length - 1]?.[key];
    if (typeof nextKey !== "string") throw new Error("Pilot source returned an invalid paging key");
    lastKey = nextKey;
  }
  throw new Error("Pilot source exceeds the bounded read limit");
}
