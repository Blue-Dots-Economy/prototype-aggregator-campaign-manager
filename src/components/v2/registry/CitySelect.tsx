import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import type { City } from "@/lib/v2/registry-city";

/** City picker that says what the numbers really cover: the whole state instance, not the city. */
export function CitySelect({ value, onChange, coverage }: { value: City; onChange: (c: City) => void; coverage: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={value} onValueChange={(v) => onChange(v as City)}>
        <SelectTrigger aria-label="City" className="h-8 w-44 text-sm"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="Ghaziabad">Ghaziabad</SelectItem>
          <SelectItem value="Hubli-Dharwad">Hubli-Dharwad</SelectItem>
        </SelectContent>
      </Select>
      <span className="text-xs text-muted-foreground">{coverage}</span>
    </div>
  );
}
