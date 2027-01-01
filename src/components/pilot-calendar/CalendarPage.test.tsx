import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { istToday } from "@/lib/pilot-calendar";

const month = istToday().slice(0, 7);
const past = `${month}-01`;

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, search: _s, ...rest }: { children: unknown; to: string; params?: { campaign?: string }; search?: unknown; className?: string; title?: string }) => <a href={to.replace("$campaign", params?.campaign ?? "")} {...rest}>{children as never}</a>,
}));
vi.mock("@/programs/useProgramAggregates", () => ({
  useCampaignList: (config: { id: string }) => ({
    data: config.id === "kkb" ? [{ campaignType: "Mela_Push", campaignDate: past, language: "hi", region: "GZB", totalCalls: 10, answered: 4, engaged: 2, highIntent: 1, converted: 1 }] : [],
    isError: false,
  }),
}));
const req = vi.hoisted(() => ({ fail: false }));
vi.mock("./useCampaignRequests", () => {
  const base = { campaign_type: null, agent_name: "Raya Agent", contact_count: 2, batch_id: null, schedule: null };
  return {
    useCampaignRequests: () => req.fail ? { isError: true, data: undefined, error: new Error("boom"), refetch: () => {} } : ({
      isError: false,
      data: [
        { ...base, id: "1", status: "pending", campaign_date: past, batch_name: "Overdue batch" },
        { ...base, id: "2", status: "approved", campaign_date: past, batch_name: "Approved batch", batch_id: "b2", schedule: { start_time: "10:00" } },
        { ...base, id: "3", status: "declined", campaign_date: past, batch_name: "Declined batch" },
        { ...base, id: "4", status: "pending", campaign_date: null, batch_name: "Undated batch" },
      ],
    }),
  };
});

import { CalendarPage } from "./CalendarPage";

describe("CalendarPage", () => {
  it("renders the legend, needs attention and every chip kind", () => {
    const html = renderToString(<CalendarPage month={month} onMonth={() => {}} />);
    for (const t of ["Calendar", "Key:", "Planned", "Scheduled", "Called", "Needs attention (2)", "Overdue", "Overdue batch", "Undated batch", "Approved batch", "Starts 10:00", "Mela · Push", "10 rows uploaded, 40%", "KKB", "/results/campaigns/Mela_Push"]) expect(html, t).toContain(t);
    expect(html).not.toContain("Declined batch");
    expect(html).not.toContain("Plan a campaign");
  });

  it("still shows called campaigns when the requests read fails", () => {
    req.fail = true;
    const html = renderToString(<CalendarPage month={month} onMonth={() => {}} />);
    req.fail = false;
    expect(html).toContain("Campaign requests could not load");
    expect(html).toContain("Mela · Push");
    expect(html).not.toContain("The calendar could not load");
  });
});
