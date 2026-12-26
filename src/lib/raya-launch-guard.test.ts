import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  raya: vi.fn(), delay: vi.fn(), launch: vi.fn(), admin: vi.fn(), master: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("./raya-api", () => ({
  rayaFetch: mocks.raya,
  delay: mocks.delay,
  RayaApiError: class extends Error { body: unknown; constructor(body: unknown) { super("Raya error"); this.body = body; } },
}));
vi.mock("./write-auth.server", () => ({
  requireLaunch: mocks.launch,
  requireAdmin: mocks.admin,
  requireSessionRead: vi.fn(async () => "admin@example.invalid"),
  requireWriteAccess: vi.fn(async () => "admin@example.invalid"),
}));
vi.mock("./master-cohort.server", () => ({ masterClient: mocks.master }));
vi.mock("./concurrency.functions", () => ({ CONCURRENCY_CAP_DEFAULT: 20 }));
vi.mock("./concurrency-usage.server", () => ({
  readConcurrencyUsage: vi.fn(async () => ({ batches: [], partial: false })),
}));
// Fake registry: program_agents names and launched_batches context, keyed by id.
const registry = vi.hoisted(() => ({
  agents: {} as Record<string, { agent_id: string; name: string }>,
  batches: {} as Record<string, Record<string, unknown>>,
}));
vi.mock("./db.server", () => ({
  sbFor: () => ({
    from: (table: string) => {
      let id = "";
      const q = {
        select: () => q,
        eq: (_col: string, value: string) => { id = value; return q; },
        maybeSingle: async () => ({
          data: table === "program_agents" ? registry.agents[id] ?? null
            : table === "launched_batches" ? registry.batches[id] ?? null : null,
          error: null,
        }),
        then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve({
          data: table === "program_agents" && registry.agents[id] ? [registry.agents[id]] : [],
          error: null,
        }).then(resolve, reject),
      };
      return q;
    },
  }),
}));

import { createRayaBatch, startRayaBatch } from "./raya-launch.server";
import { rayaInitiateCall, rayaStopBatch } from "./raya.functions";
import { createMasterBatch } from "./master-cohort.functions";

const message = "Hubli-Dharwad campaigns are not scheduled from this dashboard.";
const contact = { contact_name: "Test", contact_phone: "9876543210", country_code: "91", _region: "GZB" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.launch.mockResolvedValue("admin@example.invalid");
  mocks.admin.mockResolvedValue("admin@example.invalid");
  mocks.delay.mockResolvedValue(undefined);
  mocks.raya.mockResolvedValue({ batchId: "batch-1", status: "started" });
});

describe("new Raya launch city guard", () => {
  it("refuses batch creation for a Kannada agent before any Raya call", async () => {
    await expect(createRayaBatch({
      agentId: "ka-agent", agentName: "KKB Kannada", batchName: "KKB_KA_Day1", contacts: [contact],
    })).rejects.toThrow(message);
    expect(mocks.raya).not.toHaveBeenCalled();
  });

  it("allows Ghaziabad batch creation", async () => {
    await expect(createRayaBatch({
      agentId: "gzb-agent", agentName: "KKB Hindi", batchName: "KKB_GZB_Day1",
      region: "GZB", cityCampaign: "Ghaziabad", contacts: [contact],
    })).resolves.toMatchObject({ ok: true, batchId: "batch-1" });
    expect(mocks.raya).toHaveBeenCalledOnce();
  });

  it("refuses a Hubli start but allows a Ghaziabad start", async () => {
    await expect(startRayaBatch({ batchId: "h1", agentId: "ka", agentName: "Kannada", concurrency: 1 })).rejects.toThrow(message);
    expect(mocks.raya).not.toHaveBeenCalled();
    await expect(startRayaBatch({
      batchId: "g1", agentId: "gzb", agentName: "KKB Hindi", region: "GZB", concurrency: 1,
    })).resolves.toMatchObject({ status: "started" });
    expect(mocks.raya).toHaveBeenCalledOnce();
  });

  it("refuses a stored Hubli agent or batch even when the client sends Ghaziabad fields", async () => {
    registry.agents["ka-agent"] = { agent_id: "ka-agent", name: "KKB Kannada" };
    await expect(createRayaBatch({
      agentId: "ka-agent", agentName: "KKB Hindi", batchName: "KKB_GZB_Day1", region: "GZB", contacts: [contact],
    })).rejects.toThrow(message);
    registry.batches["h2"] = { agent_id: "x", agent_name: "KKB Kannada", region: "KA" };
    await expect(startRayaBatch({ batchId: "h2", agentName: "KKB Hindi", region: "GZB", concurrency: 1 })).rejects.toThrow(message);
    expect(mocks.raya).not.toHaveBeenCalled();
    registry.agents = {}; registry.batches = {};
  });

  it("refuses Hubli individual calls and master-cohort creation", async () => {
    await expect(rayaInitiateCall({ data: {
      agentId: "ka", toNumber: "9876543210", agentArgs: { language: "Kannada" },
    } } as never)).rejects.toThrow(message);
    await expect(createMasterBatch({ data: {
      agentId: "ka", batchName: "KKB_KA_Day1", filters: { program: "kkb", region: "KA" },
    } } as never)).rejects.toThrow(message);
    expect(mocks.master).not.toHaveBeenCalled();
    expect(mocks.raya).not.toHaveBeenCalled();
  });
});

describe("existing Hubli batch controls", () => {
  it("still allows stop", async () => {
    await expect(rayaStopBatch({ data: { batchId: "hubli-batch" } } as never)).resolves.toMatchObject({ status: "started" });
    expect(mocks.raya.mock.calls.map((call) => call[0])).toEqual([
      "/batch/hubli-batch/stop",
    ]);
  });
});
