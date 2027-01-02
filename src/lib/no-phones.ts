/** Free text without phone numbers: Indian mobiles (with or without +91, split 5 + 5), landlines with an STD code, and any run of 10+ digits. */
export const noPhones = (t: string) =>
  t.replace(/(?:\+?91[\s-]?)?(?<![0-9])[6-9][0-9]{4}[\s-]?[0-9]{5}(?![0-9])|(?<![0-9])0[0-9]{2,4}[\s-][0-9]{6,8}(?![0-9])|[0-9]{10,}/g, " ");

/** Text typed by an employer or a job seeker, ready to show: no phone numbers, single spaces. */
export const shownText = (t: string | null | undefined) => noPhones(t ?? "").replace(/\s+/g, " ").trim();
