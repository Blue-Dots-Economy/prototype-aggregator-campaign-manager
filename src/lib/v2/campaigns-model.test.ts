import { describe, expect, it } from "vitest";
import { aggregateCampaigns, appliedKkb, campaignFamily, rowDate, mergeProjectRows, previousSameType, sameDayOtherCity, sortCampaigns, type SheetRow } from "./campaigns-model";

const row = (o: Partial<SheetRow>): SheetRow => ({
  campaign_type: "KKB_Hindi_Day3",
  campaign_date: "2026-12-10",
  language: "Hindi",
  city_campaign: "Ghaziabad",
  call_outcome: "completed",
  call_answered: false,
  applied_to_job: false,
  tried_to_apply: false,
  job_status: "",
  raw_js: "",
  drop_reason: "",
  call_dt: "",
  ...o,
});

describe("aggregateCampaigns", () => {
  it("counts uploaded, dialled, answered and applied with their own meanings (KKB)", () => {
    const [c] = aggregateCampaigns("kkb", [
      row({ call_outcome: "Not dialled - DND" }),
      row({ call_outcome: "pending" }),
      row({ call_outcome: "no answer" }),
      row({ call_outcome: "voicemail", call_answered: true }),
      row({ call_answered: true, applied_to_job: true, call_dt: "2026-12-10 10:15:00" }),
      row({ call_answered: true, tried_to_apply: true, drop_reason: "Application failed", call_dt: "2026-12-10 10:40:00" }),
    ]);
    expect(c).toMatchObject({ type: "KKB_Hindi_Day3", date: "2026-12-10", city: "GZB", uploaded: 6, dialled: 4, answered: 2, voicemail: 1, outcome: 1, failed: 1 });
    expect(c.hours).toEqual([{ hour: 10, dialled: 2, answered: 2 }]);
    expect(c.reasons).toEqual([{ reason: "Application failed", count: 1 }]);
  });

  it("counts every DKB row as dialled and a job checked when its status is known", () => {
    const [c] = aggregateCampaigns("dkb", [
      row({ campaign_type: "DKB_Kannada_Day1", language: "Kannada", city_campaign: "", call_answered: true, job_status: "active" }),
      row({ campaign_type: "DKB_Kannada_Day1", language: "Kannada", city_campaign: "", call_answered: true, raw_js: "Closed" }),
      row({ campaign_type: "DKB_Kannada_Day1", language: "Kannada", city_campaign: "", call_outcome: "pending" }),
    ]);
    expect(c).toMatchObject({ city: "KA", uploaded: 3, dialled: 3, answered: 2, outcome: 2, failed: 0 });
  });

  it("splits by type and date and marks a mixed-city campaign", () => {
    const list = aggregateCampaigns("kkb", [
      row({}),
      row({ city_campaign: "Hubli-Dharwad", language: "Kannada" }),
      row({ campaign_date: "2026-12-11" }),
    ]);
    expect(list.map((c) => [c.date, c.city])).toEqual([["2026-12-11", "GZB"], ["2026-12-10", null]]);
  });
});

describe("campaignFamily", () => {
  it("drops the day number and date tokens", () => {
    expect(campaignFamily("KKB_Hindi_Day24")).toBe("KKB_Hindi");
    expect(campaignFamily("KKB_KA_19June_HighIntent_Recall")).toBe("KKB_KA_HighIntent_Recall");
  });
});

describe("comparisons", () => {
  const list = aggregateCampaigns("kkb", [
    row({ campaign_type: "KKB_Hindi_Day1", campaign_date: "2026-12-01" }),
    row({ campaign_type: "KKB_Hindi_Day2", campaign_date: "2026-12-05" }),
    row({ campaign_type: "KKB_Hindi_Day2", campaign_date: "2026-12-05", city_campaign: "Hubli-Dharwad", language: "Kannada" }),
    row({ campaign_type: "KKB_Kannada_Day1", campaign_date: "2026-12-07", city_campaign: "Hubli-Dharwad", language: "Kannada", call_answered: true }),
    row({ campaign_type: "KKB_Hindi_Day3", campaign_date: "2026-12-07" }),
    row({ campaign_type: "KKB_Hindi_Day3", campaign_date: "2026-12-07" }),
  ]);
  const current = list.find((c) => c.type === "KKB_Hindi_Day3")!;

  it("finds the latest earlier campaign of the same family in the same city", () => {
    expect(previousSameType(list, current)?.date).toBe("2026-12-01");
  });

  it("sums the other city's campaigns on the same day", () => {
    expect(sameDayOtherCity(list, current)).toMatchObject({ city: "KA", uploaded: 1, answered: 1, campaigns: 1 });
  });

  it("returns null when there is nothing to compare", () => {
    expect(previousSameType(list, list.find((c) => c.type === "KKB_Hindi_Day1")!)).toBeNull();
  });
});

describe("sortCampaigns", () => {
  it("sorts by a column both ways and keeps blank rates last", () => {
    const list = aggregateCampaigns("kkb", [
      row({ campaign_type: "A_Day1", call_answered: true }),
      row({ campaign_type: "B_Day1" }),
      row({ campaign_type: "B_Day1" }),
      row({ campaign_type: "C_Day1", call_outcome: "pending" }),
    ]);
    expect(sortCampaigns(list, "uploaded", "desc").map((c) => c.type)).toEqual(["B_Day1", "A_Day1", "C_Day1"]);
    expect(sortCampaigns(list, "answerRate", "asc").map((c) => c.type)).toEqual(["B_Day1", "A_Day1", "C_Day1"]);
  });
});

describe("mergeProjectRows", () => {
  const gzb = { city_campaign: "Ghaziabad", language: "Hindi" } as SheetRow;
  const kaOld = { city_campaign: "Hubli-Dharwad", language: "Kannada" } as SheetRow;
  const kaNew = { city_campaign: "Hubli-Dharwad", language: "Kannada", campaign_type: "new" } as SheetRow;
  it("takes Hubli-Dharwad rows only from the KA project when it was read", () => {
    expect(mergeProjectRows([gzb, kaOld], [kaNew])).toEqual([gzb, kaNew]);
  });
  it("keeps the main project rows as they are when the KA project was not read", () => {
    expect(mergeProjectRows([gzb, kaOld], null)).toEqual([gzb, kaOld]);
  });
});

describe("rowDate (same fallback as get_campaign_list)", () => {
  it("reads ISO and Excel serial campaign dates, else the IST call date, else nothing", () => {
    expect(rowDate({ campaign_date: "2026-12-10", call_dt: "" })).toBe("2026-12-10");
    expect(rowDate({ campaign_date: "2026-12-10T05:00:00Z", call_dt: "" })).toBe("2026-12-10");
    expect(rowDate({ campaign_date: "46366", call_dt: "" })).toBe("2026-12-10");
    expect(rowDate({ campaign_date: "10/12/2026", call_dt: "2026-12-11 10:15:00" })).toBe("2026-12-11");
    expect(rowDate({ campaign_date: "", call_dt: "2026-12-09 18:00" })).toBe("2026-12-09");
    expect(rowDate({ campaign_date: null, call_dt: null })).toBeNull();
  });
  it("puts rows with an empty campaign date into their call day instead of dropping them", () => {
    const list = aggregateCampaigns("kkb", [row({}), row({ campaign_date: "", call_dt: "2026-12-10 11:00" })]);
    expect(list).toHaveLength(1);
    expect(list[0].uploaded).toBe(2);
  });
});

describe("appliedKkb (same rule as get_campaign_list)", () => {
  it("counts applied_to_job or a non-empty jobs_applied list", () => {
    expect(appliedKkb({ applied_to_job: true, jobs_applied: [] })).toBe(true);
    expect(appliedKkb({ applied_to_job: false, jobs_applied: ["job-1"] })).toBe(true);
    expect(appliedKkb({ applied_to_job: false, jobs_applied: [] })).toBe(false);
    expect(appliedKkb({ applied_to_job: null, jobs_applied: null })).toBe(false);
    const [c] = aggregateCampaigns("kkb", [row({ call_answered: true, jobs_applied: ["job-1"] })]);
    expect(c.outcome).toBe(1);
  });
});
