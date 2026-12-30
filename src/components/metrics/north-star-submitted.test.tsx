import { expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn, createServerFn: () => { const b = { inputValidator: () => b, handler: () => () => {} }; return b; } }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: [] }), useMutation: () => ({}), useQueryClient: () => ({}) }));
vi.mock("@/auth/context", () => ({ useAuth: () => ({ session: { role: "admin" } }) }));
vi.mock("@/components/explain/TermLabel", () => ({ TermLabel: ({ children }: { children?: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/ui/popover", () => ({ Popover: ({ children }: { children: React.ReactNode }) => <>{children}</>, PopoverTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>, PopoverContent: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
import { NorthStarMetrics } from "./NorthStarMetrics";
it("compares submitted applications, not failed tries, with targets", () => {
  const html = renderToString(<NorthStarMetrics program="kkb" m={{ applicationsTotal: 90, applicationsSubmitted: 10, answeredCalls: 100, highIntentCalls: 50, jobsShownCalls: 40 }} />);
  expect(html).toContain("10.0%");
  expect(html).toContain("20.0%");
  expect(html).toContain("25.0%");
  expect(html).not.toContain("90.0%");
  expect(html).not.toContain("180.0%");
});
