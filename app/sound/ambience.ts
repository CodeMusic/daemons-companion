// C-849 (the user, 2026-12-26/27): AMBIENCE -- the hub's ambient set for the season and the month, quiet under
// everything: its three pieces in turn, each crossfaded into the next, and quiet while a sleep session plays.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { api, authHeader, SERVER } from "../platform/net";
import { onSleep, sleepState } from "./sleepSession";

const LEVEL = 0.25, FADE_S = 8, TICK_MS = 500, ASK_MS = 30 * 60_000;
type Piece = { id: string; part: string; seconds?: number; files: Record<string, string> };
type Answer = { set: { season: string; month: number; keyscale: string; pieces: Piece[] } | null; making: number };

let pieces: Piece[] = [], at = 0, started = 0, running = false;
let a: AudioPlayer | null = null, b: AudioPlayer | null = null;
let tick: ReturnType<typeof setInterval> | null = null, asked = 0, unhear: (() => void) | null = null;

const urlOf = (p: string) => (/^https?:/.test(p) ? p : `${SERVER.replace(/\/+$/, "")}${p}`);
const lengthOf = (p: Piece) => (p.seconds && p.seconds > FADE_S * 3 ? p.seconds : 180);

async function fetchSet() {
  asked = Date.now();
  try { pieces = (await api<Answer>("/api/ambient")).set?.pieces ?? []; } catch { /* kept as it was */ }
}
function load(pl: AudioPlayer, p: Piece) { pl.replace({ uri: urlOf(p.files["phone.m4a"]), headers: authHeader() }); pl.volume = 0; pl.play(); }

function step() {
  if (!running) return;
  if (Date.now() - asked > ASK_MS) fetchSet();
  if (sleepState().playing || !pieces.length) { a?.pause(); b?.pause(); started = 0; return; }
  if (!a) a = createAudioPlayer(null);
  if (!started) { load(a, pieces[at % pieces.length]); started = Date.now(); }
  const s = (Date.now() - started) / 1000, len = lengthOf(pieces[at % pieces.length]);
  const up = Math.min(1, s / FADE_S), left = len - s;
  if (!a.playing && s < len) a.play();
  if (left <= FADE_S) {                       // the next piece comes in as this one goes
    if (!b) b = createAudioPlayer(null);
    if (!b.playing) load(b, pieces[(at + 1) % pieces.length]);
    const x = Math.max(0, left / FADE_S);
    a.volume = LEVEL * x;
    b.volume = LEVEL * (1 - x);
    if (left <= 0) { a.pause(); [a, b] = [b, a]; at++; started = Date.now() - FADE_S * 1000; }
  } else a.volume = LEVEL * up;
}

export async function startAmbience() {
  if (running) return;
  running = true;
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "mixWithOthers" }).catch(() => {});
  await fetchSet();
  unhear = onSleep(() => step());
  tick = setInterval(step, TICK_MS);
  step();
}
export function stopAmbience() {
  running = false;
  if (tick) clearInterval(tick);
  tick = null; unhear?.(); unhear = null; started = 0;
  for (const p of [a, b]) { try { p?.pause(); p?.remove(); } catch { /* gone */ } }
  a = b = null;
}
