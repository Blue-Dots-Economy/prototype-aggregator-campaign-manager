// District dashboard downloads: CSV, Excel (SpreadsheetML, opens in Excel with no extra library) and print-to-PDF.
export type Cell = string | number;
export type Sheet = { name: string; columns: string[]; rows: Cell[][] };

const csvCell = (v: Cell) => { const s = String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
// Excel treats a leading = + - @ as a formula; keep text as text.
const safe = (v: Cell) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
export function toCsv(s: Sheet): string {
  return "\uFEFF" + [s.columns, ...s.rows].map(r => r.map(c => csvCell(safe(c))).join(",")).join("\r\n");
}
// eslint-disable-next-line no-control-regex
const xml = (v: string) => v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export function toExcel(sheets: Sheet[]): string {
  const cell = (v: Cell) => typeof v === "number" ? `<Cell><Data ss:Type="Number">${v}</Data></Cell>` : `<Cell><Data ss:Type="String">${xml(String(v))}</Data></Cell>`;
  const ws = sheets.map(s => `<Worksheet ss:Name="${xml(s.name.slice(0, 31))}"><Table>${[s.columns, ...s.rows].map(r => `<Row>${r.map(cell).join("")}</Row>`).join("")}</Table></Worksheet>`).join("");
  return `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${ws}</Workbook>`;
}
/** "Blue Dots This table All districts 14 Dec to 20 Dec 2026.xlsx" */
export const fileName = (what: string, area: string, dates: string, ext: string) => `Blue Dots ${what} ${area} ${dates}`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() + "." + ext;

export function saveFile(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** Open on the click itself (before any await), or the browser blocks the pop-up. */
export const openPrintWindow = () => window.open("", "_blank");
/** Writes the print page; the browser's "Save as PDF" makes the file. Filters print at the top. */
export function printPdf(title: string, filters: [string, string][], body: string, w: Window | null = openPrintWindow()) {
  if (!w) return false;
  w.document.write(`<!doctype html><html><head><title>${xml(title)}</title><style>
    body{font:12px system-ui,sans-serif;margin:24px;color:#111}h1{font-size:16px;margin:0 0 8px}
    dl{display:grid;grid-template-columns:max-content 1fr;gap:2px 12px;margin:0 0 16px}dt{color:#555}dd{margin:0}
    table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left}td.n,th.n{text-align:right}
    .qr{display:grid;grid-template-columns:1fr 1fr;gap:12mm}.qr figure{margin:0;text-align:center;break-inside:avoid;height:80mm}
    .qr img{width:55mm;height:55mm}.qr figure:nth-child(6n){break-after:page}
  </style></head><body><h1>${xml(title)}</h1><dl>${filters.map(([k, v]) => `<dt>${xml(k)}</dt><dd>${xml(v)}</dd>`).join("")}</dl>${body}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
  return true;
}
export function htmlTable(s: Sheet): string {
  const td = (v: Cell) => `<td${typeof v === "number" ? ' class="n"' : ""}>${xml(String(v))}</td>`;
  return `<table><thead><tr>${s.columns.map(c => `<th>${xml(c)}</th>`).join("")}</tr></thead><tbody>${s.rows.map(r => `<tr>${r.map(td).join("")}</tr>`).join("")}</tbody></table>`;
}
export const escapeHtml = xml;
