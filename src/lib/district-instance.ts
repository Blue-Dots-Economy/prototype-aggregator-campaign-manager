/** Blue Dots instance of a district label, matched loosely ("Ghaziabad", "GZB", "Hubli-Dharwad", "KA"...); null when unknown. */
export function instanceOf(district: string | null | undefined): "UP" | "KA" | null {
  const d = (district ?? "").trim();
  if (/ghaz|gzb|^up$|uttar/i.test(d)) return "UP";
  if (/dharwad|hubli|karnataka|^ka$/i.test(d)) return "KA";
  return null;
}
