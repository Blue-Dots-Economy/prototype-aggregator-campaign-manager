import { createServerFn } from "@tanstack/react-start";
import { parseResultsFilters } from "./results.model";
export const getResultsFilterOptions = createServerFn({ method: "GET" }).inputValidator(parseResultsFilters).handler(async ({ data }) => { const { loadResultsOptions } = await import("./results.server"); return loadResultsOptions(data); });
export const getResultsOverview = createServerFn({ method: "GET" }).inputValidator(parseResultsFilters).handler(async ({ data }) => { const { loadResultsOverview } = await import("./results.server"); return loadResultsOverview(data); });
export const getResultsInsights = createServerFn({ method: "GET" }).inputValidator(parseResultsFilters).handler(async ({ data }) => { const { loadResultsInsights } = await import("./results.server"); return loadResultsInsights(data); });
export const getResultsRecentCampaigns = createServerFn({ method: "GET" }).inputValidator(parseResultsFilters).handler(async ({ data }) => { const { loadResultsCampaigns } = await import("./results.server"); return loadResultsCampaigns(data); });
export const getCallsOverview = createServerFn({ method: "GET" }).inputValidator(parseResultsFilters).handler(async ({ data }) => { const { loadCallsOverview } = await import("./results.server"); return loadCallsOverview(data); });
