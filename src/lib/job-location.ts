// "Has full location" for a job post (Parth, 31 Dec 2026): more than the city. Blue Dots stores no address or PIN for a post,
// only a map point, so a post whose point is a city's centre (what a map gives for just "Lucknow") counts as city only.

/** City-centre points that many unrelated MSMEs share in the UP job posts (checked 31 Dec 2026: 6 to 40 MSMEs each). */
export const CITY_CENTRES: [city: string, lat: number, lng: number][] = [
  ["Ghaziabad", 28.66916, 77.45376], ["Ghaziabad", 28.67, 77.45],
  ["Noida", 28.53552, 77.39103], ["Noida", 28.57032, 77.32182],
  ["Lucknow", 26.84669, 80.94617],
  ["Kanpur", 26.44992, 80.33187],
  ["Varanasi", 25.31108, 82.98644], ["Varanasi", 25.31765, 82.97391],
  ["Gorakhpur", 26.76063, 83.37319],
  ["Jhansi", 25.44844, 78.56846],
];
// About 100 m: a shop this close to a city's centre point is told apart only by an address, which the data does not have.
const NEAR = 0.001;

/** The post has its own map point (not the default one, not 0,0). */
export function hasPoint(j: { lat?: number | null; lng?: number | null; is_default_geo?: boolean | null }): boolean {
  const a = Number(j.lat), b = Number(j.lng);
  return j.is_default_geo === false && j.lat != null && j.lng != null && Number.isFinite(a) && Number.isFinite(b) && !(a === 0 && b === 0);
}

/** A point that is only a city's centre. */
export const isCityCentre = (lat: number, lng: number) => CITY_CENTRES.some(([, a, b]) => Math.abs(lat - a) < NEAR && Math.abs(lng - b) < NEAR);

/** Has full location: its own map point, and not just a city's centre. */
export function hasFullLocation(j: { lat?: number | null; lng?: number | null; is_default_geo?: boolean | null }): boolean {
  return hasPoint(j) && !isCityCentre(Number(j.lat), Number(j.lng));
}
