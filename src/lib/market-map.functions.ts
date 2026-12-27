import { createServerFn } from "@tanstack/react-start";

/** Market map (pilot, /results/market-map): counts per micro-market. No personal data leaves the server. */
export const fetchMarketMap = createServerFn({ method: "GET" }).handler(async () => {
  const { requireSessionRead } = await import("./write-auth.server");
  const { isResultsPilot } = await import("@/auth/permissions");
  if (!isResultsPilot(await requireSessionRead())) throw new Error("Unauthorized");
  const { loadMarketMap } = await import("./market-map.server");
  return loadMarketMap();
});
