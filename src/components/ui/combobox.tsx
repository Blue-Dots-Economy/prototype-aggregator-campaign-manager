import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type ComboOption = { value: string; label: string };

/** A long list you can type to filter (shadcn combobox: cmdk in a popover). */
export function Combobox({ value, onChange, options, label, placeholder = "Search…", empty = "Nothing matches.", prefix, className, active }: {
  value: string;
  onChange: (v: string) => void;
  options: ComboOption[];
  /** Accessible name of the trigger. */
  label: string;
  placeholder?: string;
  empty?: string;
  /** Small grey word before the value inside the button. */
  prefix?: string;
  className?: string;
  /** Highlight the trigger when a non-default value is picked. */
  active?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} aria-label={`${label}: ${current?.label ?? ""}`}
          className={cn("h-auto min-h-11 max-w-64 justify-start gap-1.5 px-3 text-sm font-normal md:h-8 md:min-h-0", active && "border-primary/50 bg-accent text-accent-foreground", className)}>
          {prefix ? <span className="shrink-0 text-xs text-muted-foreground">{prefix}</span> : null}
          <span className="truncate">{current?.label ?? ""}</span>
          <ChevronsUpDown className="ml-auto size-3.5 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(20rem,calc(100vw-1rem))] p-0">
        <Command>
          <CommandInput placeholder={placeholder} className="h-11 md:h-9" />
          <CommandList className="max-h-80">
            <CommandEmpty>{empty}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem key={o.value} value={`${o.label} ${o.value}`} onSelect={() => { onChange(o.value); setOpen(false); }} className="min-h-11 md:min-h-8">
                  <Check className={cn("size-4", o.value === value ? "opacity-100" : "opacity-0")} aria-hidden />
                  <span className="truncate">{o.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
