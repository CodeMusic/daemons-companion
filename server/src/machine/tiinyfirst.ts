// BRAIN: thalamus (relay, gate) -- the Tiiny first, then endpoints, phones and boards; holds what fits none
// C-249 (the user, 2026-11-03: "if someone has tiiny set up, that generally will be used for all the local-cloud ai
// options"): the house's AI work goes to the Tiiny first whenever one is set up and answering -- every talk, every
// write-up, every hearing and every voice the House does (the INDEX read aloud, the GUIDE, meetings, dreams, commands)
// -- and to the house's own boards, as before, when it is away, silent or fails. One place, so no caller is missed.
//
// The House is wrapped, not rewritten: its methods are kept and called on any failure. No node: imports.
import { hearAs } from "./hotwords.js";
import { GUIDE_SETUP, guideQuestion } from "../library/guideask.js";
import type { House, TalkAnswer, TalkAsk } from "./house.js";
import { persona } from "./house.js";
import { homeModel, STOPPED, tiinyChat, tiinyHear, tiinyHeard, tiinySpeak, type TiinyAt, type WriteJob } from "./tiiny.js";
import { INDEX_VOICE, voiceRecipe } from "../psyche/voices.js";   // C-387: the INDEX's voice is a character, kept with the others
import { fit, UNFIT } from "../answersafe.js";   // C-700
import { TIERS } from "./endpointprobe.js";   // C-706
import { atHome, chatOn, type EndpointNow } from "./endpoints.js";   // C-280 (1)
import { MindQueue } from "./mindqueue.js";   // C-689
import { choose, MIND_POWER, NOTHING, order, sense, think, type Mind, type Organ, HEDGE_QUICK_MS } from "./thoughtroute.js";   // C-360; C-480

export type TiinyNow = () => { at: TiinyAt; model: string; quick?: string; held?: string[] } | null;   // null: not set up, or not answering now
// model: the background thinker; quick: the foreground one (tiiny.ts), the background one when not given

/** C-779: whether what this thinker is asked under this model stays at home -- by its address, and by the model's name. */
export const staysWith = (t: { at: TiinyAt; held?: string[] }, model: string) =>
  (!t.at.url || atHome(t.at.url)) && homeModel(model, t.held ?? []) === model;

// C-280 (1): the player's ENDPOINTS follow the Tiiny, in the order given, before the boards -- each one more mind in the
// chain. homeOnly: THE MIND's "only at home" ring (C-307), which skips any endpoint off the house's networks.
export type EndpointsNow = (homeOnly: boolean) => EndpointNow[];

// C-360: the household's phones that lend their thinking (THE MESH), each asked through the hub; and how many thoughts a
// mind holds now (THE MIND AT WORK's ledger), so a busy mind is passed for a freer one
// C-543: `reads`, the longest writing it can be given (a phone's model: PHONE_WRITE_MOST); `night`, those that lend MEMORY
// C-795: `far`, out of the house just now (it would be reached by the relay); `home`, what must not be taken if it has gone out since
export type PhonesNow = (night: boolean) => { name: string; reads?: number; night?: boolean; far?: boolean; ask: (system: string, user: string, most: number, signal?: AbortSignal, home?: boolean) => Promise<string> }[];
export function preferTiiny(house: House, now: TiinyNow, indexRecipe: () => string = () => INDEX_VOICE,
                            others: EndpointsNow = () => [], phones: PhonesNow = () => [], holds: (mind: string) => number = () => 0,
                            choosing: () => boolean = () => false): House {   // C-480: THE MIND's "let the daemon choose its mind"
  const was = { talk: house.talk.bind(house), voice: house.voice.bind(house), transcribe: house.transcribe.bind(house),
                write: house.write.bind(house) };
  const anyWas = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(house), "any")!.get!.bind(house);
  Object.defineProperty(house, "any", { get: () => anyWas() || !!now() || others(false).length > 0 });

  // C-781: the thinker to ask -- for what must stay home, only by a name that does (tiiny.ts homeModel); null, none
  const thinker = (homeOnly: boolean) => {
    const t = now();
    if (!t || !homeOnly) return t;
    if (t.at.url && !atHome(t.at.url)) return null;            // a Tiiny's address may be given anywhere
    const model = homeModel(t.model, t.held ?? []), quick = homeModel(t.quick || t.model, t.held ?? []);
    return model || quick ? { ...t, model: model || quick, quick: quick || model } : null;
  };

  house.talk = async (a: TalkAsk, deadlineMs?: number | null): Promise<TalkAnswer> => {
    let unfit = false;                                          // C-795: words came, and were not fit to say
    const t = now(), th = thinker(!!a.home), eps = others(!!a.home);   // t hears and speaks, th thinks
    if (t || eps.length) try {
      const heard = !a.text?.trim() && a.wav ? (t?.at.asr && near(!!a.home) ? await tiinyHear(t.at, a.wav) : null) ?? hearAs(await was.transcribe(a.wav)) : null;   // C-369
      const text = (a.text?.trim() || heard || "").trim();
      if (text) {
        const system = a.fixed ? a.fixed.setup : a.guide ? GUIDE_SETUP : persona(a, text, true);   // C-303: the record and its own telling, both
        const said = a.fixed ? a.fixed.question : a.guide ? guideQuestion(a.guide(text, 700), text, a.book) : text;
        const history = a.fixed || a.guide ? [] : a.history, most = a.guide ? 220 : 90;
        const recipe = a.voice || voiceRecipe({ types: a.daemon.types, category: a.daemon.category });
        // the foreground: someone is waiting -- the quick thinker, thinking off; then each endpoint in turn
        const minds: { provider: string; ask: () => Promise<string> }[] = [
          ...(th ? [{ provider: `tiiny:${th.quick || th.model}`, ask: () => tiinyChat(th.at, th.quick || th.model, system, history, said, fetch, 30_000, most) }] : []),
          ...eps.map((n) => {                                       // C-706: a small one is given a shorter self, less talk, a shorter answer
            const tier = n.e.probe ? TIERS[n.e.probe.tier] : null, own = !a.fixed && !a.guide;
            const self = tier && !tier.roomy && own ? persona(a, text, false) : system;
            const past = tier ? history.slice(-tier.turns) : history;
            return { provider: `endpoint:${n.e.name}:${n.model}`,
                     ask: () => chatOn(n.e, n.model, self, past, said, fetch, 30_000, own && tier ? Math.min(most, tier.answer) : most) };
          }),
        ];
        for (const m of minds) {
          const start = Date.now();
          let answer: string;
          try { answer = fit(await m.ask()); } catch (e) { unfit ||= (e as Error)?.message === UNFIT; continue; }   // C-700: unfit to say is a failure too
          // the Tiiny's voice if it has one; an endpoint's words said by the house (the Tiiny's voice first, then a board's)
          const v = !a.speak ? null : m.provider.startsWith("tiiny:") ? (t?.at.tts ? await tiinySpeak(t.at, answer, recipe) : null)
                                    : await house.voice(answer, recipe, !!a.home).catch(() => null);
          return { answer, heard, audio: v?.audio ?? null, provider: m.provider, firstMs: Date.now() - start };
        }
      }
    } catch { /* the house's boards, as before */ }
    if (!unfit) return was.talk(a, deadlineMs);
    try { return await was.talk(a, deadlineMs); } catch (e) { throw Object.assign(e as Error, { unfit }); }   // C-795: the same failure, marked: a chat is never met with silence
  };
  // C-303: a reading is in the INDEX's voice unless it comes with a recipe -- a daemon telling of itself, in its own
  // C-795: `home`, and a Tiiny whose address is out in the world neither says nor hears it
  const near = (home: boolean) => { const t = now(); return t && home && !atHome(t.at.url) ? null : t; };
  // C-360: a voice and an ear through the router (thoughtroute.ts sense) -- the Tiiny first while it answers, the
  // house's module after; a Tiiny whose last three failed rests ten minutes behind the module rather than before it
  house.voice = async (text: string, recipe?: string, home = false) => {
    const t = near(home), organs: Organ<{ audio: Uint8Array; provider: string }>[] = [];
    if (t?.at.tts) organs.push({ name: "the Tiiny's voice", power: MIND_POWER.tiiny, ask: async () => {
      const v = await tiinySpeak(t.at, text, recipe || indexRecipe());
      return v ? { audio: v.audio, provider: `tiiny:${t.at.tts}` } : null; } });
    organs.push({ name: "the house's voice", power: MIND_POWER.module, ask: () => was.voice(text, recipe) });
    return (await sense("voice", organs))?.value ?? null;
  };
  house.transcribe = async (wav: Uint8Array, signal?: AbortSignal, home = false) => {   // C-518 night 8: signal stops it, at either ear
    const t = near(home), organs: Organ<string>[] = [];
    // silence is an answer, not a fault (C-360's review): NOTHING asks the next ear without counting against this one
    if (t?.at.asr) organs.push({ name: "the Tiiny's ear", power: MIND_POWER.tiiny, ask: async () => {
      const heard = await tiinyHeard(t.at, wav, fetch, 120_000, signal);
      return heard == null ? null : heard || NOTHING; } });
    organs.push({ name: "the house's ear", power: MIND_POWER.module, ask: async () => {
      const heard = await was.transcribe(wav, signal);
      return heard == null ? null : heard ? hearAs(heard) : NOTHING; } });   // C-369: whichever ear heard it
    return (await sense("hear", organs, { stopped: () => !!signal?.aborted }))?.value ?? null;
  };
  const MODULE_WRITE_MOST = 1800, PHONE_WRITE_MOST = 9000;   // characters, system and user together
  const WAIT_STEP_MS = 30_000, WAIT_MOST_MS = 60 * 60_000;   // C-480: a job waiting for a fitting mind looks again each half minute, an hour at most
  // C-360: every mind that can write it, in order of its score now (ai/thoughtroute.ts) -- the Tiiny, the player's
  // endpoints, the household's phones that lend, the house's module -- the next asked if one fails; hedged when someone
  // is waiting. C-319: job.by names each mind as it is tried, job.fell each failure; stopped from THE MIND AT WORK, no
  // other mind is asked.
  // C-670 (the user, 2026-12-04: "Yes, always home"): the person's own write-up reaches home minds only, choosing on or off
  // C-689: every write-up is counted on the mind doing it, so work that needs a strong mind can wait for a busy one
  const queue = new MindQueue(), machine = (m: Mind) => m.on ?? m.name;
  const counted = (m: Mind): Mind => ({ ...m, ask: async () => { const done = queue.hold(machine(m)); try { return await m.ask(); } finally { done(); } } });
  // the strong minds alone, once there is one: those at home first, and one in the world only if they fail
  const ableTo = (minds: Mind[], job?: WriteJob): Mind[] => {
    const strong = job?.strong ? minds.filter((m) => m.strong) : [];
    return strong.length ? strong : minds;
  };
  const homeFirst = (minds: Mind[]) => [...minds.filter((m) => m.home !== false), ...minds.filter((m) => m.home === false)];
  const homeOnly = (job?: WriteJob) => !!job?.private || job?.ring === "home";
  house.write = async (system: string, user: string, maxTokens = 400, job?: WriteJob) => {
    let minds = ableTo(mindsFor(system, user, maxTokens, job), job);
    const fits = system.length + user.length <= MODULE_WRITE_MOST;
    if (!minds.length && !(choosing() && homeOnly(job))) throw new Error("too long for the house's module, and no other mind answered");   // DRAFT
    // C-480: the daemon chooses -- and, when no mind fits now, the job waits for one (LATER), saying so, then goes on
    if (choosing()) {
      const want = { quick: !!job?.quick, size: system.length + user.length, private: homeOnly(job) };
      let chosen = choose(minds, holds, want), said = false;
      for (const until = Date.now() + WAIT_MOST_MS; !chosen.length; chosen = choose(minds, holds, want)) {
        if (job?.signal?.aborted) throw new Error(STOPPED);
        if (Date.now() > until) throw new Error("no fitting mind came free within the hour");                  // DRAFT
        if (!said) { job?.by?.("LATER: waiting for a fitting mind"); said = true; }                          // DRAFT
        await new Promise<void>((ok) => {                       // a stop ends the wait at once
          const t = setTimeout(ok, WAIT_STEP_MS);
          job?.signal?.addEventListener("abort", () => { clearTimeout(t); ok(); }, { once: true });
        });
        minds = ableTo(mindsFor(system, user, maxTokens, job), job);
      }
      minds = chosen;
    } else minds = order(homeOnly(job) ? minds.filter((m) => m.home !== false) : minds, holds);   // a second wall
    if (job?.homeFirst) minds = homeFirst(minds);
    let turn: (() => void) | null = null;
    if (job?.strong && minds[0]?.strong) {                     // C-689: the best that is free, or a place in the best one's queue
      minds = homeFirst(minds);
      let first = minds[0];
      for (const until = Date.now() + WAIT_MOST_MS; ;) {
        const near = minds.filter((m) => (m.home !== false) === (minds[0].home !== false));
        first = near.find((m) => !queue.busy(machine(m))) ?? near[0];
        const waits = queue.busy(machine(first));
        if (waits) job.waits?.(machine(first));
        turn = await queue.turn(machine(first), Math.max(0, until - Date.now()), job.signal);
        if (job.signal?.aborted) { turn?.(); throw new Error(STOPPED); }
        if (!turn) throw new Error(`${machine(first)} did not come free within the hour`);   // DRAFT
        if (!waits) break;
        job.waits?.(null);
        // the house may have changed while it waited (a mind marked GOES OUT, forgotten, given another model): each is read again
        const fresh = mindsFor(system, user, maxTokens, job).filter((m) => m.strong && (!homeOnly(job) || m.home !== false));
        minds = homeFirst(minds.flatMap((m) => fresh.find((x) => x.name === m.name) ?? []));
        const still = minds.find((m) => m.name === first.name);
        if (still) { first = still; break; }
        turn(); turn = null;
        if (!minds.length) throw new Error("no strong mind answered");   // DRAFT
      }
      const given = turn!;
      minds = [{ ...first, ask: () => first.ask().finally(given) }, ...minds.filter((m) => m !== first)];
    }
    try {
      return (await think(minds, {
        hedgeMs: job?.quick && !job.homeFirst ? job.hedgeMs ?? HEDGE_QUICK_MS : undefined,
        tried: (name) => job?.by?.(name),
        fell: (_n, e) => { if (!job?.signal?.aborted) job?.fell?.((e as Error)?.message?.slice(0, 80) || "failed"); },
        stopped: () => !!job?.signal?.aborted,
      })).text;
    } catch (e) {
      if (job?.signal?.aborted) throw new Error(STOPPED);
      if (job?.strong && minds[0]?.strong) throw new Error("no strong mind answered");   // C-689, DRAFT
      if (!fits) throw new Error("too long for the house's module, and no other mind answered");   // DRAFT
      void e;
      return null;                                             // as before: the module, last, may have nothing to say
    } finally { turn?.(); }
  };
  // every mind that could take this write now (C-360), each marked home or not and paid or not (C-480)
  function mindsFor(system: string, user: string, maxTokens: number, job?: WriteJob): Mind[] {
    const t = (job?.homeFirst ? thinker(true) : null) ?? thinker(homeOnly(job)), minds: Mind[] = [];
    // C-779: a mind in the world is asked `away` in place of what was asked, and counts as one that is not home
    const out = (stays: boolean) => job?.away !== undefined && !stays;
    const given = (stays: boolean) => (out(stays) ? job!.away! : user), mark = (stays: boolean) => (out(stays) ? { home: false } : {});
    const big = !t || staysWith(t, t.model), small = !t || staysWith(t, t.quick || t.model);
    // the background: a write-up nobody stands waiting for -- the big thinker, thinking on, minutes allowed;
    // C-338: job.quick -- someone stands waiting (a daemon at its easel): the quick thinker, thinking off, as a talk is
    if (t) minds.push({ name: "the Tiiny", power: MIND_POWER.tiiny, strong: true, ...mark(job?.quick ? small : big), ask: () => job?.quick
      ? tiinyChat(t.at, t.quick || t.model, system, [], given(small), fetch, 90_000, maxTokens, false, false, job)
      : tiinyChat(t.at, t.model, system, [], given(big), fetch, 300_000, maxTokens, true, false, job) });
    // C-360: a write-up's big thinker may be away (the Tiiny answered 404 for it, 2026-11-14) -- its quick one is a mind too
    if (t && !job?.quick && t.quick && t.quick !== t.model)
      minds.push({ name: "the Tiiny (quick)", on: "the Tiiny", power: MIND_POWER.tiiny - 5, strong: true, ...mark(small), ask: () => tiinyChat(t.at, t.quick!, system, [], given(small), fetch, 120_000, maxTokens, false, false, job) });
    // C-518 night 7, C-670: a write asked for at home, or the person's own, reaches home minds only, the house's choosing on or off
    const ends = others(homeOnly(job)), near = job?.homeFirst ? others(true) : [];   // C-779: one that has a home name is asked by it
    for (const n of ends.map((x) => near.find((y) => y.e.id === x.e.id) ?? x))   // C-280 (1): no thinking budget asked of a stranger's model
      minds.push({ name: n.e.name, power: MIND_POWER.endpoint, home: n.home, paid: !n.home,
                   strong: !n.e.probe || n.e.probe.tier === "M" || n.e.probe.tier === "L",   // C-706: one its trial found small is no strong mind
                   ask: () => chatOn(n.e, n.model, system, [], given(n.home), fetch, 120_000, maxTokens, false, job) });
    for (const p of phones(!!job?.night)) if (!(p.far && homeOnly(job)) && system.length + user.length <= (p.reads ?? PHONE_WRITE_MOST))   // a phone's on-device model holds about this much
      minds.push({ name: p.name, power: p.night ? MIND_POWER.host : MIND_POWER.phone, ...mark(!p.far),
                   ask: () => p.ask(system, given(!p.far), maxTokens, job?.signal, homeOnly(job) || (job?.away !== undefined && !p.far)) });
    // the module's window is small: a write longer than it holds is never sent to fail there ("The input content exceeds
    // the maximum length supported by the model", a dream's telling, 2026-11-12)
    const fits = system.length + user.length <= MODULE_WRITE_MOST;
    if (fits) minds.push({ name: "the house's module", power: MIND_POWER.module, ask: async () => {
      if (job?.away === undefined) return (await was.write(system, user, maxTokens, job)) ?? "";
      const here = await was.write(system, user, maxTokens, { ...job, private: true }).catch(() => null);   // C-779: the modules at home, then any
      return here || ((await was.write(system, job.away, maxTokens, job)) ?? "");
    } });
    return minds.map(counted);
  }
  return house;
}
