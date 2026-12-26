import { describe, expect, it } from "vitest";
import { extractStatusCounts, onlyGzbBatches, onlyKaBatches, summarizeLiveContacts, type LiveBatch } from "./raya-live.functions";

describe("live batch dialed counts", () => {
  it("uses exact batch-level status counts when available", () => {
    const summary = summarizeLiveContacts(
      { total_contacts: 3000, status_counts: { pending: 3000, completed: 0 } },
      [],
      3000,
    );
    expect(summary).toMatchObject({ total: 3000, pending: 3000, dialed: 0, estimated: false });
  });

  it("does not treat a total without status counts as fully dialed", () => {
    expect(extractStatusCounts({ total_contacts: 3000 })).toMatchObject({ dialed: 0, estimated: true });
  });

  it("scales a partial contact sample instead of subtracting it from the full total", () => {
    const contacts = Array.from({ length: 1000 }, () => ({ status: "Pending" }));
    const summary = summarizeLiveContacts(null, contacts, 3000);
    expect(summary).toMatchObject({ total: 3000, pending: 3000, dialed: 0, estimated: true });
  });

  it("scales observed dialed contacts and marks the result estimated", () => {
    const contacts = [{ status: "Completed", duration: 10 }, { status: "Pending" }];
    const summary = summarizeLiveContacts(null, contacts, 4);
    expect(summary).toMatchObject({ total: 4, dialed: 2, estimated: true });
  });

  it("marks an empty sample with a reported total as estimated", () => {
    expect(summarizeLiveContacts(null, [], 3000)).toMatchObject({ dialed: 0, estimated: true });
  });

  it("keeps a complete contact sample exact", () => {
    const summary = summarizeLiveContacts(null, [{ status: "Pending" }, { status: "Completed", duration: 10 }], 2);
    expect(summary).toMatchObject({ total: 2, pending: 1, completed: 1, dialed: 1, estimated: false });
  });
});

describe("Ghaziabad-scoped live batches", () => {
  it("drops KA bots and batches but keeps GZB ones", () => {
    const b = (agentName: string, batchName = "run") => ({ agentName, agentId: "a1", batchName }) as LiveBatch;
    const out = onlyGzbBatches({
      batches: [b("KKB Hindi GZB"), b("TRRAIN Kannada"), b("Hindi bot", "Hubli day 2"), b("Kanpur Hindi")],
      failedAgents: ["TRRAIN Kannada", "Hindi bot"],
    });
    expect(out.batches.map((x) => x.agentName)).toEqual(["KKB Hindi GZB", "Kanpur Hindi"]);
    expect(out.failedAgents).toEqual(["Hindi bot"]);
  });
});

describe("Karnataka-scoped live batches", () => {
  it("keeps only KA bots and batches", () => {
    const b = (agentName: string, batchName = "run") => ({ agentName, agentId: "a1", batchName }) as LiveBatch;
    const out = onlyKaBatches({
      batches: [b("KKB Hindi GZB"), b("TRRAIN Kannada"), b("Hindi bot", "Hubli day 2"), b("Kanpur Hindi")],
      failedAgents: ["TRRAIN Kannada", "Hindi bot"],
    });
    expect(out.batches.map((x) => x.agentName)).toEqual(["TRRAIN Kannada", "Hindi bot"]);
    expect(out.failedAgents).toEqual(["TRRAIN Kannada"]);
  });
});
