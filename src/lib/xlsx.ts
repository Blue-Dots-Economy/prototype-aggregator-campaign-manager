// A small Excel (.xlsx) writer for formatted reports: styles, frozen headers, filters and print setup. Zipped with jszip.

/** Every look a cell can have; the order sets the style ids in styles.xml. */
const STYLES = {
  text: "", title: 'font="1"', subtitle: 'font="2"', section: 'font="3" border="1"',
  head: 'font="4" fill="2" border="1" wrap', headHelp: 'font="4" fill="2" border="1" wrap indent', headNum: 'font="4" fill="2" border="1" wrap right',
  cell: 'border="2" wrap', help: 'border="2" wrap indent', bold: 'font="4" border="2" wrap', int: 'border="2" num="166"', change: 'border="2" num="164"', pct: 'border="2" num="165"',
  low: 'font="5" border="2" num="165"', thin: 'font="6" border="2" num="165"', dash: 'font="2" border="2" right',
  total: 'font="4" fill="3" border="3"', totalInt: 'font="4" fill="3" border="3" num="166"', totalPct: 'font="4" fill="3" border="3" num="165"', totalLow: 'font="7" fill="3" border="3" num="165"', totalThin: 'font="6" fill="3" border="3" num="165"', totalDash: 'font="4" fill="3" border="3" right',
  note: 'font="2" wrap',
} as const;
export type CellStyle = keyof typeof STYLES;
/** `f` is a formula; `v` is then its value, shown until the file is recalculated. */
export type XCell = { v?: string | number; f?: string; s?: CellStyle };
export type XSheet = {
  name: string; /** Column widths, in characters. */ cols: number[]; rows: { cells: XCell[]; height?: number }[];
  /** e.g. "A2:E2" */ merges?: string[]; /** The header row (1-based): kept on screen and repeated on each printed page. */ headerRow?: number;
  /** e.g. "A4:J20" */ filter?: string; landscape?: boolean;
};

// eslint-disable-next-line no-control-regex
const xml = (v: string) => v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** 0 -> A, 26 -> AA */
export const colName = (i: number): string => (i >= 26 ? colName(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
// Indian grouping (1,00,000), like the page. Excel allows two conditions, so 100 crore and up groups only its last digits.
const INDIAN = "[>=10000000]##\\,##\\,##\\,##0;[>=100000]##\\,##\\,##0;#,##0";
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function stylesXml() {
  const font = (size: number, colour: string, extra = "") => `<font>${extra}<sz val="${size}"/><color rgb="FF${colour}"/><name val="Calibri"/><family val="2"/></font>`;
  const fill = (rgb: string) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const line = (side: string, style: string, rgb: string) => `<${side} style="${style}"><color rgb="FF${rgb}"/></${side}>`;
  const border = (top: string, bottom: string) => `<border><left/><right/>${top || "<top/>"}${bottom || "<bottom/>"}<diagonal/></border>`;
  const get = (s: string, k: string) => s.match(new RegExp(`${k}="(\\d+)"`))?.[1] ?? "0";
  const xfs = Object.values(STYLES).map((s) => `<xf numFmtId="${get(s, "num")}" fontId="${get(s, "font")}" fillId="${get(s, "fill")}" borderId="${get(s, "border")}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${s.includes("right") ? ' horizontal="right"' : ""}${s.includes("indent") ? ' horizontal="left" indent="2"' : ""}${s.includes("wrap") ? ' wrapText="1"' : ""}/></xf>`);
  return `${HEAD}<styleSheet ${NS}><numFmts count="3"><numFmt numFmtId="164" formatCode="+#,##0;-#,##0;0"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="${xml(INDIAN)}"/></numFmts>`
    + `<fonts count="8">${font(11, "1F2933")}${font(18, "1F2933", "<b/>")}${font(10, "5F6B76")}${font(13, "2E7D32", "<b/>")}${font(11, "1F2933", "<b/>")}${font(11, "C62828")}${font(11, "7B8794", "<i/>")}${font(11, "C62828", "<b/>")}</fonts>`
    + `<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill("E8F5E9")}${fill("F1F3F5")}</fills>`
    + `<borders count="4">${border("", "")}${border("", line("bottom", "medium", "2E7D32"))}${border("", line("bottom", "thin", "E1E5E9"))}${border(line("top", "thin", "5F6B76"), line("bottom", "thin", "5F6B76"))}</borders>`
    + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>`
    + `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

function sheetXml(s: XSheet, first: boolean) {
  const ids = Object.keys(STYLES);
  const cell = (c: XCell, ref: string) => {
    const at = `r="${ref}" s="${ids.indexOf(c.s ?? "text")}"`;
    if (typeof c.v === "number") return `<c ${at}>${c.f ? `<f>${xml(c.f)}</f>` : ""}<v>${c.v}</v></c>`;
    // Inline text is never run as a formula, whatever it starts with.
    return c.v ? `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xml(c.v)}</t></is></c>` : `<c ${at}/>`;
  };
  const rows = s.rows.map((r, i) => `<row r="${i + 1}"${r.height ? ` ht="${r.height}" customHeight="1"` : ""}>${r.cells.map((c, j) => cell(c, `${colName(j)}${i + 1}`)).join("")}</row>`).join("");
  const pane = s.headerRow ? `<pane xSplit="1" ySplit="${s.headerRow}" topLeftCell="B${s.headerRow + 1}" activePane="bottomRight" state="frozen"/><selection pane="topRight"/><selection pane="bottomLeft"/><selection pane="bottomRight"/>` : "";
  return `${HEAD}<worksheet ${NS}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0"${first ? ' tabSelected="1"' : ""} workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18" customHeight="1"/>`
    + `<cols>${s.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData>`
    + (s.filter ? `<autoFilter ref="${s.filter}"/>` : "")
    + (s.merges?.length ? `<mergeCells count="${s.merges.length}">${s.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "")
    + `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.7" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${s.landscape ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/>`
    + `<headerFooter><oddFooter>&amp;L&amp;A&amp;RPage &amp;P of &amp;N</oddFooter></headerFooter></worksheet>`;
}

/** Every file inside the .xlsx, by path. */
export function xlsxFiles(sheets: XSheet[]): Record<string, string> {
  const type = (part: string, kind: string) => `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${kind}+xml"/>`;
  const quoted = (name: string) => `'${name.replace(/'/g, "''")}'`;
  const names = sheets.flatMap((s, i) => [
    ...(s.filter ? [`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${xml(quoted(s.name))}!${s.filter.replace(/([A-Z]+)(\d+)/g, "$$$1$$$2")}</definedName>`] : []),
    ...(s.headerRow ? [`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${xml(quoted(s.name))}!$${s.headerRow}:$${s.headerRow}</definedName>`] : []),
  ]).join("");
  return {
    "[Content_Types].xml": `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type("/xl/workbook.xml", "sheet.main")}${type("/xl/styles.xml", "styles")}${sheets.map((_, i) => type(`/xl/worksheets/sheet${i + 1}.xml`, "worksheet")).join("")}</Types>`,
    "_rels/.rels": `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${HEAD}<workbook ${NS} xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${names ? `<definedNames>${names}</definedNames>` : ""}</workbook>`,
    "xl/_rels/workbook.xml.rels": `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": stylesXml(),
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s, i === 0)])),
  };
}

export async function saveXlsx(sheets: XSheet[], name: string) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const [path, text] of Object.entries(xlsxFiles(sheets))) zip.file(path, text);
  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
