/** Privacy mask for coordinator names: keep up to 3 letters of each word and always add "xxx".
 *  Short words keep only their first letter. Accepts raw, source-masked, and already-masked names. */
export function maskCoordinatorName(name: string | null | undefined): string | null {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const out = words.map(w => {
    const masked = w.includes("*") || /xxx$/i.test(w);
    const letters = w.replace(/\*+/g, "").replace(/xxx$/i, "");
    if (!letters) return "";
    const prefix = masked || letters.length > 3 ? letters.slice(0, 3) : letters.slice(0, 1);
    return `${prefix}xxx`;
  }).filter(Boolean);
  return out.length ? out.join(" ") : null;
}
/** Display label: masked name, else "Coordinator · <last 4 of id>" so units stay distinguishable. */
export function coordinatorLabel(id: string, name: string | null | undefined): string {
  return maskCoordinatorName(name) ?? `Coordinator · ${id.slice(-4)}`;
}
