// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// BRAIN: thalamus (gate) -- what a device's signal may ask of the house: who sent it, how far, how many at once
// C-533's second half, C-518 night 8 (docs/BRAIN.md 3; BRAIN-MAPPING 13): POST /api/brain/signal's rules, pure, so they
// are tested apart from HTTP. The thalamic reticular nucleus gates what reaches cortex by modality and by state, and a
// relay has a finite capacity: who may send, how far a signal may go, and how many are carried at once are this gate's.
// The systems side is a typed RPC door: the request checked before any work, the sender known by its credential and
// never by what it says, a few calls a client at once (429 beyond), and a deadline the server keeps.
import { readSelect, type Select } from "./select.js";   // C-695
import { checkSignal, type Region, type Response, type Ring, type Signal } from "./signal.js";

// who sent it -- named by the key it came with (a paired phone's name, a board's id) or "the hub", never by the signal
export type Sender = { kind: "phone" | "board" | "hub"; name: string };
// what is running now: a sender's own live signals, and every device's together (the hub's are its own)
export type Live = { of(who: Sender): number; devices(): number };

export const MOST_LIVE_EACH = 2, MOST_LIVE_HOUSE = 6;        // a key's signals at once, and every device's together
export const MOST_DEADLINE_MS = 120_000;
export const MOST_SAID = 6000, MOST_TOKENS = 600;           // characters of `said` and of `system`; tokens asked for
export const MOST_WAV = 2 * 1024 * 1024;                     // bytes of a recording, decoded
export const MOST_ID = 64, MOST_AT = 40;

export type Speak = { system?: string; said: string; most: number };
export type Hear = { wav: string };                          // base64; the route decodes it
export type Admitted =
  | { ok: true; signal: Signal; deadlineMs: number; speak?: Speak; hear?: Hear; select?: Select }
  | { ok: false; status: 400 | 429 | 501; response: Response };

const no = (status: 400 | 429 | 501, id: string, error: string): Admitted =>
  ({ ok: false, status, response: { id, ok: false, by: "thalamus", ms: 0, error } });

// a base64 string's decoded size, or null when it is not base64 at all
export function base64Size(s: string): number | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.length % 4 === 1) return null;
  const pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  return Math.floor(s.length * 3 / 4) - pad;
}

const SERVED: Partial<Record<Region, string[]>> = { "cortex.language": ["speak"], "cortex.auditory": ["hear"], basal_ganglia: ["select"] };

export function admit(raw: unknown, who: Sender, live: Live): Admitted {
  const id = typeof (raw as any)?.id === "string" ? String((raw as any).id).slice(0, MOST_ID) : "";
  const checked = checkSignal(raw);
  if (typeof checked === "string") return no(400, id, checked);
  if (checked.ring === "body") return no(400, id, "a body signal never leaves its device");   // DRAFT
  // tonight every signal through the door is home at most: a device asking the world is its own ticket, with a budget
  const ring: Ring = "home";
  const s: Signal = { ...checked, id, ring, from: who.name, at: String(checked.at).slice(0, MOST_AT) };
  if (!SERVED[s.region]?.includes(s.verb)) return no(501, id, `the hub does not serve ${s.region} ${s.verb} yet`);   // DRAFT
  const b = s.body as any;
  let speak: Speak | undefined, hear: Hear | undefined, select: Select | undefined;
  if (s.verb === "speak") {
    if (!b || typeof b.said !== "string" || !b.said.trim()) return no(400, id, "speak needs words in `said`");   // DRAFT
    if (b.system != null && typeof b.system !== "string") return no(400, id, "`system` is words");   // DRAFT
    if (b.said.length > MOST_SAID || (b.system?.length ?? 0) > MOST_SAID) return no(400, id, `at most ${MOST_SAID} characters each`);   // DRAFT
    if (b.most != null && !(Number.isInteger(b.most) && b.most > 0 && b.most <= MOST_TOKENS)) return no(400, id, `most is 1..${MOST_TOKENS}`);
    speak = { system: b.system || undefined, said: b.said, most: b.most ?? 200 };
  } else if (s.verb === "select") {
    const r = readSelect(b);
    if (typeof r === "string") return no(400, id, r);
    select = r;
  } else {
    const n = b && typeof b.wav === "string" ? base64Size(b.wav) : null;
    if (n == null || n === 0) return no(400, id, "hear needs a recording, base64, in `wav`");   // DRAFT
    if (n > MOST_WAV) return no(400, id, "that recording is too long");   // DRAFT
    hear = { wav: b.wav };
  }
  // how many at once -- the work is checked first, so a bad signal never counts against its sender
  if (live.of(who) >= MOST_LIVE_EACH) return no(429, id, "this one already has signals running -- ask again soon");   // DRAFT
  if (who.kind !== "hub" && live.devices() >= MOST_LIVE_HOUSE) return no(429, id, "the house is busy -- ask again soon");   // DRAFT
  const deadlineMs = Math.min(s.deadlineMs ?? MOST_DEADLINE_MS, MOST_DEADLINE_MS);
  return { ok: true, signal: { ...s, deadlineMs }, deadlineMs, speak, hear, select };
}

// the hub itself: this machine by its own address -- never the empty one a closed socket leaves -- with nothing saying
// it was passed on (a proxy on this machine makes a stranger's request arrive from loopback)
const FORWARDING = ["x-forwarded-for", "forwarded", "x-real-ip", "cf-connecting-ip", "tailscale-user-login", "x-forwarded-host"];
export function isTheHub(address: string | undefined, headers: Record<string, unknown>): boolean {
  if (address !== "127.0.0.1" && address !== "::1" && address !== "::ffff:127.0.0.1") return false;
  return !FORWARDING.some((h) => headers[h] !== undefined);
}

// the running signals by sender -- a slot taken when a signal is admitted, given back once when its work settles
export class Slots implements Live {
  private held = new Map<string, number>();
  private dev = 0;
  private key = (who: Sender) => `${who.kind}:${who.name}`;   // a phone named "the hub" is not the hub
  of(who: Sender) { return this.held.get(this.key(who)) ?? 0; }
  devices() { return this.dev; }
  take(who: Sender): () => void {
    const k = this.key(who);
    this.held.set(k, this.of(who) + 1);
    if (who.kind !== "hub") this.dev++;
    let given = false;
    return () => {
      if (given) return;
      given = true;
      const n = this.of(who) - 1;
      if (n > 0) this.held.set(k, n); else this.held.delete(k);
      if (who.kind !== "hub") this.dev--;
    };
  }
}
