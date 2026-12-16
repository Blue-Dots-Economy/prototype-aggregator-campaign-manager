import { describe, expect, it } from "vitest";
import { seekerPeople } from "./home-registry";

describe("seekerPeople", () => {
  it("counts people once, keeps draft-only people apart and respects the period ends", () => {
    const rows = [
      { created_by: "a", lifecycle_status: "live", created_at: "2026-12-01T00:00:00Z" },
      { created_by: "a", lifecycle_status: "live", created_at: "2026-12-02T00:00:00Z" },
      { created_by: "a", lifecycle_status: "draft", created_at: "2026-12-03T00:00:00Z" },
      { created_by: "b", lifecycle_status: "draft", created_at: "2026-12-03T00:00:00Z" },
      { created_by: "c", lifecycle_status: "live", created_at: "2026-12-10T00:00:00Z" },
      { created_by: "d", lifecycle_status: "live", created_at: "2026-12-20T00:00:00Z" },
    ];
    expect(seekerPeople(rows, "2026-12-15T00:00:00Z", "2026-12-05T00:00:00Z")).toEqual({ live: 2, livePrev: 1, draft: 1 });
  });
});
