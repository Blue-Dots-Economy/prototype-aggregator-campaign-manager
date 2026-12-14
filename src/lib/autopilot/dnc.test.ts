import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { addDoNotCall, removeDoNotCall } from "./settings.server";
it("reports a failed contact-status upsert", async () => {
  const db = { from: (table: string) => ({ upsert: async () => ({ error: table === "autopilot_contact_status" ? { message: "status write failed" } : null }) }) } as unknown as SupabaseClient;
  await expect(addDoNotCall(db, "9876543210", "admin")).rejects.toThrow("status write failed");
});
it("removes only the matching do_not_call status without resetting any other status", async () => {
  const rows = new Map([["9876543210", "do_not_call"], ["9876543211", "active"]]);
  const filters = vi.fn();
  const db = { from: (table: string) => ({ delete: () => ({ eq: (column: string, key: string) => {
    filters(table, column, key);
    if (table === "autopilot_do_not_call") return Promise.resolve({ error: null });
    return { eq: async (column: string, status: string) => { filters(table, column, status); if (rows.get(key) === status) rows.delete(key); return { error: null }; } };
  } }), insert: async () => ({ error: null }) }) } as unknown as SupabaseClient;
  await removeDoNotCall(db, "9876543210", "admin");
  expect(rows.has("9876543210")).toBe(false); expect(rows.get("9876543211")).toBe("active");
  expect(filters).toHaveBeenCalledWith("autopilot_contact_status", "status", "do_not_call");
});
