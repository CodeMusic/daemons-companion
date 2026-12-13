// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: MEMORY-LIT FEELINGS, AT ONCE: the quick, free-associative reading (top-down). It sees the event whole and asks
// what it is like: it lights kin traces (one to one, its own kind and the kinds a likeness joins to it), now and then one
// PARALLAX trace of another kind chosen by the shape of the feeling, and the traces a sense in the daemon's own key
// lights; and returns their colour, capped. Senses that disagree, or crowd out the rest, are dropped and counted as noise.
// Pure: the only chance is chance(seed, time). MIND.
import { AXES, type Mood, type Nature } from "../types.js";
import { HOUR } from "../curve.js";
import { bandOf, chance, fade, zero } from "./memory.js";
import { cosine } from "./shape.js";
import { LIT_CONFIG, SENSES, type Crossing, type LitConfig, type LitWho, type Memory, type Trace } from "./types.js";

export type Gate = { shut: boolean; excited: boolean };
export type AtOnce = { colour: Partial<Mood>; lit: string[]; crossing: Crossing | null; noise: number };

const sides = (who: LitWho): ("REASON" | "INSTINCT")[] => (who.sides.length === 1 ? [who.sides[0], who.sides[0]] : who.sides.slice(0, 2));

/** The chance an event lights a PARALLAX trace: Openness plus instinct types (the user, 2026-12-12), wider when excited (2026-12-13). */
export function dialOf(nature: Pick<Nature, "O">, who: LitWho, gate: Gate, cfg: LitConfig = LIT_CONFIG): number {
  if (gate.shut) return 0;
  const instinct = sides(who).filter((s) => s === "INSTINCT").length;
  const d = (cfg.parallaxBase + nature.O / 100 + cfg.parallaxPerInstinct * instinct) * (gate.excited ? cfg.excitedWiden : 1);
  return Math.max(0, Math.min(1, d));
}

const add = (into: Mood, p: Partial<Mood>, k: number) => { for (const a of AXES) into[a] += (p[a] ?? 0) * k; };
const size = (m: Partial<Mood>) => AXES.reduce((s, a) => s + Math.abs(m[a] ?? 0), 0);
const kinOf = (memory: Memory, kind: string): Set<string> =>
  new Set([kind, ...memory.likenesses.flatMap((l) => (l.a === kind ? [l.b] : l.b === kind ? [l.a] : []))]);

export function atOnce(memory: Memory, e: { kind: string; at: number; tags?: string[] }, row: Partial<Mood>, now: number,
  who: LitWho, nature: Pick<Nature, "O">, gate: Gate, cfg: LitConfig = LIT_CONFIG): AtOnce {
  const at = Math.min(e.at, now);
  const tags = e.tags ?? [];
  const offset = who.offsetMin ?? 0;
  const band = bandOf(at, offset);
  const past = memory.traces.filter((t) => t.at <= at);
  const kin = kinOf(memory, e.kind);

  // kin, one to one: its own kind and its likenesses; under the gate, anything only shaped like it (fear spreads)
  const lights: { t: Trace; light: number }[] = [];
  for (const t of past) {
    const shaped = gate.shut && cosine(t.push, row) >= cfg.parallaxShape / 2;
    if (!kin.has(t.kind) && !shaped) continue;
    const shared = t.tags.filter((x) => tags.includes(x)).length;
    const like = Math.min(1.5, 0.5 + shared / 4 + (bandOf(t.at, offset) === band ? 0.25 : 0));
    lights.push({ t, light: like * fade(t, now, cfg) });
  }
  const lit = lights.filter((x) => x.light > 0.01).sort((a, b) => b.light - a.light || b.t.at - a.t.at).slice(0, cfg.litMost);

  // PARALLAX, across: one trace of another kind that points the same way, by the daemon's dial
  let crossing: Crossing | null = null;
  if (chance(who.seed, at, `parallax:${e.kind}`) < dialOf(nature, who, gate, cfg)) {
    const far = past
      .filter((t) => !kin.has(t.kind) && !lit.some((x) => x.t === t))
      .map((t) => ({ t, c: cosine(t.push, row) }))
      .filter((x) => x.c >= cfg.parallaxShape)
      .sort((a, b) => b.c * fade(b.t, now, cfg) - a.c * fade(a.t, now, cfg))[0];
    if (far) {
      lit.push({ t: far.t, light: far.c * fade(far.t, now, cfg) });
      const shape = zero();
      for (const a of AXES) shape[a] = Math.round((((row[a] ?? 0) + (far.t.push[a] ?? 0)) / 2) * 1000) / 1000;
      crossing = { a: e.kind, b: far.t.kind, shape, at };
    }
  }

  const colour = zero();
  for (const x of lit) add(colour, x.t.push, x.light * cfg.share);

  // senses: an event tagged with a sense and a key lights the traces in that key, one way
  let noise = 0;
  const key = tags.find((x) => x.startsWith("key:"));
  if (key && tags.some((x) => SENSES.includes(x))) {
    const sense = zero();
    for (const t of past) if (t.tags.includes(key) && !lit.some((x) => x.t === t)) add(sense, t.push, fade(t, now, cfg) * cfg.share);
    // helpful when it agrees in sign with the kin colour; distracting, and dropped, when it does not
    for (const a of AXES) {
      if (sense[a] * colour[a] < 0) { noise += Math.abs(sense[a]); sense[a] = 0; }
    }
    // senses may make at most half of the colour: past it, the excess is dropped
    const most = (cfg.senseHalf / (1 - cfg.senseHalf)) * size(colour);
    const s = size(sense);
    const keep = s > most ? most / s : 1;
    noise += s * (1 - keep);
    add(colour, sense, keep);
  }
  noise = Math.round(noise * 1000) / 1000;

  // noise of noiseAt or more within the hour is felt as losing the thread, once, as it crosses
  const before = memory.noise.filter((x) => x.at > at - HOUR && x.at <= at).reduce((s, x) => s + x.v, 0);
  if (noise > 0 && before < cfg.noiseAt && before + noise >= cfg.noiseAt) colour.engagement -= cfg.noiseDrag;

  const out: Partial<Mood> = {};
  for (const a of AXES) {
    const v = Math.round(Math.max(-cfg.colourMost, Math.min(cfg.colourMost, colour[a])) * 1000) / 1000;
    if (v !== 0) out[a] = v;
  }
  return { colour: out, lit: [...new Set(lit.map((x) => x.t.kind))], crossing, noise };
}
