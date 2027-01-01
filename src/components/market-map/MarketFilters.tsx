import { Segmented } from "./ui";
import { Combobox } from "@/components/ui/combobox";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NO_ROLE } from "./lib/families";
import { DISTRICTS } from "./markets";
import type { MarketSearch } from "./search";

const ALL = "__all";

/** District, count, period and role: the whole view lives in the URL. */
export function MarketFilters({
  value,
  roleOptions,
  onChange,
  hideDistrict,
}: {
  value: MarketSearch;
  roleOptions: string[];
  onChange: (patch: Partial<MarketSearch>) => void;
  /** On one market's page: the market fixes the district. */
  hideDistrict?: boolean;
}) {
  // A stale role from an old link is not in the options and the numbers fall back to all roles.
  const role = roleOptions.includes(value.role) ? value.role : "";
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      {!hideDistrict && (
        <Select
          value={value.district}
          // A market belongs to one district, and roles differ between them.
          onValueChange={(district) =>
            onChange({ district: district as MarketSearch["district"], market: "", role: "" })
          }
        >
          <SelectTrigger aria-label="District" className="h-auto min-h-11 w-auto gap-1.5 text-sm md:h-8 md:min-h-0">
            <span className="text-xs text-muted-foreground">District</span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DISTRICTS.map((d) => (
              <SelectItem key={d} value={d}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <Segmented
        label="Count"
        value={value.measure}
        onChange={(measure) => onChange({ measure })}
        options={[
          ["postings", "Postings"],
          ["openings", "Openings"],
        ]}
      />
      <Segmented
        label="Period"
        value={value.age}
        onChange={(age) => onChange({ age })}
        options={[
          ["all", "All live"],
          ["30d", "Last 30 days"],
        ]}
      />
      {roleOptions.length > 0 && (
        <Combobox
          label="Kind of work"
          prefix="Work"
          placeholder="Search kinds of work"
          empty="No kind of work matches."
          value={role || ALL}
          active={!!role}
          onChange={(v) => onChange({ role: v === ALL ? "" : v })}
          options={[{ value: ALL, label: "All kinds of work" }, ...roleOptions.map((f) => ({ value: f, label: f }))]}
        />
      )}
    </div>
  );
}
