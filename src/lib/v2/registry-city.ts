export type City = "Ghaziabad" | "Hubli-Dharwad";
export const CITY_INSTANCE: Record<City, "UP" | "KA"> = { Ghaziabad: "UP", "Hubli-Dharwad": "KA" };
export const cityFor = (district?: string | null): City => (/hubli|dharwad|karnataka|^ka$/i.test(district ?? "") ? "Hubli-Dharwad" : "Ghaziabad");
