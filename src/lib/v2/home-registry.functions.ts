import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Pilot only: live and draft seekers and jobs, and applications, per city instance for a period. */
export const getRegistryBrief = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ from: day, to: day, prevFrom: day, prevTo: day }).strict().parse(input))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("@/lib/write-auth.server");
    await requirePilot();
    const { loadRegistryBrief } = await import("./home-registry.server");
    return loadRegistryBrief(data);
  });
