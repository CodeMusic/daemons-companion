// BRAIN: thalamus (relay, gate) -- a watch's talk answered by this phone, when the hub does not answer it
// C-197: away from the hub, the phone hosts the watch alone: its recording heard by the phone's own speech recognition,
// thought by the player's cloud model (endpoint.ts) or Apple's on the phone, and said in the phone's voice. handheld.ts asks
// the hub first, every time, so the hub takes over again with the first talk it answers.
// Not meshTalk (mesh.ts): that is this phone's own daemon and its CHAT; this is the daemon the watch carries.
// It goes no further than THE MIND's ring for a talk. Every word shown is DRAFT.
import { fit, unsaid } from "../../server/src/answersafe";
import { shortSelf } from "../../server/src/damagotchi/self";
import { pcmOfMulaw, wavFile } from "../../server/src/shared/omi";
import { endpoint, endpointThink, staysHome } from "./endpoint";
import { hearBy } from "./hearRing";
import { lendOf } from "./lend";
import { canHear, canThink, hearHere, hearOnlyHere, thinkHere } from "./mind";
import { chatRing } from "./ring";
import { voiceFile } from "./voiceFile";

export type Carried = { nickname?: string; name?: string; types?: string[] | string; level?: number | null; entry?: string } | null;
export type WatchAnswer = { heard: string | null; answer: string | null; error: string | null };

/** The recording as the phone's ear reads it. Over Bluetooth it is 8 kHz mu-law (firmware/esp32/src/talk.cpp overPhone):
 *  made plain 16-bit PCM. Anything else is handed on as it came. The board pads each line's base64 by itself. */
export function earWav(parts: string[]): Uint8Array {
  const bytes = parts.map((p) => Uint8Array.from(atob(p), (c) => c.charCodeAt(0)));
  const wav = new Uint8Array(bytes.reduce((n, b) => n + b.length, 0));
  let at = 0; for (const b of bytes) { wav.set(b, at); at += b.length; }
  if (wav.length < 44) return wav;
  const v = new DataView(wav.buffer);
  return v.getUint16(20, true) === 7 ? wavFile(pcmOfMulaw(wav.subarray(44)), v.getUint32(24, true)) : wav;
}
function toBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

// what was said aloud to each board's daemon this session, for the next turn; let go when a conversation is deleted
const threads = new Map<string, { said: string; answer: string }[]>();
let cleared = 0;
export function forgetWatchTalk() { threads.clear(); cleared++; }

export async function answerWatch(o: { device: string; parts: string[]; carried: Carried;
                                       self: (length: "short" | "day") => Promise<string> }): Promise<WatchAnswer> {
  const since = cleared;
  const [ring, lent, can, e] = await Promise.all([chatRing(), lendOf(), canThink(), endpoint()]);
  const mine = lent !== "never";                               // THIS PHONE IN THE MESH: NEVER
  const far = e && e.model && ring !== "phone" && (ring === "anywhere" || staysHome(e));
  if (!far && !(mine && can.mind))
    return { heard: null, answer: null, error: "The hub is out of reach, and this phone has no mind to answer with." };   // DRAFT

  let said: string;
  try {
    const file = voiceFile("watch-talk", toBase64(earWav(o.parts))), only = hearOnlyHere();
    try { said = await hearBy(ring, { can: mine && canHear(), any: () => hearHere(file.uri), here: only && (() => only(file.uri)), hub: null }); }
    finally { try { file.delete(); } catch { /* the cache is cleared by iOS */ } }
  } catch (x) { return { heard: null, answer: null, error: (x as Error).message }; }
  if (!said) return { heard: "", answer: null, error: "Nothing was heard. Hold, speak, then let go." };   // DRAFT

  const d = o.carried, types = Array.isArray(d?.types) ? d.types.join("/") : d?.types;
  const self = (length: "short" | "day") => o.self(length).catch(() => shortSelf({ ...d, types, nickname: d?.nickname || d?.name || "a daemon" }));
  const past = since === cleared ? (threads.get(o.device) ?? []) : [];
  const minds: (() => Promise<string>)[] = [];
  if (far) minds.push(async () => endpointThink(await self("day"), past.slice(-4), said));
  if (mine && can.mind) minds.push(async () => thinkHere(await self("short"), past.slice(-3), said));
  let answer: string | null = null, why = "", unfit = false;
  for (const think of minds) {
    let words: string;
    try { words = await think(); } catch (x) { why = (x as Error).message; continue; }
    try { answer = fit(words); break; } catch { unfit = true; }
  }
  if (!answer && unfit) answer = unsaid(said);
  if (!answer) return { heard: said, answer: null, error: why || "No mind could be reached." };   // DRAFT
  if (since === cleared) threads.set(o.device, [...(threads.get(o.device) ?? []), { said, answer }].slice(-6));
  return { heard: said, answer, error: null };
}
