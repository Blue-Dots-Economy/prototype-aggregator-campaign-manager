const PRIVATE = /name|phone|contact|company|summary|transcript|url|datetime|call_id|job_id|landmark|pin_code|pincode|^pin$|mobile|number|whatsapp|email|home_area|village|^area$|address|evidence|questions|detail|reasoning|callback_requested|family|disabilit|sensitive|safety|favourite/i;
export function fieldsOf(out: Record<string, unknown>): Record<string, string> | null {
  const f: Record<string, string> = {};
  for (const [raw, v] of Object.entries(out)) {
    const key = raw.split("(")[0].trim().toLowerCase().replace(/\W+/g, "_");
    if (!key || key.length > 40 || PRIVATE.test(key)) continue;
    const s = typeof v === "string" ? v.trim() : typeof v === "boolean" ? (v ? "Yes" : "No") : typeof v === "number" && Number.isFinite(v) ? String(v) : "";
    if (!s || s.length > 40 || /^(NA|N\/A|null)$/i.test(s) || /^\d{4}-\d{2}-\d{2}/.test(s)) continue;
    f[key] = s;
  }
  return Object.keys(f).length ? { ...f, ...locationFlags(out) } : null;
}
const LOCATION: [RegExp, string, RegExp][] = [
  [/^pin_?code$/, "loc_pin", /^[1-9]\d{5}$/],
  [/^(home_area|area|village)$/, "loc_area", /\S/],
  [/^(nearest_)?landmark$/, "loc_near", /\S/],
];
export function locationFlags(out: Record<string, unknown>): Record<string, string> {
  const f: Record<string, string> = {};
  for (const [raw, v] of Object.entries(out)) {
    const key = raw.split("(")[0].trim().toLowerCase().replace(/\W+/g, "_");
    const hit = LOCATION.find(([k]) => k.test(key));
    if (!hit) continue;
    const s = typeof v === "string" || typeof v === "number" ? String(v).trim() : "";
    const got = !/^(NA|N\/A|null|none|not available|unknown)$/i.test(s) && hit[2].test(s);
    f[hit[1]] = got || f[hit[1]] === "Yes" ? "Yes" : "No";
  }
  return f;
}
