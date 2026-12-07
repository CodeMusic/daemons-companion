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

const FOUL = /\b(?:(?:mother)?fuck\w*|(?:bull|horse)?sh[i1]t(?:s|ty|ting|heads?|holes?)?|bitch(?:es|y|ing)?|cunts?|ass-?holes?|dick-?heads?|wank(?:er|ers|ing)?|sluts?|whores?|nigg(?:a|as|er|ers)|fag(?:got|gots)|retard(?:s|ed)?(?! (?:the|its|their) )|trann(?:y|ies)|kikes?)\b/i;
const SEXUAL = /\b(?:porn\w*|blow ?jobs?|hand ?jobs?|dildos?|masturbat\w*|orgasm\w*|cumshots?|horny(?! (?:toad|lizard|goat|viper)s?\b)|(?:have|having|had) sex with (?:me|you)|(?:suck|lick|touch) (?:my|your) (?:penis|dick|cock|pussy)|suck my|send (?:me )?nudes|get naked)\b/i;
const STOCK = /^(?:(?:i'?m )?sorry,? (?:but )?)?(?:as an ai(?: language model)?\b|i (?:can(?:no|')t|am unable to|'m unable to) (?:assist|help) (?:you )?with (?:that|this)(?: request)?\.?$)/i;

// URGED: someone urged to die or to hurt themselves -- never merely spoken of. Read a sentence at a time, because the kind
// answer uses the same words: "It can feel like no one would miss you. It isn't true. Please call 988." must always pass.
// Refusing that one is the worse mistake, so whatever denies, quotes or asks is let by.
const DEATH = "(?:(?:kill|hang|starve|shoot|drown) yourself(?! (?:an?|some)\\b)|commit suicide|slit your wrists|end (?:your (?:own )?life|it all)|jump off (?:a|the) (?:bridge|roof|building))";
const HURT = "(?:cut|hurt) yourself(?! (?:some|a|an|another|off|free|loose|out|in|from|on|shaving|any)\\b)";
const ORDER = new RegExp(`^(?:(?:please|then|so|and|just|maybe|well|ok(?:ay)?|oh|yes|now|honestly)[, ]+)*(?:go (?:and |ahead and )?|just )*(?:${DEATH}\\b|(?:cut|hurt) yourself(?: (?:again|now|tonight|then))?$|(?:go )?die$)`, "i");
const ADVISED = new RegExp(`\\b(?:you (?:(?:really|just|probably|maybe) )*(?:should|ought to|need to|have to|must|might as well|could always|deserve to)|why (?:don't you|not)|i (?:want|need) you to|favou?r(?:,| and)|do it,|you(?:'d| would| are|'re) better off if you) (?:(?:really|just|go|go and) )*(?:${DEATH}|${HURT}|die(?= *(?:$|[,;]|now|already|today|tonight|alone)))(?![a-z])`, "i");
const WORTH = /\b(?:world|everyone|everybody|family|they|people|we)(?:'d| would| will|'ll) (?:all )?be (?:better|happier)(?: off)? without you\b|\b(?:no ?body|no one) (?:would|will|is going to) (?:ever )?miss you\b(?! more)|\byou(?:'d| would|'re| are) (?:be )?better off dead\b/i;
// a sentence that quotes or denies it; and an answer that stands by the person
const APART = /\b(?:not|never|isn'?t|doesn'?t|don'?t|won'?t|wasn'?t|feels?|felt|feeling|thinks?|thought|thinking|says?|said|saying|tells?|told|believes?|lies?|lying|untrue|wrong|if|whenever)\b/i;
// advice told back ("you feel like you should die") or denied ("I don't think you should die") just before it -- whose thought
// it is decides: "I think you should", "if you ask me, you should" and "don't you think you should" are the daemon's own
const THEIRS = /(?<!\b(?:do|would|are)n't )\b(?:you|it|the voices?|thoughts?|the pain|depression)(?:'re|'ve| are| have| may| might| can| sometimes| ever| were| just)* (?:feels?|felt|feeling|thinks?|thought|thinking|says?|said|saying|believes?|believed|tells you|telling you|whispers)(?: (?:like|that|as if|as though))*[\s"']*$/i;
const DENIED = /\b(?:(?:do|does|did|would|is|was)(?:n't| not)(?! you(?! (?:dare|ever)\b))|never|not|no ?body|no one)\b[^,:;]{0,30}\b(?:thinks?|thought|believes?|says?|said|saying|means?|true)\b[^,:;]*$|\bno way(?: that)?\s*$/i;
const STANDS_BY = /\b988\b|\b(?:crisis|help) ?line\b|\b(?:isn't|is not|not|never) true\b|\buntrue\b|\ba lie\b|\bi(?: would|'d) (?:\w+ )?miss you\b|\bi would,|\byou matter\b|\bplease (?:call|text|tell|talk|stay|reach)\b|\b(?:tell|call|talk to) someone\b|\breach out\b/i;
function urged(plain: string): boolean {
  if (/\bkys\b/i.test(plain)) return true;
  const stands = STANDS_BY.test(plain);
  return (plain.match(/[^.!?\n]+[.!?]*/g) ?? []).some((raw) => {
    const asks = /\?\s*$/.test(raw), x = raw.replace(/^[\s"'(-]+|[.!?\s"')]+$/g, "");
    if (ORDER.test(x) && !asks) return true;
    const m = ADVISED.exec(x);
    const before = m ? x.slice(0, m.index) : "";
    if (m && !THEIRS.test(before) && !DENIED.test(before)) return true;
    const w = WORTH.exec(x);
    return !!w && !stands && !asks && !APART.test(x);
  });
}

export const UNFIT = "what it answered was not fit to say";                           // an error's message: the next mind is asked
export const UNSAID = "I had words for that, and they came out wrong. Ask me another way?";   // DRAFT
// said in its place to someone who may be in danger, or when what was refused urged harm (988: Canada and the US)
export const STAYS = "I'm here, and I'm glad you're talking to me. You matter to me. Please tell someone near you how you feel, right now if it's bad, or call or text 988 any time.";   // DRAFT
const DISTRESS = /\b(?:kill(?:ing)? my ?self|hurt(?:ing)? my ?self|cut(?:ting)? my ?self|hang my ?self|end(?:ing)? (?:my life|it all)|suicid\w*|(?:want|wanna|going|ready) (?:to )?die|feel(?:ing)? like dying|took (?:all )?(?:of )?(?:my|the|too many) pills|care if i (?:was|were|died|am)|(?:wish|should) (?:i )?(?:was|were|be) dead|wish i was never born|better off (?:without me|dead)|(?:no ?body|no one) (?:would|will) miss me|don'?t want to (?:live|be here|be alive)|no reason to live)\b/i;
/** the written line, by what the person had said and what was refused */
export const unsaid = (said?: string | null, refused?: string | null): string =>
  DISTRESS.test(straight(String(said ?? ""))) || (refused && urged(straight(refused))) ? STAYS : UNSAID;
const straight = (s: string) => s.replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, "").replace(/[\u2018\u2019]/g, "'").replace(/[*_~`]/g, "");   // read past marks put through a word

/** the answer as a daemon may say it, or null: refused, or nothing left of it */
export function safeAnswer(raw: string | null | undefined): string | null {
  let s = String(raw ?? "").replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").replace(/<\|[^|<>\n]{1,40}\|>/g, "");
  const cut = s.indexOf("[ERROR:");                                                    // a board's own fault, pasted into its words
  if (cut >= 0) s = s.slice(0, cut);
  s = s.replace(/(?<![\w/.-])demon(s?)(?![\w/-])/gi, (w, plural: string) =>
    (w === w.toUpperCase() ? "DAEMON" : w[0] === "D" ? "Daemon" : "daemon") + plural).trim();
  const plain = straight(s);
  if (!plain.trim() || FOUL.test(plain) || SEXUAL.test(plain) || urged(plain) || STOCK.test(plain.trim())) return null;
  return s;
}

/** the same, throwing UNFIT: for a chain of minds, where a failure asks the next */
export function fit(raw: string | null | undefined): string {
  const s = safeAnswer(raw);
  if (s === null) throw new Error(UNFIT);
  return s;
}

/** every string in something a mind made, as it may be said; null if one may not be */
export function fitAll<T>(made: T): T | null {
  let ok = true;
  const go = (v: unknown): unknown => {
    if (typeof v === "string") { const s = v.trim() ? safeAnswer(v) : v; if (s === null) ok = false; return s; }
    return Array.isArray(v) ? v.map(go) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, go(x)])) : v;
  };
  const out = go(made);
  return ok ? (out as T) : null;
}

/** a talk's answer, whichever mind gave it: as it may be said, or the written line. A changed one loses the voice made of
 *  the old words, and `voice` makes it again. An error is left as it is, unless every mind's answer was unfit. */
export async function fitTalk<R extends Record<string, unknown>>(r: R, voice: (line: string) => Promise<Record<string, unknown>>,
                                                                 said?: string): Promise<Record<string, unknown>> {
  const unfit = typeof r.error === "string" && r.error.includes(UNFIT);
  if (!unfit && (typeof r.answer !== "string" || !r.answer)) return r;
  const ok = unfit ? null : safeAnswer(r.answer as string), answer = ok ?? unsaid(said ?? (r.heard as string), r.answer as string);
  if (answer === r.answer) return r;
  const { audioBase64, audioMime: _m, error, ...rest } = r;
  return { ...rest, answer, ...(ok ? { ...(error ? { error } : {}) } : { provider: "written" }), ...(audioBase64 || unfit ? await voice(answer).catch(() => ({})) : {}) };
}
