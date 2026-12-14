/** Small column chart (calls per day or per IST hour). Values also go to screen readers as a list. */
export function Columns({ label, subLabel = "connected", data }: { label: string; subLabel?: string; data: { key: string; value: number; sub?: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure>
      <div className="flex h-28 items-end gap-px" aria-hidden>
        {data.map((d) => (
          <div key={d.key} className="relative flex-1 rounded-t bg-muted" style={{ height: `${(d.value / max) * 100}%` }} title={`${d.key}: ${d.value.toLocaleString("en-IN")}${d.sub !== undefined ? `, ${subLabel} ${d.sub.toLocaleString("en-IN")}` : ""}`}>
            {d.sub !== undefined && <div className="absolute inset-x-0 bottom-0 rounded-t bg-brand" style={{ height: `${d.value ? (d.sub / d.value) * 100 : 0}%` }} />}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground" aria-hidden>
        <span>{data[0]?.key}</span><span>{data.at(-1)?.key}</span>
      </div>
      <ul className="sr-only" aria-label={label}>
        {data.map((d) => <li key={d.key}>{`${d.key}: ${d.value}${d.sub !== undefined ? `, ${subLabel} ${d.sub}` : ""}`}</li>)}
      </ul>
    </figure>
  );
}
