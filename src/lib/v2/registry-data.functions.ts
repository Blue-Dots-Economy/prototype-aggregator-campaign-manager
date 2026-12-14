import { createServerFn } from "@tanstack/react-start";

const instanceInput = (d: { instance: string }) => {
  if (!d || !["UP", "KA"].includes(d.instance)) throw new Error("Invalid scope");
  return { instance: d.instance };
};

async function pilotInstance(instance: string) {
  const { requirePilot } = await import("@/lib/write-auth.server");
  await requirePilot();
  const { requireV2Pilot } = await import("@/lib/bluedots-v2.server");
  return requireV2Pilot(instance);
}

/** Pilot only: completeness per set of 50 live seekers, per coordinator. */
export const fetchRegistrySets = createServerFn({ method: "POST" })
  .inputValidator(instanceInput)
  .handler(async ({ data }) => {
    const instance = await pilotInstance(data.instance);
    const { loadRegistrySets } = await import("./registry-data.server");
    return loadRegistrySets(instance);
  });

/** Pilot only: live seekers per wanted role, for Supply and demand. */
export const fetchSeekerRoles = createServerFn({ method: "POST" })
  .inputValidator(instanceInput)
  .handler(async ({ data }) => {
    const instance = await pilotInstance(data.instance);
    const { loadSeekerRoles } = await import("./registry-data.server");
    return loadSeekerRoles(instance);
  });
