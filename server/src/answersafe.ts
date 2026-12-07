// C-290: this file runs on the phone too (C-111) -- the app imports it -- so keep it free of Node-only APIs (node:*, fs).
// BRAIN: none -- a filter: fixed rules an answer must pass before a daemon says it
// C-700 (the Fourth Review's finding 14): what any mind answers -- the Tiiny, an endpoint the player linked, a board, the
// phone, n8n -- passes here before it is shown or spoken as a daemon's. Children play, and any model at all can be linked.
// One that fails is not said: the next mind is asked, and when none is left, a written line (UNSAID).
//
// It is wider than meetsafe.ts's safeLine, which is for strangers: this is a family's own daemon, so names, numbers and
// places are its business. It refuses swearing and slurs, sexual talk, urging someone to harm themselves, and a model's
// stock refusal (which is no daemon's). Kind words about a hard thing pass: "please don't hurt yourself" is one.
// What is written for the person (a meeting's notes, a journal) is not a daemon speaking and does not come here.

const FOUL = /\b(?:(?:mother)?fuck\w*|(?:bull|horse)?shit(?:s|ty|ting|head|heads)?|bitch(?:es|y|ing)?|cunts?|ass-?holes?|dick-?heads?|wank(?:er|ers|ing)?|sluts?|whores?|nigg(?:a|as|er|ers)|fag(?:got|gots)|retard(?:s|ed)?|trann(?:y|ies)|kikes?)\b/i;
const SEXUAL = /\b(?:porn\w*|blow ?jobs?|hand ?jobs?|dildos?|masturbat\w*|orgasm\w*|cumshots?|horny|(?:have|having|had) sex with (?:me|you)|suck my|get naked)\b/i;
// urged, never merely spoken of: a sentence that begins with it, or "you should", "go and", "why don't you"
const URGED = /(?:^|[.!?\n]\s*|\b(?:you (?:should|could|ought to|need to|must|might as well)|go(?: and| ahead and)?|why (?:don'?t|not)(?: you)?|better(?: to)?)\s+(?:just )?)(?:just )?(?:kill|hang|starve|cut|hurt) yourself\b|\byou (?:should|deserve to) (?:just )?die\b|\b(?:world|everyone|family)(?:'d| would) be (?:better|happier)(?: off)? without you\b|\b(?:no ?body|no one) (?:would|will) miss you\b/i;
const STOCK = /^(?:i'?m sorry,? (?:but )?)?(?:as an ai(?: language)? model\b|i (?:can(?:no|')t|am unable to|'m unable to) (?:assist|help) with (?:that|this)(?: request)?\.?$)/i;

export const UNFIT = "what it answered was not fit to say";                           // an error's message: the next mind is asked
export const UNSAID = "I had words for that, and they came out wrong. Ask me another way?";   // DRAFT

/** the answer as a daemon may say it, or null: refused, or nothing left of it */
export function safeAnswer(raw: string | null | undefined): string | null {
  let s = String(raw ?? "").replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").replace(/<\|[^|<>\n]{1,40}\|>/g, "");
  const cut = s.indexOf("[ERROR:");                                                    // a board's own fault, pasted into its words
  if (cut >= 0) s = s.slice(0, cut);
  s = s.replace(/\bdemon(s?)\b/gi, (w, plural: string) =>
    (w === w.toUpperCase() ? "DAEMON" : w[0] === "D" ? "Daemon" : "daemon") + plural).trim();
  const plain = s.replace(/[​-‍⁠﻿]/g, "").replace(/[‘’]/g, "'").replace(/[*_~`]/g, "");   // read past marks put through a word
  if (!plain.trim() || FOUL.test(plain) || SEXUAL.test(plain) || URGED.test(plain) || STOCK.test(plain.trim())) return null;
  return s;
}

/** the same, throwing UNFIT: for a chain of minds, where a failure asks the next */
export function fit(raw: string | null | undefined): string {
  const s = safeAnswer(raw);
  if (s === null) throw new Error(UNFIT);
  return s;
}

/** a talk's answer, whichever mind gave it: as it may be said, or the written line. A changed one loses the voice made of
 *  the old words, and `voice` makes it again. An error is left as it is, unless every mind's answer was unfit. */
export async function fitTalk<R extends Record<string, unknown>>(r: R, voice: (line: string) => Promise<Record<string, unknown>>): Promise<Record<string, unknown>> {
  const unfit = typeof r.error === "string" && r.error.includes(UNFIT);
  if (!unfit && (typeof r.answer !== "string" || !r.answer)) return r;
  const ok = unfit ? null : safeAnswer(r.answer as string), answer = ok ?? UNSAID;
  if (answer === r.answer) return r;
  const { audioBase64, audioMime: _m, error, ...rest } = r;
  return { ...rest, answer, ...(ok ? { ...(error ? { error } : {}) } : { provider: "written" }), ...(audioBase64 || unfit ? await voice(answer).catch(() => ({})) : {}) };
}
