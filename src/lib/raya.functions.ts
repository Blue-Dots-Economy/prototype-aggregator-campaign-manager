// Server-side Raya Voice AI client. RAYA_API_KEY is read from process.env
// inside .handler() and never sent to the browser.

import { createServerFn } from "@tanstack/react-start";
import { delay, rayaFetch } from "./raya-api";

export interface RayaContact {
  contact_name: string;
  contact_phone: string;
  country_code: string;
  [extra: string]: any;
}

export interface RayaSchedule {
  timezone: string; // IANA, e.g. "Asia/Kolkata"
  start_time: string; // "HH:mm"
  end_time: string; // "HH:mm"
  days: number[]; // 1=Mon … 7=Sun
}

// ---------- createBatch ----------
export const rayaCreateBatch = createServerFn({ method: "POST" })
  .inputValidator(
    (data: { agentId: string; batchName: string; contacts: RayaContact[]; leaveOutRepeats?: boolean }) => {
      if (!data.agentId) throw new Error("Missing agent id for this program. Set it in Settings.");
      if (!data.batchName) throw new Error("Missing batch name.");
      if (!Array.isArray(data.contacts) || data.contacts.length === 0)
        throw new Error("No contacts to send.");
      return data;
    },
  )
  .handler(async ({ data }) => {
    const { requireAdmin } = await import("./write-auth.server");
    await requireAdmin();
    const { createRayaBatch } = await import("./raya-launch.server");
    let contacts = data.contacts, leftOut: string[] = [];
    if (data.leaveOutRepeats) {
      const { leaveOutRecentlyCalled } = await import("./called-before.server");
      ({ contacts, leftOut } = await leaveOutRecentlyCalled(contacts));
    }
    const created = await createRayaBatch({ ...data, contacts });
    return created.ok ? { ...created, leftOut } : created;
  });

// ---------- startBatch ----------
export const rayaStartBatch = createServerFn({ method: "POST" })
  .inputValidator(
    (data: {
      batchId: string;
      schedule?: RayaSchedule;
      maxRetries?: number;
      retryAfterHrs?: number;
      concurrency: number;
      selectedStatuses?: string[];
    }) => {
      if (!data.batchId) throw new Error("Missing batch id.");
      if (typeof data.concurrency !== "number") throw new Error("Lines must be a whole number from 1 to 20.");
      if (data.maxRetries !== undefined && !(Number.isInteger(data.maxRetries) && data.maxRetries >= 0 && data.maxRetries <= 10)) throw new Error("Max retries must be a whole number from 0 to 10.");
      if (data.retryAfterHrs !== undefined && !(data.retryAfterHrs >= 1 && data.retryAfterHrs <= 168)) throw new Error("Retry after must be between 1 and 168 hours.");
      if (data.schedule) {
        const s = data.schedule;
        if (!s.start_time || !s.end_time) throw new Error("Schedule requires start_time and end_time.");
        if (s.start_time >= s.end_time) throw new Error("end_time must be after start_time.");
        if (!Array.isArray(s.days) || s.days.length === 0)
          throw new Error("Pick at least one day of the week.");
      }
      return data;
    },
  )
  .handler(async ({ data }) => {
    const { requireAdmin } = await import("./write-auth.server");
    await requireAdmin();
    const { startRayaBatch, StartUnknownError } = await import("./raya-launch.server");
    try {
      return await startRayaBatch(data);
    } catch (e) {
      // A refusal is returned, not thrown, so the page knows that anything thrown (also a lost reply) may have started.
      if (e instanceof StartUnknownError) throw e;
      return { refused: e instanceof Error ? e.message : "Start failed" };
    }
  });

/** Raya's status of one batch of an agent; null when the batch is not in its list. */
export const rayaBatchStatus = createServerFn({ method: "GET" })
  .inputValidator((data: { agentId: string; batchId: string }) => {
    if (!data.agentId || !data.batchId) throw new Error("Agent and batch id are required.");
    return data;
  })
  .handler(async ({ data }): Promise<{ status: string | null }> => {
    const { requireAdmin } = await import("./write-auth.server");
    await requireAdmin();
    const { listAllAgentBatches } = await import("./raya-api");
    const item = (await listAllAgentBatches(data.agentId, 100, 20)).find((b) => String(b?.id ?? b?.batch_id ?? b?.batchId ?? "") === data.batchId);
    return { status: item?.status ? String(item.status).toLowerCase().trim() : null };
  });

// ---------- listAgents ----------
export const rayaListAgents = createServerFn({ method: "GET" })
  .inputValidator((data: { page?: number; pageSize?: number }) => data)
  .handler(async ({ data }) => {
    const { requireSessionRead } = await import("./write-auth.server");
    await requireSessionRead();
    const qs = new URLSearchParams();
    if (data.page) qs.set("page", String(data.page));
    if (data.pageSize) qs.set("page_size", String(data.pageSize));
    const q = qs.toString();
    const res = await rayaFetch(`/agents${q ? `?${q}` : ""}`, { method: "GET" });
    // Normalize → array of { id, name }
    const raw = res as any;
    const list: any[] = Array.isArray(raw)
      ? raw
      : raw?.agents ?? raw?.data ?? raw?.items ?? raw?.results ?? [];
    return list.map((a) => ({
      id: String(a.id ?? a.agent_id ?? a._id ?? ""),
      name: String(a.name ?? a.agent_name ?? a.title ?? a.id ?? "Unnamed agent"),
    })).filter((a) => a.id);
  });

// ---------- validateContacts (no Raya call — pure validation) ----------
export const validateContacts = createServerFn({ method: "POST" })
  .inputValidator(
    (data: { headers: string[]; rows: string[][] }) => {
      if (!Array.isArray(data.headers)) throw new Error("headers required");
      if (!Array.isArray(data.rows)) throw new Error("rows required");
      return data;
    },
  )
  .handler(async ({ data }) => {
    const { requireSessionRead } = await import("./write-auth.server");
    await requireSessionRead();
    const lc = data.headers.map((h) => h.trim().toLowerCase());
    const find = (cands: string[]) => {
      for (const c of cands) {
        const i = lc.indexOf(c.toLowerCase());
        if (i >= 0) return i;
      }
      return -1;
    };
    const nameIdx = find(["contact_name", "name", "seeker_name", "candidate_name"]);
    const phoneIdx = find(["contact_phone", "phone", "mobile", "phone_number"]);
    const ccIdx = find(["country_code", "cc"]);

    const missingCols: string[] = [];
    if (nameIdx < 0) missingCols.push("contact_name");
    if (phoneIdx < 0) missingCols.push("contact_phone");

    interface Problem { row: number; reason: string; phone?: string; name?: string }
    const problems: Problem[] = [];
    const validRows: { name: string; phone: string; cc: string; extras: Record<string, string>; rowIndex: number }[] = [];
    const seen = new Map<string, number>();

    if (missingCols.length === 0) {
      data.rows.forEach((r, i) => {
        const rowNum = i + 2; // header is row 1
        const name = (r[nameIdx] ?? "").trim();
        const rawPhone = (r[phoneIdx] ?? "").trim();
        const cc = ccIdx >= 0 ? (r[ccIdx] ?? "").replace(/[^\d]/g, "") || "91" : "91";
        if (!name) { problems.push({ row: rowNum, reason: "missing contact_name" }); return; }
        if (!rawPhone) { problems.push({ row: rowNum, reason: "missing contact_phone", name }); return; }
        let digits = rawPhone.replace(/[^\d]/g, "");
        // strip country code if present at start
        if (digits.startsWith(cc) && digits.length > 10) digits = digits.slice(cc.length);
        if (digits.length !== 10 || !/^[6-9]\d{9}$/.test(digits)) {
          problems.push({ row: rowNum, reason: `invalid phone: ${rawPhone}`, name });
          return;
        }
        const dupRow = seen.get(digits);
        if (dupRow !== undefined) {
          problems.push({ row: rowNum, reason: `duplicate of row ${dupRow}`, phone: digits, name });
          return;
        }
        seen.set(digits, rowNum);
        const extras: Record<string, string> = {};
        data.headers.forEach((h, j) => {
          if (j === nameIdx || j === phoneIdx || j === ccIdx) return;
          if (!h) return;
          extras[h] = r[j] ?? "";
        });
        validRows.push({ name, phone: digits, cc, extras, rowIndex: rowNum });
      });
    }

    // Repeat calls stay in validRows; the launcher decides whether to leave them out.
    const { findCalledBefore } = await import("./called-before.server");
    let calledBefore: Awaited<ReturnType<typeof findCalledBefore>> = [];
    let calledBeforeError: string | null = null;
    try {
      calledBefore = await findCalledBefore(validRows.map((r) => r.phone));
    } catch (e) {
      calledBeforeError = e instanceof Error ? e.message : "Could not check earlier calls.";
    }

    return {
      total: data.rows.length,
      valid: validRows.length,
      invalid: problems.length,
      missingCols,
      problems: problems.slice(0, 500),
      validRows,
      calledBefore,
      calledBeforeCount: calledBefore.length,
      calledBeforeError,
    };
  });


// ---------- stopBatch ----------
export const rayaStopBatch = createServerFn({ method: "POST" })
  .inputValidator((data: { batchId: string }) => {
    if (!data.batchId) throw new Error("Missing batch id.");
    return data;
  })
  .handler(async ({ data }) => {
    const { requireLaunch } = await import("./write-auth.server");
    await requireLaunch();
    return (await rayaFetch(`/batch/${encodeURIComponent(data.batchId)}/stop`, {
      method: "POST",
      json: {},
    })) as Record<string, any>;
  });

// ---------- listBatches ----------
export const rayaListBatches = createServerFn({ method: "GET" })
  .inputValidator((data: { agentId?: string; page?: number; pageSize?: number }) => data)
  .handler(async ({ data }) => {
    const { requireLaunch } = await import("./write-auth.server");
    await requireLaunch();
    const qs = new URLSearchParams();
    if (data.agentId) qs.set("agent_id", data.agentId);
    if (data.page) qs.set("page", String(data.page));
    if (data.pageSize) qs.set("page_size", String(data.pageSize));
    const q = qs.toString();
    const res = await rayaFetch(`/batch${q ? `?${q}` : ""}`, { method: "GET" });
    return res as Record<string, any>;
  });

// Reconcile an ambiguous create response without creating a duplicate batch.
export const rayaFindBatchByName = createServerFn({ method: "GET" })
  .inputValidator((data: { agentId: string; batchName: string }) => {
    if (!data.agentId || !data.batchName) throw new Error("Agent and batch name are required.");
    return data;
  })
  .handler(async ({ data }) => {
    const { requireWriteAccess } = await import("./write-auth.server");
    await requireWriteAccess();
    const matches: Array<{ batchId: string; batchName: string; createdAt: string | null }> = [];
    for (let page = 1; page <= 100; page++) {
      const qs = new URLSearchParams({ agent_id: data.agentId, page: String(page), page_size: "100" });
      const raw = await rayaFetch(`/batch?${qs.toString()}`, { method: "GET" }) as any;
      const items = raw?.items ?? raw?.data ?? raw?.batches ?? (Array.isArray(raw) ? raw : null);
      if (!Array.isArray(items)) throw new Error("Could not verify whether Raya created the batch.");
      for (const item of items) {
        const name = String(item?.name ?? item?.batch_name ?? "");
        if (name !== data.batchName) continue;
        const id = String(item?.id ?? item?.batch_id ?? item?.batchId ?? "");
        if (id) matches.push({ batchId: id, batchName: name, createdAt: item?.created_at ?? item?.createdAt ?? null });
      }
      if (items.length < 100) return { matches, complete: true };
      await delay(400);
    }
    return { matches, complete: false };
  });

// ---------- getBatchContacts ----------
export const rayaGetBatchContacts = createServerFn({ method: "GET" })
  .inputValidator((data: { batchId: string; page?: number; pageSize?: number }) => {
    if (!data.batchId) throw new Error("Missing batch id.");
    return data;
  })
  .handler(async ({ data }) => {
    const { requireLaunch } = await import("./write-auth.server");
    await requireLaunch();
    const qs = new URLSearchParams();
    if (data.page) qs.set("page", String(data.page));
    if (data.pageSize) qs.set("page_size", String(data.pageSize));
    const q = qs.toString();
    return (await rayaFetch(
      `/batch/${encodeURIComponent(data.batchId)}/contacts${q ? `?${q}` : ""}`,
      { method: "GET" },
    )) as Record<string, any>;
  });

// ---------- initiateCall ----------
export const rayaInitiateCall = createServerFn({ method: "POST" })
  .inputValidator(
    (data: {
      agentId: string;
      toNumber: string;
      countryCode?: string;
      agentArgs?: Record<string, any>;
    }) => {
      if (!data.agentId) throw new Error("Missing agent id.");
      if (!data.toNumber) throw new Error("Missing phone number.");
      return data;
    },
  )
  .handler(async ({ data }) => {
    const { requireAdmin } = await import("./write-auth.server");
    await requireAdmin();
    const { assertRayaLaunchAllowed } = await import("./raya-launch.server");
    await assertRayaLaunchAllowed({
      agentId: data.agentId,
      region: data.agentArgs?.["region"] ?? data.agentArgs?.["_region"] ?? null,
      city: data.agentArgs?.["city"] ?? null,
      cityCampaign: data.agentArgs?.["city_campaign"] ?? null,
      language: data.agentArgs?.["language"] ?? null,
    });
    const body = {
      agent_id: data.agentId,
      to_number: data.toNumber,
      country_code: data.countryCode ?? "91",
      agent_args: data.agentArgs ?? {},
    };
    return (await rayaFetch("/call", { method: "POST", json: body })) as Record<string, any>;
  });

// ---------- key status (does not expose the key) ----------
export const rayaKeyStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { requireSessionRead } = await import("./write-auth.server");
  await requireSessionRead();
  return { configured: Boolean(process.env.RAYA_API_KEY) };
});
