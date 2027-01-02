import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** A filter with a long list (organisations, coordinators): the same trigger as the other filters, with a search box. "all" clears it. */
export function PickMenu({ label, value, allLabel, options, onPick }: { label: string; value: string; allLabel: string; options: [string, string][]; onPick: (id: string, name: string) => void }) {
  const [open, setOpen] = useState(false);
  const active = value !== "all";
  const selected = active ? options.find(([id]) => id === value)?.[1] ?? "" : allLabel;
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <Button variant="outline" aria-label={`${label}: ${selected}`} className={cn("inline-flex h-auto min-h-11 max-w-[16rem] items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 text-[13px] shadow-none md:min-h-9", active && "border-primary/30 bg-primary/10 text-foreground")}>
        <span className={cn("text-xs text-muted-foreground", active && "text-primary/80")}>{label}</span><span className="truncate">{selected}</span><ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" className="w-[min(18rem,calc(100vw-1rem))] p-0">
      <Command>
        <CommandInput className="h-11 md:h-10" placeholder={`Find ${label.toLowerCase()}`} />
        <CommandList>
          <CommandEmpty>Nothing matches.</CommandEmpty>
          {[["all", allLabel] as [string, string], ...options].map(([id, name]) => <CommandItem key={id} value={`${name} ${id}`} onSelect={() => { onPick(id, name); setOpen(false); }}>
            <Check className={cn("mr-2 h-4 w-4", value === id ? "opacity-100" : "opacity-0")} />{name}
          </CommandItem>)}
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>;
}
