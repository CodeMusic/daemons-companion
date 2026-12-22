// C-290: this file runs on the phone too (C-111) -- keep it free of Node-only APIs (node:*, fs).
// BRAIN: none -- how the Tiiny's own computer is, for THE HUB card
// C-818: tiinyModels says whether the Tiiny answers; this, whether it is well. seer's gate reads it over SSH (GET
// /tiiny/health, seer/tiiny-voice/tiiny_health.py), so the login to the Tiiny stays on one machine. It only looks: it
// loads, restarts, alerts and keeps nothing. No reading is said as no reading, never an old one as current.
import type { TiinyAt } from "./tiiny.js";
import { gateOf } from "./tiinykeep.js";

export type TiinyReading = { at: string; tempC: number; memFreeMB: number; upS: number; rootFreeMB: number; dataFreeMB: number;
                             failed: string[]; loaded: { id: string; npu: number }[] | null };   // null: could not be asked
export type TiinyWell = { reading: TiinyReading | null; missing: string[] };   // missing: kept models (tiinykeep.ts) not loaded

// Past these it needs a look: our own starting guesses, not limits Tiiny gives
export const HOT_C = 85, MEM_LOW_MB = 2 * 1024, ROOT_LOW_MB = 1024, DATA_LOW_MB = 50 * 1024;
const STALE_MS = 3 * 60_000;

function isReading(v: unknown): v is TiinyReading {
  const r = v as TiinyReading | null;
  return !!r && [r.tempC, r.memFreeMB, r.upS, r.rootFreeMB, r.dataFreeMB, Date.parse(r.at)].every(Number.isFinite)
    && Array.isArray(r.failed) && (r.loaded === null || Array.isArray(r.loaded));
}

/** null: no gate to ask (a Tiiny reached without seer) */
export async function readWell(at: TiinyAt, keep: string[], f: typeof fetch = fetch, ms = 20_000): Promise<TiinyWell | null> {
  const gate = gateOf(at);
  if (!gate) return null;
  try {
    const r = await f(`${gate}/tiiny/health`, { headers: at.key ? { Authorization: `Bearer ${at.key}` } : {}, signal: AbortSignal.timeout(ms) });
    const v: unknown = r.ok ? await r.json() : null;
    if (!isReading(v)) return { reading: null, missing: [] };
    return { reading: v, missing: v.loaded ? keep.filter((id) => !v.loaded!.some((m) => m.id === id)) : [] };
  } catch { return { reading: null, missing: [] }; }
}

// Every word below is DRAFT
export function needsLook(r: TiinyReading): string[] {
  return [r.tempC >= HOT_C && "it is hot", r.memFreeMB < MEM_LOW_MB && "memory is short",
          r.rootFreeMB < ROOT_LOW_MB && "its system disk is nearly full", r.dataFreeMB < DATA_LOW_MB && "its data disk is nearly full",
          r.failed.length > 0 && `a service failed: ${r.failed.join(", ")}`].filter((w): w is string => !!w);
}

const WORK: [RegExp, string][] = [[/VoiceDesign/i, "voice"], [/ASR/i, "hearing"], [/AceStep/i, "music"], [/35B/i, "thinking"]];
const workOf = (id: string) => WORK.find(([re]) => re.test(id))?.[1] ?? id.split("/").pop() ?? id;
const gb = (mb: number) => { const g = mb / 1024; return `${g < 10 ? g.toFixed(1) : Math.round(g)} GB`; };
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const upFor = (s: number) => s < 3600 ? `${Math.floor(s / 60)} min` : s < 172_800 ? `${Math.floor(s / 3600)} h` : `${Math.floor(s / 86_400)} days`;
const ago = (ms: number) => ms < 5000 ? "just now" : ms < 60_000 ? `${Math.floor(ms / 1000)} seconds ago` : `${count(Math.floor(ms / 60_000), "minute")} ago`;

/** The card's line and what opens under it. look: null when there is no reading to go by */
export function wellSaid(w: TiinyWell, now = Date.now()): { look: boolean | null; line: string; more: string[] } {
  const r = w.reading, age = r ? now - Date.parse(r.at) : 0;
  if (!r || age > STALE_MS) return { look: null, line: "No reading of how it is", more: r ? [`Last read ${ago(age)}`] : [] };
  const why = needsLook(r);
  return {
    look: why.length > 0,
    line: [why.length ? `Needs a look: ${why.join("; ")}` : "Well", `${r.tempC}°C`, `${gb(r.memFreeMB)} memory free`, `up ${upFor(r.upS)}`].join(" · "),
    more: [`Loaded: ${r.loaded ? r.loaded.map((m) => `${workOf(m.id)} (${m.npu}%)`).join(", ") || "nothing" : "not known"}`,
           ...(w.missing.length ? [`Not loaded: ${w.missing.map(workOf).join(", ")}`] : []),
           `Disk: system ${gb(r.rootFreeMB)} free, data ${gb(r.dataFreeMB)} free`, `Read ${ago(age)}`],
  };
}
