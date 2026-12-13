import { describe, expect, it } from "vitest";
import { fmtDateOnly, fmtDateTimeIstFromApi, needsCallDetail } from "./raya-export.functions";

describe("Raya export IST formatting", () => {
  it("converts UTC instants across the IST date boundary", () => {
    expect(fmtDateTimeIstFromApi("2026-12-14T20:00:00Z")).toBe("2026-12-15 01:30:00");
    expect(fmtDateOnly("2026-12-14T20:00:00Z")).toBe("2026-12-15");
  });

  it("converts explicit offsets and preserves wall times already labelled IST", () => {
    expect(fmtDateTimeIstFromApi("2026-12-14T20:00:00+05:30")).toBe("2026-12-14 20:00:00");
    expect(fmtDateTimeIstFromApi("2026-12-14 20:00:00 IST")).toBe("2026-12-14 20:00:00");
  });
});

describe("call-detail enrichment", () => {
  const completeOutput = {
    call_answered: true,
    call_engaged: true,
    applied_to_job: false,
    jobs_shown: true,
    jobs_recommended: [],
    jobs_applied: [],
    jobs_failed_to_apply: [],
    final_summary: "",
  };

  it("uses complete inline output without another request", () => {
    expect(needsCallDetail({ call_output: completeOutput })).toBe(false);
  });

  it("requests detail when output or a required field is missing", () => {
    expect(needsCallDetail({})).toBe(true);
    const incomplete = { ...completeOutput } as Record<string, unknown>;
    delete incomplete.final_summary;
    expect(needsCallDetail({ call_output: incomplete })).toBe(true);
  });
});
