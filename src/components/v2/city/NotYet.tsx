/** A section whose data does not exist yet: what it needs, in one line. */
export function NotYet({ title, needs }: { title: string; needs: string }) {
  return (
    <div className="rounded-lg border border-dashed px-4 py-3 text-sm">
      <span className="font-medium">{title}</span>
      <span className="text-muted-foreground">{`: not available yet, needs ${needs}.`}</span>
    </div>
  );
}
