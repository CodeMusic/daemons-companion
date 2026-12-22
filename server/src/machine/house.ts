// BRAIN: host house-ax630c (cortex.language, cortex.auditory, cortex.motor) -- one talk a module
// C-180 (HUB.md Phase 5): the modules in the house -- the hub's Module LLM on its own link, a standalone AX630 board on
// the network, any more found later -- each one more worker for the daemons' talk. Thinking, voice and hearing all on
// the module, so a talk never leaves the house. Which modules there are is the store's `ai.modules` (written by whatever
// finds them: the hub's discovery, or by hand); what each can do is learned from its own /v1/models, never assumed.
//
// One talk at a time on each module (one small model; a second waits rather than slowing the first). A talk asks the
// first idle module, one already set up as this daemon before the others; one that fails at once hands it to the next
// (C-197: the Module LLM and the Compute Kit). With none idle, or no first words within the deadline, it is LATE and the
// caller takes it elsewhere (n8n, the way it goes today). No node: imports -- the words and the WAV are plain bytes.
import { fit } from "../answersafe.js";   // C-700
import { chat, hear, LATE, listModels, pickModels, speak, type ModuleModel } from "./module.js";
import type { StackFlow, Thought } from "./stackflow.js";
import { atHome } from "./endpoints.js";
import type { WriteJob } from "./tiiny.js";   // C-319 next
import { GUIDE_SETUP, guideQuestion } from "../library/guideask.js";   // C-209
import { shortSelf } from "../damagotchi/self.js";   // C-252: the one short self

export type ModuleAt = { url: string; name: string; found?: string };
export type TalkAsk = {
  text?: string; wav?: Uint8Array;                        // what was said: words, or a 16 kHz WAV to hear
  history: { said: string; answer: string }[];
  daemon: { nickname: string; name?: string; types?: string; category?: string; entry?: string;
            said?: string;                                  // C-303: what it says of itself (species.json `said`)
            level?: number | null; mood?: string; fed?: string; dream?: string };   // the user, 2026-10-28: its game, so they can ask
  voice?: string;                                           // the recipe it speaks in (voices.ts), its own; else made from its type
  day?: { day: string; theme?: string; cue?: string } | null;
  season?: string;
  goal?: { goal: string; step: string } | null;
  speak: boolean;
  guide?: (heard: string, chars?: number) => string;      // C-209: asked of a book -- its pages nearest what was heard (guidePages), cut to chars
  book?: string;                                          // which book: THE GUIDE (the default), THE SUBTLE LAYER (C-229)
  fixed?: { setup: string; question: string };            // C-220: a fixed setup (one thinker for every meeting) and this turn's question
  speech?: string;                                        // C-572: in a body, the words its daemon has learned, and how it is to use them
  home?: boolean;                                         // C-307: THE MIND's "only at home" ring -- no endpoint off the house's networks
};
export type TalkAnswer = { answer: string; heard: string | null; audio: Uint8Array | null; provider: string; firstMs: number | null };

export const DEADLINE_MS = 2000;                          // item 4: no first words by then, and the talk goes elsewhere
const MODELS_MS = 60_000;                                 // what a module holds, asked again after a minute

const kept = (raw: string | null): ModuleAt[] => {
  try {
    const list = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? list.filter((m) => m && typeof m.url === "string" && /^https?:\/\//.test(m.url))
      .map((m) => ({ url: m.url.replace(/\/+$/, ""), name: typeof m.name === "string" && m.name ? m.name : new URL(m.url).host,
                     ...(typeof m.found === "string" ? { found: m.found } : {}) })) : [];
  } catch { return []; }
};
export const modulesIn = (get: (k: string) => string | null) => kept(get("ai.modules"));
export function checkModules(list: unknown): ModuleAt[] | string {
  if (!Array.isArray(list)) return "modules is a list of {url, name}";
  const ok = kept(JSON.stringify(list));
  return ok.length === list.length ? ok : "each module needs a url (http://...) and may have a name";
}

// A daemon's turn, for a model with a short window: who it is, the day, and a sentence or two (DRAFT: the companion's
// own words to the model, never shown)
// Who the daemon is, for one talk -- sent at the head of the user's own message, never as the system message: M5's
// plugin keeps a pooled client's FIRST system prompt for every later talk (the hardware lane, 2026-10-28: a daemon
// answered as the benchmark's ROVERCUB), so the system message is the same every time (TALK_SYSTEM) and this rides with
// each question. Short: qwen2.5-0.5B's window is small -- under ~350 tokens, the question included.
// Short on purpose: M5's plugin sets a pooled client up with the first system message it sees, and on the module a long
// one (50 words) leaves that client answering nothing, for good, until its services restart; 15 words answer (2026-10-28)
export const TALK_SYSTEM = "You are a character in the game DAEMONS. Become who the note in brackets describes.";
// C-303 (DAEMONS T-522): a daemon with a telling of its own is given THAT in place of its INDEX entry -- shorter, and
// already in the first person, which a 0.5B continues better than a record about "it". `roomy` (the Tiiny, a thinker
// with the window for it) is given both: the record, then how it speaks of itself.
export function persona(a: TalkAsk, heard = "", roomy = false): string {
  if (a.guide) return `${GUIDE_SETUP} From ${a.book ?? "THE GUIDE"}: ${a.guide(heard)}`;   // C-209: a book answers, not the daemon (its pages, a.guide)
  // C-252's rest: the one short self (self.ts shortSelf). Said positively, never the word AI: a 0.5B loses the "never" and
  // keeps the word (the hardware lane, 2026-10-28); the style rides here, not in the system message (a long system message
  // at a pooled client's setup made every answer empty); the name said again at the end, the 0.5B drifts from it
  return shortSelf({ ...a.daemon, day: a.day, season: a.season, goal: a.goal }, roomy) + (a.speech ? ` ${a.speech}` : "");
}
// The persona a thinker is set up with: what changes within a day (mood, fed and watered, the goal's next step) left out,
// so one daemon's thinker is set up about once a day rather than at every meal
const steady = (a: TalkAsk): TalkAsk => ({ ...a, goal: null, daemon: { ...a.daemon, mood: undefined, fed: undefined } });
// the user's message as the module is sent it: who it is, then what they said
export const askedAs = (a: TalkAsk, said: string) => `[${persona(a, said)}]\nThey say: ${said.slice(0, 500)}`;

type Held = { at: number; llm?: string; tts?: string; stt?: string; error?: string };

const HEAR_MS = 8000, DEAF_MS = 10 * 60_000;
const wide = (model: string) => /p256/i.test(model);  // a thinker with room: 256 tokens a turn, not ~128
const SAY_SENTENCES = 2;                                  // a talk's answer: two sentences, then spoken (HUB.md Phase 5 item 3)
const MINDS = 2;
const WARM_KEEP_MS = 30 * 60_000;                         // a thinker talked to this lately is not let go to warm another
export type Mind = { gen: number; held: { key: string; work: string; used: number }[] };                                           // thinkers alive on a module at once: the llm unit's two slots
export type Faults = { empty: number; taskFull: number; garbled: number; last: { kind: string; at: string } | null };
class SettingUp extends Error {}                                // LATE, the thinker being set up behind it

export class House {
  // C-180: the module's signs of leaked task slots (empty answers, "task full") and garbled words, counted since the
  // server started -- in /api/talk/settings health, so the hardware lane knows when a watchdog is due
  readonly faults: Faults = { empty: 0, taskFull: 0, garbled: 0, last: null };
  private fault(kind: "empty" | "taskFull" | "garbled") { this.faults[kind]++; this.faults.last = { kind, at: new Date(this.now()).toISOString() }; }
  private deafUntil = new Map<string, number>();
  private deaf(url: string) { return (this.deafUntil.get(url) ?? 0) > this.now(); }
  private busy = new Set<string>();
  private held = new Map<string, Held>();
  // thinker: a module's StackFlow (ai/stackflow.ts, given by api.ts), where its persona can reach the model; none, or one
  // that cannot be reached, and the OpenAI plugin thinks as before (a stand-in server, the tests)
  // kept: the thinkers this server set up, remembered across its restarts (a deploy), so they are taken up again rather
  // than let go and set up anew -- each setup leaks the module's llm unit ~26 files that only its restart gives back
  // (the hardware lane, 2026-10-28: 63 -> 169 in five minutes of setups; pauses clean)
  constructor(private modules: () => ModuleAt[], private now = () => Date.now(), private thinker?: (m: ModuleAt) => StackFlow | null,
              private kept?: { load: (url: string) => Mind["held"]; save: (url: string, held: Mind["held"]) => void }) {}
  private keep(url: string, mind: Mind) { try { this.kept?.save(url, mind.held); } catch { /* remembered next time */ } }
  private minds = new Map<string, Mind>();
  private settingUp = new Map<string, Promise<string>>();
  private noFlowUntil = new Map<string, number>();
  private clearing: Promise<unknown> = Promise.resolve();

  // A thinker set up with this persona on that module -- once (3.4 s), then reused; at most two alive, the oldest let go.
  // Not set up yet and a deadline to keep: set up in the background, and this talk is LATE (it goes elsewhere).
  private async think(sf: StackFlow, m: ModuleAt, model: string, prompt: string, said: string, deadlineMs: number | null, most = 300, again = false): Promise<Thought> {
    const mind = await this.mindOf(sf, m);
    const had = mind.held.find((x) => x.key === prompt);
    if (had) had.used = this.now();
    let work = had?.work;
    if (!work) {
      const ready = this.ready(sf, mind, m, model, prompt);
      if (deadlineMs) { ready.catch(() => {}); throw new SettingUp(LATE); }
      work = await ready;
    }
    try { return await sf.infer(work, said.slice(0, most), { ...(deadlineMs ? { firstWithinMs: deadlineMs } : {}), sentences: SAY_SENTENCES }); }
    catch (e) {
      // the module's llm unit restarted under us (the hardware lane, 2026-10-28: it ran out of files and systemd brought
      // it back, every thinker gone): this one is forgotten, a silent connection dropped, and the talk set up again once
      const why = (e as Error).message;
      if (why === LATE || again || !/silent|closed|StackFlow:/.test(why)) throw e;
      mind.held = mind.held.filter((x) => x.work !== work); this.keep(m.url, mind);
      if (/silent/.test(why)) sf.reset();
      return this.think(sf, m, model, prompt, said, deadlineMs, most, true);
    }
  }
  // What is alive on a module's StackFlow, as this server knows it -- on a new connection (this server started, or the
  // link dropped) the thinkers it remembers setting up and still alive are taken up again; anything else alive is not
  // ours, and is let go
  private async mindOf(sf: StackFlow, m: ModuleAt): Promise<Mind> {
    let mind = this.minds.get(m.url);
    if (!mind || mind.gen !== sf.generation) {
      mind = { gen: sf.generation, held: [] }; this.minds.set(m.url, mind);
      const fresh = mind;
      this.clearing = (async () => {
        let alive: string[];
        try { alive = await sf.taskinfo(); } catch { await new Promise((r) => setTimeout(r, 1500)); alive = await sf.taskinfo(); }   // llm-sys busy: once more
        const saved = (() => { try { return this.kept?.load(m.url) ?? []; } catch { return []; } })();
        fresh.held = saved.filter((x) => alive.includes(x.work)).slice(-MINDS);
        for (const w of alive) if (!fresh.held.some((x) => x.work === w)) await sf.exit(w);
        this.keep(m.url, fresh);
        fresh.gen = sf.generation;
      })().catch(() => {});
    }
    await this.clearing;
    return mind;
  }
  // A thinker for this persona on that module: the one held, or one being set up, or a new one (room made first)
  private ready(sf: StackFlow, mind: Mind, m: ModuleAt, model: string, prompt: string): Promise<string> {
    const held = mind.held.find((x) => x.key === prompt)?.work;
    if (held) return Promise.resolve(held);
    {
      const k = `${m.url}\n${prompt}`, mm = mind;
      const ready = this.settingUp.get(k) ?? (async () => {
        // room first: the llm unit holds two; the one of ours talked to longest ago is let go before another is set up
        while (mm.held.length >= MINDS) {
          const i = mm.held.reduce((b, x, j) => (x.used < mm.held[b].used ? j : b), 0);
          await sf.exit(mm.held.splice(i, 1)[0].work); this.keep(m.url, mm);
        }
        // a slot just let go is free on the module a moment later, not at once: on "task full", what is not ours let go,
        // and asked again after a pause -- three times (the hardware lane: the first talk after a new persona failed)
        let w = "";
        for (let tries = 0; ; tries++) {
          try { w = wide(model) ? await sf.setup(model, prompt, 256, 40000) : await sf.setup(model, prompt); break; }   // p256: 256 tokens -- the whole window, not the answer (96 left the persona no room: every answer empty); a ~15 s setup
          catch (e) {
            if (!/task full/i.test((e as Error).message) || tries >= 3) throw e;
            this.fault("taskFull");
            await sf.clearOrphans(new Set(mm.held.map((x) => x.work)));
            await new Promise((r) => setTimeout(r, 600 * (tries + 1)));
          }
        }
        mm.held.push({ key: prompt, work: w, used: this.now() }); this.keep(m.url, mm);
        return w;
      })().finally(() => this.settingUp.delete(k));
      this.settingUp.set(k, ready);
      return ready;
    }
  }

  // Set these up ahead, so no one waits on a setup (p256's ~15 s): the daemon carried, the GUIDE -- at most two, on
  // each module that thinks through StackFlow and is not busy. Nothing is said; a thinker already held is left be.
  async warm(asks: TalkAsk[]) {
    for (const m of this.modules()) {
      if (this.busy.has(m.url) || (this.noFlowUntil.get(m.url) ?? 0) > this.now()) continue;
      const h = await this.models(m), sf = this.thinker?.(m);
      if (!h.llm || !sf) continue;
      const mind = await this.mindOf(sf, m);
      for (const a of asks.slice(0, MINDS)) {
        const prompt = a.guide ? GUIDE_SETUP : persona(steady(a));
        if (mind.held.some((x) => x.key === prompt)) continue;
        // never make room by letting go a thinker someone talked to lately (another device's daemon, say)
        if (mind.held.length >= MINDS && mind.held.every((x) => this.now() - x.used < WARM_KEEP_MS)) break;
        await this.ready(sf, mind, m, h.llm, prompt);
      }
    }
  }

  // Each module, what it holds, whether it is answering now
  async view(): Promise<(ModuleAt & { busy: boolean; llm: string | null; tts: string | null; stt: string | null; error: string | null })[]> {
    return Promise.all(this.modules().map(async (m) => {
      const h = await this.models(m);
      return { ...m, busy: this.busy.has(m.url), llm: h.llm ?? null, tts: h.tts ?? null, stt: h.stt ?? null, error: h.error ?? null };
    }));
  }
  get any() { return this.modules().length > 0; }

  private async models(m: ModuleAt): Promise<Held> {
    const h = this.held.get(m.url);
    if (h && this.now() - h.at < MODELS_MS) return h;
    let next: Held;
    try {
      const list: ModuleModel[] = await listModels(m.url, 3000);
      next = { at: this.now(), ...pickModels(list) };                // the fast thinker, an English voice, Whisper (module.ts)
    } catch (e) { next = { at: this.now(), error: (e as Error).message }; }
    this.held.set(m.url, next);
    return next;
  }

  // The first module that is idle and can think (and hear, when it was a recording); null when every one is busy.
  // C-197: one holding a thinker set up with `prompt` is asked before the others; those in `not` were asked already
  private async free(needsHearing: boolean, prompt = "", not = new Set<string>()): Promise<{ m: ModuleAt; h: Held } | null> {
    const ready = (m: ModuleAt) => !!this.minds.get(m.url)?.held.some((x) => x.key === prompt);
    const all = this.modules();
    for (const m of [...all.filter(ready), ...all.filter((x) => !ready(x))]) {
      if (this.busy.has(m.url) || not.has(m.url)) continue;
      const h = await this.models(m);
      if (h.llm && (!needsHearing || (h.stt && !this.deaf(m.url))) && !this.busy.has(m.url)) return { m, h };
    }
    return null;
  }

  // A daemon's talk on a module. Throws LATE (none free, or no first words in time) for the caller to go elsewhere;
  // deadlineMs null waits as long as it takes (no internet: the module is all there is).
  async talk(a: TalkAsk, deadlineMs: number | null = DEADLINE_MS): Promise<TalkAnswer> {
    // with nowhere else to go (deadlineMs null), a busy module is waited on -- behind the setup or talk it is on -- never
    // LATE at once (the hardware lane, 2026-10-28: n8n down, the first talk after a new persona answered n8n's error)
    const asked = new Set<string>(), prompt = a.fixed ? a.fixed.setup : a.guide ? GUIDE_SETUP : persona(steady(a));
    let said: string | null = null;                             // heard by a module that then failed: not heard again
    const next = () => this.free(!a.text && !!a.wav && said === null, prompt, asked);
    let got = await next();
    for (const until = this.now() + 60_000; !got && !deadlineMs && this.modules().length && this.now() < until; ) {
      await new Promise((r) => setTimeout(r, 250));
      got = await next();
    }
    if (!got) throw new Error(LATE);
    for (;;) {
      const at = this.now();
      try { return await this.talkOn(got, a, deadlineMs, said, (w) => { said = w; }); }
      catch (e) {
        // C-197: the other module is asked too, unless the deadline was spent waiting on this one, or this one is being
        // set up as the daemon (no other idle one was, or it had been asked first: a second setup is not begun)
        if (e instanceof SettingUp) throw e;
        asked.add(got.m.url);
        if ((e as Error).message === LATE) { if (deadlineMs && this.now() - at > deadlineMs / 4) throw e; }
        else this.held.delete(got.m.url);                       // what it holds, asked again: it may be gone
        const other = await next();
        if (!other) throw e;
        got = other;
      }
    }
  }
  private async talkOn({ m, h }: { m: ModuleAt; h: Held }, a: TalkAsk, deadlineMs: number | null, was: string | null, hears: (words: string) => void): Promise<TalkAnswer> {
    this.busy.add(m.url);
    try {
      let heard: string | null = was, text = a.text?.trim() || was || "";
      if (!text && a.wav) {
        // a module's hearing that does not answer in HEAR_MS (Whisper beside the LLM and MeloTTS: "Server busy" after
        // 30 s, the hardware lane 2026-10-28) is LATE -- the recording goes elsewhere, and that module is not asked to
        // hear again for DEAF_MS. With nowhere else to go (deadlineMs null) it is waited on as long as before.
        try { heard = (await hear(m.url, h.stt!, Buffer.from(a.wav), deadlineMs ? HEAR_MS : undefined)).text.trim(); }
        catch (e) { if (!deadlineMs) throw e; this.deafUntil.set(m.url, this.now() + DEAF_MS); throw new Error(LATE); }
        text = heard;
        hears(heard);
        if (!text) return { answer: "", heard: "", audio: null, provider: `module:${m.name}`, firstMs: null };
      }
      const messages = [{ role: "system", content: TALK_SYSTEM },
        ...a.history.slice(-2).flatMap((x) => [{ role: "user", content: x.said.slice(0, 150) }, { role: "assistant", content: x.answer.slice(0, 150) }]),   // the small window
        { role: "user", content: a.fixed ? a.fixed.question : askedAs(a, text) }];
      let r: { text: string; firstMs: number | null };
      const sf = (this.noFlowUntil.get(m.url) ?? 0) > this.now() ? null : this.thinker?.(m) ?? null;
      try {
        if (sf) {
          try { r = a.fixed ? await this.think(sf, m, h.llm!, a.fixed.setup, a.fixed.question, deadlineMs)   // C-220: a meeting's turn
                  : a.guide ? await this.think(sf, m, h.llm!, GUIDE_SETUP, guideQuestion(a.guide(text, wide(h.llm!) ? 380 : 170), text, a.book), deadlineMs, 700)   // C-209: one thinker for the books
                            : await this.think(sf, m, h.llm!, persona(steady(a), text), text, deadlineMs); }
          catch (e) {
            if (!/ECONNREFUSED|EHOSTUNREACH|did not answer/.test((e as Error).message)) throw e;
            this.noFlowUntil.set(m.url, this.now() + DEAF_MS);    // no StackFlow there: the plugin thinks, as before
            r = await chat(m.url, h.llm!, messages, { maxTokens: 60, ...(deadlineMs ? { firstWithinMs: deadlineMs } : {}) });
          }
        } else r = await chat(m.url, h.llm!, messages, { maxTokens: 60, ...(deadlineMs ? { firstWithinMs: deadlineMs } : {}) });
      }
      catch (e) { if (/task full/i.test((e as Error).message)) this.fault("taskFull"); throw e; }
      // the plugin pastes its own JSON parse error into the words when two of StackFlow's messages share a chunk
      // ("Hello, RO[ERROR: Extra data: ...]", the hardware lane): what came before it is kept
      const cut = r.text.indexOf("[ERROR:");
      if (cut >= 0) this.fault("garbled");
      const words = (cut >= 0 ? r.text.slice(0, cut) : r.text).trim();
      // a module that says nothing has failed (2026-10-28: its LLM answering "" with its slots leaked) -- never silence
      if (!words) { this.fault("empty"); throw new Error("the hub's AI board answered nothing"); }
      const answer = fit(words);                                // C-700: before it is spoken
      const audio = a.speak && h.tts && answer ? new Uint8Array((await speak(m.url, h.tts, answer)).audio) : null;
      return { answer, heard, audio, provider: `module:${m.name}`, firstMs: r.firstMs };
    } finally { this.busy.delete(m.url); }
  }

  // Words in a module's voice (the INDEX, when it is set to the module); null when no module can speak. A module has
  // one voice, so a recipe (C-303: a daemon telling of itself) is the Tiiny's to follow (tiinyfirst.ts), not its
  async voice(text: string, _recipe?: string, _home = false): Promise<{ audio: Uint8Array; provider: string } | null> {
    // C-197: an idle module before a busy one, and the next when one fails
    const all = this.modules();
    let failed: unknown = null;
    for (const m of [...all.filter((x) => !this.busy.has(x.url)), ...all.filter((x) => this.busy.has(x.url))]) {
      const h = await this.models(m);
      if (!h.tts) continue;
      try { return { audio: new Uint8Array((await speak(m.url, h.tts, text)).audio), provider: `module:${m.name}` }; }
      catch (e) { failed = e; }
    }
    if (failed) throw failed;
    return null;
  }

  // C-212: background work -- a meeting heard and written up. It waits its turn rather than going elsewhere: the first
  // module free that can do it, asked again every two seconds for up to `waitMs` while every one is busy.
  private async turn<T>(can: (h: Held) => boolean, job: (m: ModuleAt, h: Held) => Promise<T>, waitMs = 300000, signal?: AbortSignal, may: (m: ModuleAt) => boolean = () => true): Promise<T | null> {
    const until = this.now() + waitMs;
    for (;;) {
      if (signal?.aborted) return null;
      for (const m of this.modules().filter(may)) {
        if (this.busy.has(m.url)) continue;
        const h = await this.models(m);
        if (!can(h) || this.busy.has(m.url)) continue;
        this.busy.add(m.url);
        try { return await job(m, h); } finally { this.busy.delete(m.url); }
      }
      if (!this.modules().filter(may).some((m) => this.held.get(m.url) && can(this.held.get(m.url)!)) || this.now() > until) return null;
      await new Promise<void>((ok) => {                        // C-319: a stop ends the wait at once
        const end = () => { clearTimeout(t); signal?.removeEventListener("abort", end); ok(); }, t = setTimeout(end, 2000);
        signal?.addEventListener("abort", end, { once: true });
      });
    }
  }
  // a recording's words (a part of a meeting: half a minute, 16 kHz); null when no module can hear
  // C-518 night 8: `signal` stops it -- waiting for a free module, or hearing
  async transcribe(wav: Uint8Array, signal?: AbortSignal, _home = false): Promise<string | null> {
    return this.turn((h) => !!h.stt, async (m, h) => (await hear(m.url, h.stt!, Buffer.from(wav), 120000, signal)).text.trim(), 300000, signal);
  }
  // words written to a prompt, at length (a write-up, a day-dream); null when no module can think
  async write(system: string, user: string, maxTokens = 400, job?: WriteJob): Promise<string | null> {
    return this.turn((h) => !!h.llm, async (m, h) => {
      job?.named?.(m.name);   // C-402: "the house's module" is this one -- THE MIND names it as its minds list does
      const said = await chat(m.url, h.llm!, [{ role: "system", content: system }, { role: "user", content: user }], { maxTokens, timeoutMs: 180000, signal: job?.signal });
      if (said.tokens) job?.spent?.({ out: said.tokens });
      return said.text.trim();
    }, undefined, job?.signal, (m) => !(job?.private || job?.ring === "home") || atHome(m.url));   // C-795: a module's address may be given anywhere
  }
}

// The list, written for the House to use -- by the hub's discovery (ai/discover.ts, the hardware lane) or the settings
// route. Only modules whose /v1/models answers are kept; the rest are dropped and named. Never scans the network.
export async function setModules(store: { setSetting(k: string, v: string): void }, list: ModuleAt[]):
    Promise<{ kept: ModuleAt[]; dropped: { url: string; error: string }[] }> {
  const tried = await Promise.all(list.map(async (m) => {
    try { await listModels(m.url, 3000); return { m, error: null }; } catch (e) { return { m, error: (e as Error).message }; }
  }));
  const kept = tried.filter((t) => !t.error).map((t) => t.m);
  store.setSetting("ai.modules", JSON.stringify(kept));
  return { kept, dropped: tried.filter((t) => t.error).map((t) => ({ url: t.m.url, error: t.error! })) };
}
