/** Privacy mask for coordinator names: keep the first 3 letters of each word, replace the rest with "xxx".
 *  Accepts raw names ("Abhishek Gaddi") and source-masked names ("Abh*** Gad***"). */
export function maskCoordinatorName(name: string | null | undefined): string | null {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const out = words.map(w => {
    const masked = w.includes("*");
    const letters = w.replace(/\*+/g, "");
    if (!letters) return "";
    return masked || letters.length > 3 ? `${letters.slice(0, 3)}xxx` : letters;
  }).filter(Boolean);
  return out.length ? out.join(" ") : null;
}
/** Display label: masked name, else "Coordinator · <last 4 of id>" so units stay distinguishable. */
export function coordinatorLabel(id: string, name: string | null | undefined): string {
  return maskCoordinatorName(name) ?? `Coordinator · ${id.slice(-4)}`;
}
