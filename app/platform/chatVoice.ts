// BRAIN: thalamus (relay, gate) -- a daemon's written answer said, its song sung, as the ring allows
// C-795: CHAT's sounds, one at a time (sound/oneSound.ts): what a daemon wrote, said in its own voice by the hub as far as
// THE MIND's talk ring allows, else by this phone's; and its own song with new words (commandsRun.ts). ONLY THIS PHONE: the
// phone's own voice, and no song, since another mind would write its words. Every word DRAFT.
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { OneSound, type Hold } from "../sound/oneSound";
import { singAbout, stopSinging } from "./commandsRun";
import { ringOf, type Ring } from "./mesh";
import { hushHere, mindHere, sayHere, sayingHere } from "./mind";
import { apiLater, homeBase, OFFLINE, ON_PHONE } from "./net";
import { keepStreamed, keepVoice, keptVoice, voiceUri } from "./voiceFile";

export const chatSound = new OneSound();
export const talkRing = async (): Promise<Ring> => (ON_PHONE ? ringOf("talk") : "anywhere");
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const aloud = () => (ON_PHONE ? setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {}) : Promise.resolve());
const isHome = (e: unknown) => (e as { code?: string }).code === "home";

const LOAD_MS = 20_000;
async function play(uri: string, h: Hold): Promise<void> {
  await aloud();
  if (!h.still()) return;
  const p = createAudioPlayer({ uri });
  let over = false;
  const sub = p.addListener("playbackStatusUpdate", (s) => { if (s.didJustFinish) over = true; });
  h.onStop(() => { over = true; try { sub.remove(); p.pause(); p.remove(); } catch { /* gone */ } });
  p.play();
  let began = false;
  for (const until = Date.now() + LOAD_MS; h.still() && !over;) {
    await pause(150);
    if (over || !h.still()) return;
    if (!began && p.playing && p.currentTime > 0) { began = true; h.begun(); }
    if (!began && Date.now() > until) throw new Error("Its voice could not be played.");   // DRAFT
  }
}
async function sayOnPhone(text: string, h: Hold): Promise<void> {
  await aloud();
  if (!h.still()) return;
  h.onStop(hushHere);
  sayHere(text); h.begun();
  const least = Date.now() + 700, guess = Date.now() + 1500 + text.length * 70;   // a build that cannot tell: about as long as it takes
  for (let on = true; on && h.still();) { await pause(250); on = Date.now() < least || (sayingHere() ?? Date.now() < guess); }
}

type Spoke = { stream?: string; audioBase64?: string | null; final?: boolean };
/** what it wrote, aloud in its voice: `key` is the message's; asked for again, it stops */
export const speak = (key: string, daemon: number, text: string) => chatSound.toggle(key, async (h) => {
  const words = `chat:${daemon}:${text}`, kept = ON_PHONE ? keptVoice(words) : null;
  if (kept) return play(kept.uri, h);
  const ring = await talkRing();
  if (ring !== "phone" && !(ON_PHONE && OFFLINE !== null)) {
    let r: Spoke | null = null;
    try { r = await apiLater<Spoke>("/api/ai/speak", { text, personality: daemon, ring, stream: true }); }
    catch (e) { if (isHome(e)) throw e; }                              // else this phone's voice
    if (!h.still()) return;
    if (r?.stream) {
      const url = homeBase() + r.stream;
      keepStreamed(words, url).catch(() => {});
      return play(url, h);
    }
    if (r?.audioBase64) return play(ON_PHONE && r.final === true ? keepVoice(words, r.audioBase64).uri : voiceUri("chat", r.audioBase64), h);
  }
  if (!h.still()) return;
  if (!mindHere()) throw new Error("No voice could say it just now.");   // DRAFT
  return sayOnPhone(text, h);
});

/** its own song, about something */
export const sing = (key: string, daemon: number, about: string) => chatSound.toggle(key, async (h) => {
  const ring = await talkRing();
  if (ring === "phone") throw new Error("It sings with the hub, and THE MIND is set to ONLY THIS PHONE.");   // DRAFT
  await aloud();
  if (!h.still()) return;
  h.onStop(stopSinging);
  const { line, ms } = await singAbout(about, { personality: daemon, ring });
  if (!line || !h.still()) return;
  h.begun(line);
  for (const until = Date.now() + (ms ?? 0); h.still() && Date.now() < until;) await pause(250);
});
