// BRAIN: thalamus (relay, gate) -- a daemon's written answer said, its song sung, as the ring allows
// C-795: CHAT's sounds, one at a time (sound/oneSound.ts), as the screens use them -- chatSay.ts, which keeps THE MIND's talk
// ring, given this app's hub, voice and player; and its own song with new words (commandsRun.ts). Every word DRAFT.
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { OneSound, type Hold } from "../sound/oneSound";
import { playing } from "../sound/playing";
import { makeChatSay, type Spoke } from "./chatSay";
import { singAbout, stopSinging } from "./commandsRun";
import { ringOf, type Ring } from "./mesh";
import { hushHere, mindHere, sayHere, sayingHere } from "./mind";
import { apiLater, homeBase, OFFLINE, ON_PHONE } from "./net";
import { chatVoicesGone, keepStreamed, keepVoice, keptVoice, voiceUri } from "./voiceFile";

export const chatSound = new OneSound();
export const talkRing = async (): Promise<Ring> => (ON_PHONE ? ringOf("talk") : "anywhere");
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const aloud = () => (ON_PHONE ? setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {}) : Promise.resolve());

async function play(uri: string, h: Hold): Promise<void> {
  await aloud();
  if (!h.still()) return;
  const p = createAudioPlayer({ uri });
  let over = false;
  const sub = p.addListener("playbackStatusUpdate", (s) => { if (s.didJustFinish) over = true; });
  h.onStop(() => { over = true; try { sub.remove(); p.pause(); p.remove(); } catch { /* gone */ } });
  p.play();
  for (const read = playing(Date.now()); ;) {
    await pause(150);
    if (over || !h.still()) return;
    const is = read({ playing: p.playing, at: p.currentTime, buffering: p.isBuffering }, Date.now());
    if (is === "begun") h.begun();
    if (is === "stopped") return;                                     // a call, a headphone pulled out: over, and let go of
    if (is === "failed") throw new Error("Its voice could not be played.");   // DRAFT
  }
}
async function sayOnPhone(text: string, h: Hold): Promise<void> {
  await aloud();
  if (!h.still()) return;
  h.onStop(hushHere);
  sayHere(text); h.begun();
  // a build that cannot tell says it for about as long as it takes; one that can, paused by a call, is not waited on for ever
  const now = Date.now(), takes = 1500 + text.length * 70;
  for (let on = true; on && h.still();) { await pause(250); const t = Date.now() - now; on = t < 700 || (t < takes * 3 + 10_000 && (sayingHere() ?? t < takes)); }
}

export const { speak, sing } = makeChatSay({
  sound: chatSound, ring: talkRing, play, onPhone: mindHere() ? sayOnPhone : null,
  hubAway: () => ON_PHONE && OFFLINE !== null,
  kept: (words) => (ON_PHONE ? keptVoice(words)?.uri ?? null : null),
  ask: async (daemon, text, ring) => {
    const since = chatVoicesGone();
    return { ...await apiLater<Spoke>("/api/ai/speak", { text, personality: daemon, ring, stream: true }), since };
  },
  uriOf: (words, r) => {
    if (r.since !== chatVoicesGone()) throw new Error("That conversation was deleted.");   // DRAFT
    if (r.stream) {
      const url = homeBase() + r.stream;
      keepStreamed(words, url).catch(() => {});
      return url;
    }
    return !r.audioBase64 ? null : ON_PHONE && r.final === true ? keepVoice(words, r.audioBase64).uri : voiceUri("chat", r.audioBase64);
  },
  sing: async (about, daemon, ring, h) => {
    await aloud();
    if (!h.still()) return;
    h.onStop(stopSinging);
    const { line, ms } = await singAbout(about, { personality: daemon, ring });
    if (!line || !h.still()) return;
    h.begun(line);
    for (const until = Date.now() + (ms ?? 0); h.still() && Date.now() < until;) await pause(250);
  },
});
