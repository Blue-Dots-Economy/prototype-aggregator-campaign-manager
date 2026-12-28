// Group by District on My Blue Dots: district → organisations working there → their coordinators in that district.
type Named = { id: string; name: string };
export type DistrictOrg<C extends Named> = Named & {
  /** Every coordinator of the organisation in this district: the row's numbers, whatever the search. */
  ids: string[];
  /** The coordinator rows to show (all, or only the ones the search matches). */
  coords: C[];
  /** Open it so the matching coordinators show. */
  open: boolean;
};
export type DistrictGroup<C extends Named> = Named & { key: string; ids: string[]; orgs: DistrictOrg<C>[]; open: boolean };

/** Districts in `order` ([key, label]); empty ones are dropped. Numbers (`ids`) never change with the search: a district or
 *  organisation whose name matches keeps every row under it, otherwise only matching coordinators stay. */
export function districtTree<C extends Named>(orgs: (Named & { coords: C[] })[], districtOf: (c: C, orgName: string) => string, order: [string, string][], needle = ""): DistrictGroup<C>[] {
  const q = needle.trim().toLowerCase();
  const hit = (s: string) => s.toLowerCase().includes(q);
  return order.map(([key, label]): DistrictGroup<C> => {
    const all = orgs.map(o => ({ o, here: o.coords.filter(c => districtOf(c, o.name) === key) })).filter(x => x.here.length);
    const dHit = !q || hit(label);
    const shown = all.map(({ o, here }): DistrictOrg<C> => {
      const oHit = dHit || hit(o.name);
      return { id: `d:${key}|${o.id}`, name: o.name, ids: here.map(c => c.id), coords: oHit ? here : here.filter(c => hit(c.name)), open: !oHit };
    }).filter(o => o.coords.length);
    return { id: `d:${key}`, key, name: label, ids: all.flatMap(x => x.here.map(c => c.id)), orgs: shown, open: !!q };
  }).filter(d => d.orgs.length);
}
