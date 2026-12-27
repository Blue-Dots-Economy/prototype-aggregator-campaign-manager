import { beforeEach, expect, it, vi } from "vitest";

let email = "";
const load = vi.fn(async () => ({ markets: [] }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({ handler: (h: unknown) => h }) }));
vi.mock("./write-auth.server", () => ({ requireSessionRead: async () => email }));
vi.mock("./market-map.server", () => ({ loadMarketMap: load }));
import { fetchMarketMap } from "./market-map.functions";

beforeEach(() => load.mockClear());
it("refuses every login but the pilot's, admins included", async () => {
  email = "admin@bluedots.com";
  await expect(fetchMarketMap()).rejects.toThrow("Unauthorized");
  expect(load).not.toHaveBeenCalled();
  email = "gaurav.khandelwal@ekstepplus.org";
  await expect(fetchMarketMap()).resolves.toEqual({ markets: [] });
});
