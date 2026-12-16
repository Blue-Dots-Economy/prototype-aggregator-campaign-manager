// Pure. What happened on one answered call, for the Bot doctor: the bot's own drop reason when it
// recorded the person's answer, else how far the call got (calls.end_stage, from the transcript).
// raya_calls.end_stage labels (step 1 fills end_stage from the transcript).
const END_STAGE_LABEL = {
  voicemail: "Voicemail or carrier message",
  no_words: "Said nothing after hello",
  opening: "Left during the bot's opening",
  short_talk: "Talked under a minute",
  talk: "Talked a minute or more",
} as const;

export const OUTCOMES = [
  "no_words",
  "opening",
  "voicemail",
  "short_talk",
  "talk",
  "not_interested",
  "wrong_person",
  "other_language",
  "callback",
  "unknown",
] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_TEXT: Record<Outcome, string> = {
  ...END_STAGE_LABEL,
  not_interested: "Not interested",
  wrong_person: "Wrong person",
  other_language: "Spoke another language",
  callback: "Asked to be called later",
  unknown: "No transcript yet",
};

/** Outcomes that point at the bot or the line, not the person's choice (alerted on). */
export const PROBLEMS: Outcome[] = ["no_words", "opening", "voicemail"];

/** Outcome shares the change test watches (issues.server.ts shifts), alerted when they rise. */
export const WATCHED: Outcome[] = [...PROBLEMS, "wrong_person", "other_language"];

/** SQL for the outcome of a calls row aliased `c` (same order as above: the person's answer wins). */
export const OUTCOME_SQL = `CASE
  WHEN c.end_stage = 'voicemail' OR c.drop_reason = 'Voicemail' THEN 'voicemail'
  WHEN c.drop_reason IN ('Wrong number', 'Wrong person') OR c.drop_reason LIKE 'Not a student%'
    OR c.drop_reason LIKE 'Proxy answered%' THEN 'wrong_person'
  WHEN c.drop_reason IN ('Said not looking', 'Already employed', 'Not looking', 'Not interested',
    'Requested to be placed on Do Not Call list') THEN 'not_interested'
  WHEN c.drop_reason LIKE 'Language barrier%' THEN 'other_language'
  WHEN c.drop_reason IN ('Asked to call later', 'Said busy') THEN 'callback'
  WHEN c.end_stage IN ('no_words', 'opening', 'short_talk', 'talk') THEN c.end_stage
  ELSE 'unknown' END`;

