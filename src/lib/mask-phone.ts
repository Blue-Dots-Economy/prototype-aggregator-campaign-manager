/** Keep the last 3 digits of a phone number: "9876543210" -> "•••••••210". */
export function maskPhone(p: string | null | undefined): string {
  const digits = String(p ?? "").replace(/\D/g, "").slice(-10);
  if (!digits) return "";
  return "•".repeat(Math.max(0, digits.length - 3)) + digits.slice(-3);
}

/** Keep the first letter and the domain: "ravi@x.org" -> "r•••@x.org". */
export function maskEmail(e: string | null | undefined): string {
  const s = String(e ?? "");
  const at = s.indexOf("@");
  if (at < 1) return "";
  return `${s[0]}•••${s.slice(at)}`;
}

/** Mask the call-context phone line and any Indian mobile number inside free text such as a transcript. */
export function maskPhonesInText(text: string): string {
  // Transcripts can be stored as JSON text: stop at a quote or an escaped line break, or the JSON no longer parses.
  return text
    .replace(/(\$\{contact_phone\}\s*=\s*)([^\n\\"]+)/g, (_, k: string, v: string) => k + maskPhone(v))
    .replace(/(?<![\d•])(?:(?:\+|00)?91[\s-]?|0[\s-]?)?[6-9](?:[\s-]?\d){9}(?!\d)/g, (m) => maskPhone(m));
}
