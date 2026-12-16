export const fmtInt = (n: number) => n.toLocaleString("en-IN");
export const fmtPct = (v: number, d = 0) => (v * 100).toFixed(d) + "%";

