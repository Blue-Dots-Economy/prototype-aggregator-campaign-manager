import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn(), sendEmail: vi.fn(), limit: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@/lib/zeffy.server", () => ({
  zeffyFindContactByEmail: vi.fn(), zeffyCreateContact: vi.fn(), zeffyUpdateContact: vi.fn(),
  zeffyGetPayment: vi.fn(), zeffyTagContact: vi.fn(), verifyZeffyWebhookToken: vi.fn(() => true), zeffyConfigured: vi.fn(() => false),
}));
vi.mock("@/lib/email.server", () => ({ sendEmail: mocks.sendEmail, escapeHtml: (v: string) => v, senderAddress: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));

import { processZeffyWebhook, toCsv } from "./donations.functions";

beforeEach(() => {
  vi.clearAllMocks();
  const eq = vi.fn(() => ({ limit: mocks.limit }));
  mocks.from.mockReturnValue({ select: vi.fn(() => ({ eq })) });
  mocks.limit.mockResolvedValue({ data: [{ id: "submission-1", plan: "full_fee", email: "donor@example.com", status: "paid" }], error: null });
});

describe("donation webhook safety", () => {
  it("prefixes spreadsheet formula cells in bookkeeping CSV", () => {
    const csv = toCsv({ firstname: "=SUM(A1:A2)", lastname: "+cmd", email: "-formula", phone: "@mention", comment: "safe" });
    const row = csv.split("\n")[1] ?? "";
    expect(row).toContain("'=SUM(A1:A2);'+cmd;'-formula;'@mention");
    expect(row).toContain(";safe;");
  });

  it("skips all processing and email for an already-paid replay", async () => {
    const result = await processZeffyWebhook({ data: { token: "valid", payload: { event: "payment.completed", id: "payment-1" } } });
    expect(result).toMatchObject({ ok: true, matched: true, submissionId: "submission-1", duplicate: true });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it("ignores failed and refunded payments", async () => {
    const insert = vi.fn();
    mocks.from.mockReturnValue({ insert });
    for (const payload of [{ event: "payment.failed", id: "p" }, { event: "payment.completed", data: { id: "p", status: "refunded" } }])
      expect(await processZeffyWebhook({ data: { token: "valid", payload } })).toMatchObject({ ignored: true });
    expect(mocks.limit).not.toHaveBeenCalled();
  });

  it("fails, so Zeffy retries, when the lookup fails", async () => {
    mocks.limit.mockResolvedValue({ data: null, error: { message: "down" } });
    await expect(processZeffyWebhook({ data: { token: "valid", payload: { event: "payment.completed", id: "p" } } })).rejects.toThrow("down");
  });
});
