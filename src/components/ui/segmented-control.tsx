import * as ToggleGroupPrimitive from "@radix-ui/react-toggle-group";
import { cn } from "@/lib/utils";

/**
 * One choice out of a few (KKB / DKB, All / Ghaziabad / Hubli-Dharwad), on Radix ToggleGroup:
 * arrow keys move between options, screen readers hear a radio group, and a click on the
 * picked option keeps it picked. 44px tall on phones.
 */
export function SegmentedControl<T extends string>({ value, onChange, options, label, className, size = "sm" }: {
  value: T;
  onChange: (v: T) => void;
  options: ReadonlyArray<readonly [T, React.ReactNode]>;
  label: string;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={value}
      onValueChange={(v) => { if (v) onChange(v as T); }}
      aria-label={label}
      className={cn("inline-flex max-w-full flex-wrap rounded-md border bg-card p-0.5", size === "sm" ? "text-xs" : "text-sm", className)}
    >
      {options.map(([v, text]) => (
        <ToggleGroupPrimitive.Item
          key={v}
          value={v}
          className={cn(
            "min-h-11 shrink-0 whitespace-nowrap rounded px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground sm:min-h-0",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            "data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-sm",
          )}
        >
          {text}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}
