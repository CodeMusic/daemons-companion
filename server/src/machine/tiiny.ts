// BRAIN: host tiiny (cortex.prefrontal, cortex.language, cortex.auditory, cortex.motor) -- its OpenAI door
// C-249 (the user, 2026-10-30: "I plug it in to ROVERBYTESEER ... and once set up the hub can talk to it"): the Tiiny
// Pocket as one more thinker for the daemons' talk, reached over the house network -- through roverbyteseer's LiteLLM
// (http://roverbyteseer:4000/v1, the default) or straight at the device (http://<its address>/openai/v1). Both speak
// OpenAI's API; the base is kept whole and must end in /v1, so neither is guessed at. The key lives in the store (this
// machine's database), never in a tracked file. What it holds is learned from its own /models, never assumed.
//
// Its window is large, so unlike the module (house.ts) the daemon's whole self rides as the system message (self.ts).
// No node: imports -- this runs on the phone too.
import { hearAs } from "./hotwords.js";
import { sayable } from "./say.js";   // C-270

// Two thinkers (the user, 2026-11-05: "the larger one for async tasks but if we have a user talking to a daemon it needs to
// respond quick"): model is the BACKGROUND thinker -- write-ups, meetings, anything that may take a while, thinking on;
// quick is the FOREGROUND one -- a talk, the GUIDE, a command, someone waiting -- thinking off, a few sentences. quick
// unset is the background model with thinking off (measured 2026-11-05 on the Tiiny: Qwen3.6-35B-A3B answers a talk in
// 1-1.5 s, first words streamed in 0.4 s, no slower than Qwen3.5-9B -- it wakes only 3B of itself per word).
// stream (C-317): where its voice streams from, a /v1 base (roverbyteseer's keyed forwarder, :4001) -- LiteLLM holds a voice
// back until it is whole; "" asks LiteLLM, in parts
export type TiinyAt = { url: string; key: string; model: string; quick: string; tts: string; asr: string; voice: string; stream?: string; other?: true };   // other (C-706): an endpoint, so never the Tiiny's stand-in (C-373)

export const TIINY_SETTINGS = ["tiiny.url", "tiiny.key", "tiiny.model", "tiiny.quick", "tiiny.tts", "tiiny.asr", "tiiny.voice", "tiiny.stream"] as const;

export const tiinyUrl = (raw: string): string | null => {
  const u = raw.trim().replace(/\/+$/, "");
  return /^https?:\/\/[^\s/]+(\/[^\s]*)?\/v1$/.test(u) ? u : null;
};

// What the store holds, or null until an address is given
export function tiinyIn(get: (k: string) => string | null): TiinyAt | null {
  const url = tiinyUrl(get("tiiny.url") ?? "");
  if (!url) return null;
  return { url, key: get("tiiny.key") ?? "", model: get("tiiny.model") ?? "", quick: get("tiiny.quick") ?? "", tts: get("tiiny.tts") ?? "",
           asr: get("tiiny.asr") ?? "", voice: get("tiiny.voice") ?? "", stream: tiinyUrl(get("tiiny.stream") ?? "") ?? "" };
}

const headers = (at: TiinyAt, json = true): Record<string, string> =>
  ({ ...(json ? { "content-type": "application/json" } : {}), ...(at.key ? { authorization: `Bearer ${at.key}` } : {}) });

// C-319 next: a write-up that can be stopped from THE MIND AT WORK, and what it cost -- the mind that took it, its tokens
export type WriteJob = { signal?: AbortSignal; spent?: (t: { in?: number; out?: number }) => void; by?: (mind: string) => void;
                         fell?: (error: string) => void;   // C-319 later: the mind just tried failed, and the write goes on
                         named?: (mind: string) => void;   // C-402: the mind just tried, by its own name (which module of the house)
                         hedgeMs?: number;                  // C-801: quick: how long the first mind has before the next is asked too
                         quick?: boolean;                   // C-338: someone is waiting -- the quick thinker, thinking off
                         private?: boolean;                 // C-480: the person's own (a journal, a meeting): home minds only, choosing on or off (C-670)
                         night?: boolean;                   // C-543: a memory or a dream: the computers that lend MEMORY may write it
                         strong?: boolean;                  // C-689: needs a strong mind: waits for one that is busy, never falls to a weak one
                         waits?: (mind: string | null) => void;   // C-689: waiting in that mind's queue; null, its turn has come
                         away?: string;                     // C-779: what a mind in the world is asked instead (the journal left out)
                         homeFirst?: boolean;               // C-779: every mind at home before any in the world, and never raced
                         ring?: "home" | "world" };         // C-518 night 7: THE BRAIN's ring -- "home": home minds only, choosing on or off
export const STOPPED = "stopped";
async function timed<T>(ms: number, run: (signal: AbortSignal) => Promise<T>, outer?: AbortSignal): Promise<T> {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms), stop = () => ctl.abort();
  if (outer?.aborted) throw new Error(STOPPED);
  outer?.addEventListener("abort", stop, { once: true });
  try { return await run(ctl.signal); }
  catch (e) { throw outer?.aborted ? new Error(STOPPED) : e; }
  finally { clearTimeout(timer); outer?.removeEventListener("abort", stop); }
}

// The models it holds, by id -- null when it cannot be reached (the health dot, C-211)
export async function tiinyModels(at: TiinyAt, f: typeof fetch = fetch, ms = 5000): Promise<string[] | null> {
  try {
    return await timed(ms, async (signal) => {
      const r = await f(`${at.url}/models`, { headers: headers(at, false), signal });
      if (!r.ok) return null;
      const j = await r.json();
      return Array.isArray(j?.data) ? j.data.map((m: { id?: unknown }) => String(m?.id ?? "")).filter(Boolean) : [];
    });
  } catch { return null; }
}

// The thinker to ask: the one chosen, else the first that is not for hearing, speaking or pictures
const SIDE = /asr|hear|diarize|tts|whisper|speech|voice|image|flux|embed|rerank|ocr|music|3d|dall-e|moderation/i;
// C-781: the local cloud's names that lead on to OpenRouter when nothing at home answers (seer/make.py), though its address
// is at home -- never picked when none was chosen, if there is another
const GOES_OUT = /^seer-(talk|quick)(-here|-away)?$|^or-|^openrouter\//;   // and the AI-play harness's own OpenRouter names
export const firstThinker = (held: string[]) => held.find((m) => !SIDE.test(m) && !GOES_OUT.test(m)) ?? held.find((m) => !SIDE.test(m)) ?? "";
export const pickThinker = (at: TiinyAt, held: string[]) => at.model || firstThinker(held);
/** the model to ask there for what must stay home: the one given, the local cloud's home name in its place, or "" for none */
export const homeModel = (model: string, held: string[]) => !GOES_OUT.test(model) ? model : held.includes("seer-home") ? "seer-home" : "";
// The foreground thinker: the quick one if chosen, else the background one (with its thinking off, in tiinyChat)
export const pickQuick = (at: TiinyAt, held: string[]) => at.quick || pickThinker(at, held);

// What a background thinker may spend reasoning before it answers, over what it may say (Qwen counts both in max_tokens)
export const THINK_BUDGET = 4096;

export type Turn = { said: string; answer: string };
// The most it is told at once: a write-up's whole input (C-298: a journal; a meeting's 4000). C-777: thinking or not -- without,
// it was cut to 1000, so a write-up taken by an endpoint or the quick thinker was made from its first 1000 characters alone
export const SAID_MOST = 16_000;

// One answer: the self as the system message, the turns before, then what was said. Throws on any failure, so the
// caller takes the talk elsewhere (the module, then n8n). think: the background path -- it reasons first, with
// THINK_BUDGET more tokens and the caller's longer wait; if all of it went on reasoning, it is asked again without.
// C-373 (2026-11-15): NEVER A SILENT STAND-IN. After a TiinyOS update unloaded everything, LiteLLM answered tiiny-35b from
// google/gemma-3-4b on roverbyteseer and the hub believed it had the Tiiny. Every answer says which model gave it; the last
// one is kept, and a stand-in seen in the last quarter hour marks the Tiiny down, by name, until a real answer comes.
export type Answered = { asked: string; by: string; at: number };
let LAST_ANSWER: Answered | null = null;
export const lastAnswer = () => LAST_ANSWER;
export const noteAnswer = (a: Answered | null) => { LAST_ANSWER = a; };
// The same model, as LiteLLM echoes its own name and the Tiiny the full one ("Qwen/Qwen3.6-35B-A3B" for "Qwen3.6-35B-A3B")
export function sameModel(asked: string, by: string): boolean {
  const a = asked.trim().toLowerCase(), b = by.trim().toLowerCase();
  if (!a || !b || a === b) return true;
  const tail = (s: string) => s.slice(s.lastIndexOf("/") + 1);
  return tail(a) === tail(b);
}
export const STAND_IN_MS = 15 * 60_000;
// C-374 (2026-11-15): after a TiinyOS update or restart every model is unloaded; LiteLLM then answers the ear and the voice
// with "... is not loaded". Each such model is noted, and cleared when it answers again
const UNLOADED = new Map<string, number>();
export async function noteRefusal(model: string, r: Response): Promise<void> {
  // LiteLLM says "is not loaded" for the ear but a bare 500 for the voice (2026-11-15): a 5xx counts too -- at worst the hub
  // looks at the device and finds everything running (C-375)
  try { if (r.status >= 500 || /not loaded/i.test(await r.text())) UNLOADED.set(model, Date.now()); } catch {}
}
export const noteHeld = (model: string) => { UNLOADED.delete(model); };
export const unloaded = (now = Date.now()) => [...UNLOADED].filter(([, at]) => now - at < STAND_IN_MS).map(([m]) => m);
// Why the Tiiny is not all there, in a few words (DRAFT): unreachable, a stand-in, models not loaded; null when it is
export function tiinyWhy(url: string, held: string[] | null, now = Date.now()): string | null {
  if (!held) { let host = url; try { host = new URL(url).hostname; } catch {} return `${host} can't be reached`; }
  const s = standIn(now);
  if (s) return `${s} standing in`;
  const u = unloaded(now);
  return u.length ? `not loaded: ${u.join(", ")}` : null;
}
export function standIn(now = Date.now(), last = LAST_ANSWER): string | null {
  return last && now - last.at < STAND_IN_MS && !sameModel(last.asked, last.by) ? last.by : null;
}

export async function tiinyChat(at: TiinyAt, model: string, system: string, history: Turn[], said: string,
                                f: typeof fetch = fetch, ms = 30_000, maxTokens = 220, think = false, plain = false,
                                job?: WriteJob): Promise<string> {
  // plain (C-280 (1)): a public endpoint is not sent chat_template_kwargs -- a strict API refuses an argument it does not know
  if (!model) throw new Error("no model chosen");
  const messages = [{ role: "system", content: system },
                    ...history.slice(-6).flatMap((t) => [{ role: "user", content: t.said }, { role: "assistant", content: t.answer }]),
                    { role: "user", content: said.slice(0, SAID_MOST) }];
  return timed(ms, async (signal) => {
    const r = await f(`${at.url}/chat/completions`, { method: "POST", headers: headers(at), signal,
      // thinking off: Qwen3.6 otherwise spends every token reasoning and says nothing (2026-11-03: 220 tokens of
      // reasoning_content, content ""); off, it answered in 3-4 s. Read at the top level by the Tiiny, through LiteLLM.
      body: JSON.stringify({ model, messages, max_tokens: maxTokens + (think ? THINK_BUDGET : 0), temperature: think ? 0.7 : 0.8,
                             ...(plain ? {} : { chat_template_kwargs: { enable_thinking: think } }) }) });
    if (!r.ok) throw new Error(`the Tiiny answered ${r.status}`);
    const j = await r.json();
    if (j?.model && !at.other) noteAnswer({ asked: model, by: String(j.model), at: Date.now() });   // C-373
    if (j?.usage) job?.spent?.({ in: Number(j.usage.prompt_tokens) || undefined, out: Number(j.usage.completion_tokens) || undefined });
    // a thinking model's reasoning is left out: only what it says
    let text = String(j?.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    // cut off by the cap: end on its last whole sentence, so a voice never stops mid-word
    if (j?.choices?.[0]?.finish_reason === "length") { const end = Math.max(...[".", "!", "?", "…"].map((c) => text.lastIndexOf(c)));
                                                       if (end > 20) text = text.slice(0, end + 1); }
    if (!text && think) return tiinyChat(at, model, system, history, said, f, ms, maxTokens, false, plain, job);
    if (!text) throw new Error("the Tiiny said nothing");
    return text;
  }, job?.signal);
}

// C-372 (2026-11-15): THE COVERS' PROMPTS ENHANCED. The Tiiny's Qwen-Image-2.1-PE-T2I (LiteLLM's tiiny-prompt) turns a
// painting's short scene into a full description an image model follows -- the same cover, same seed: the old-paper sky
// and the night the scene asked for, where the plain scene came out a blue day (qa 15Nov2026 C372). It answers JSON
// {description, tags}; thinking off (on, it spent every token reasoning). The scene as it was when it is not loaded.
export const TIINY_PROMPT = "tiiny-prompt";
export const ENHANCED_MOST = 2400;
// C-388 (the user, 2026-11-16, by multiple choice: the Tiiny keeps its thinker, ear, voice and ACE-Step loaded, nothing
// swapped): PE-T2I is not kept loaded, so the cover's prompt is enhanced by the thinker the Tiiny always holds, told to
// do what PE-T2I does -- the same JSON back
export const ENHANCE_SYSTEM =
  "You turn a short scene into the full prompt a text-to-image model follows. Keep everything the scene asks for -- its " +
  "subject, its place, its time of day, its light and weather, its mood -- and never contradict it. Add what a painter " +
  "must decide: the composition and where the subject sits in the frame, the scale of things, the light's direction and " +
  "colour, the palette, textures and small concrete details that belong there. Write one flowing paragraph of 80 to 160 " +
  "words, plain description, no lists, no text or lettering in the picture. Answer with JSON only: {\"description\": " +
  "the paragraph, \"tags\": five short tags}.";
export async function tiinyEnhance(at: TiinyAt, scene: string, f: typeof fetch = fetch, ms = 60_000, model = TIINY_PROMPT): Promise<string> {
  try {
    const said = await tiinyChat(at, model, model === TIINY_PROMPT ? "" : ENHANCE_SYSTEM, [], scene, f, ms, 700);
    const m = said.match(/\{[\s\S]*\}/);
    const d = m ? String(JSON.parse(m[0])?.description ?? "") : said;
    return d.replace(/\s+/g, " ").trim().slice(0, ENHANCED_MOST) || scene;
  } catch { return scene; }
}

// A line in a daemon's voice: the TTS model, its speaker and an instruction (C-251's recipe). null without a TTS model.
// C-323's longer pieces (2026-11-14): the Tiiny says up to TIINY_SAY_MOST characters in one breath (873 measured whole in
// 45-66 s, 2026-11-10), so a long piece is one voice, not several that each sound a little different; the time allowed
// grows with the words, a tenth of a second a character, never under `ms`
export const TIINY_SAY_MOST = 1200;
// 2026-11-14: the Tiiny's VoiceDesign answers 500 to a line with no instructions, so one always goes: a plain voice
export const TIINY_VOICE_PLAIN = "A warm, clear, gentle voice, speaking at an easy pace.";
export async function tiinySpeak(at: TiinyAt, text: string, instructions = "", f: typeof fetch = fetch, ms = 30_000):
    Promise<{ audio: Uint8Array; mime: string } | null> {
  if (!at.tts) return null;
  const input = sayable(text).slice(0, TIINY_SAY_MOST);
  try {
    return await timed(Math.max(ms, input.length * 100), async (signal) => {
      const r = await f(`${at.url}/audio/speech`, { method: "POST", headers: headers(at), signal,
        body: JSON.stringify({ model: at.tts, input, voice: at.voice || "default", response_format: "wav",
                               instructions: instructions.trim() || TIINY_VOICE_PLAIN }) });
      if (!r.ok) { await noteRefusal(at.tts, r); return null; }
      noteHeld(at.tts);
      const audio = new Uint8Array(await r.arrayBuffer());
      // the bytes say what it is: the Tiiny sends a WAV labelled audio/mpeg (seen 2026-11-03, through LiteLLM)
      const riff = audio.length > 12 && String.fromCharCode(...audio.subarray(0, 4)) === "RIFF";
      return audio.length ? { audio, mime: riff ? "audio/wav" : r.headers.get("content-type") || "audio/mpeg" } : null;
    });
  } catch { return null; }
}

// C-317 (the user, 2026-11-10: "look into the 23 s voice"): the same voice, streamed -- the Tiiny makes it a little faster
// than it is spoken (20 s of speech in 13 s, measured), so its first words arrive in about two seconds where the whole
// took thirteen. The body as it comes, and what the first bytes say it is; null when it would not start (no TTS model,
// refused, nothing within `ms`).
export async function tiinySpeakStream(at: TiinyAt, text: string, instructions = "", f: typeof fetch = fetch, ms = 20_000):
    Promise<{ first: Uint8Array; rest: ReadableStreamDefaultReader<Uint8Array>; kind: "wav" | "mp3" | "pcm" } | null> {
  if (!at.tts) return null;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await f(`${at.url}/audio/speech`, { method: "POST", headers: headers(at), signal: ctl.signal,
      body: JSON.stringify({ model: at.tts, input: sayable(text).slice(0, 600), voice: at.voice || "default", response_format: "pcm",
                             stream: true, instructions: instructions.trim() || TIINY_VOICE_PLAIN }) });
    if (!r.ok || !r.body) return null;
    const rest = r.body.getReader();
    let first = new Uint8Array(0);
    while (first.length < 64) {                          // enough to say what it is
      const { done, value } = await rest.read();
      if (done) break;
      const both = new Uint8Array(first.length + value.length); both.set(first); both.set(value, first.length); first = both;
    }
    clearTimeout(timer);
    if (!first.length) return null;
    const head = String.fromCharCode(...first.subarray(0, 4));
    const kind = head === "RIFF" ? "wav" : head.startsWith("ID3") || (first[0] === 0xff && (first[1] & 0xe0) === 0xe0) ? "mp3" : "pcm";
    // the stream outlives the first bytes: the timer is gone, and a stall later is the reader's to notice
    return { first, rest, kind };
  } catch { clearTimeout(timer); return null; }
}

// What was said, from a 16 kHz WAV. null without an ASR model, or when it hears nothing.
// The Tiiny's hearing model answers with its pieces run together ("me.Did"), then the whole, spaced -- and then, on a
// longer clip, any piece that came after it (seen 2026-11-06: "There.That was me.Did anything see?There, that was me. Did
// anything see? ..."; 2026-11-10, a 13 s memo: "...And the basil.Okay, team. Quick sync: ... and the basil.Let's meet
// again on Monday."). Cut at each run-together end, the whole is the longest stretch, as long as the pieces before it:
// kept with what followed it. A hearing whose longest stretch comes first is kept as it came.
export function lastHearing(text: string): string {
  const t = text.trim(), cuts = [0];
  for (const m of t.matchAll(/[.?!](?=[A-Z])/g)) cuts.push(m.index! + 1);
  if (cuts.length < 2) return t;
  const parts = cuts.map((c, i) => t.slice(c, cuts[i + 1] ?? t.length).trim()).filter(Boolean);
  const words = (x: string) => x.split(/\s+/).filter(Boolean).length;
  let w = 0;
  parts.forEach((p, i) => { if (words(p) > words(parts[w])) w = i; });
  const before = parts.slice(0, w).reduce((n, p) => n + words(p), 0);
  if (w === 0 || words(parts[w]) < 3 || words(parts[w]) < 0.6 * before) return t;
  return [parts[w], ...parts.slice(w + 1)].join(" ");
}

export async function tiinyHear(at: TiinyAt, wav: Uint8Array, f: typeof fetch = fetch, ms = 30_000, outer?: AbortSignal): Promise<string | null> {
  return (await tiinyHeard(at, wav, f, ms, outer)) || null;
}
// C-360's review: "" when the Tiiny answered and heard nothing, null when it failed -- the router counts only a failure
export async function tiinyHeard(at: TiinyAt, wav: Uint8Array, f: typeof fetch = fetch, ms = 30_000, outer?: AbortSignal): Promise<string | null> {   // C-518 night 8: outer stops it
  if (!at.asr) return null;
  try {
    return await timed(ms, async (signal) => {
      const form = new FormData();
      form.append("model", at.asr);
      form.append("response_format", "json");      // the Tiiny takes json or text only (2026-11-05)
      form.append("file", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "said.wav");
      const r = await f(`${at.url}/audio/transcriptions`, { method: "POST", headers: headers(at, false), body: form, signal });
      if (!r.ok) { await noteRefusal(at.asr, r); return null; }
      noteHeld(at.asr);
      return hearAs(lastHearing(String((await r.json())?.text ?? "")));   // C-369: the game's words put right
    }, outer);
  } catch { return null; }
}

// The settings as the app is shown them: the key never, only whether there is one
export const tiinyView = (get: (k: string) => string | null) => ({
  url: get("tiiny.url") ?? "", keySet: !!get("tiiny.key"), model: get("tiiny.model") ?? "", quick: get("tiiny.quick") ?? "",
  tts: get("tiiny.tts") ?? "", asr: get("tiiny.asr") ?? "", voice: get("tiiny.voice") ?? "", stream: get("tiiny.stream") ?? "",
});
