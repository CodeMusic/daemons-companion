// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-622 (the user, 2026-11-29: "a journey progression option where you see in a gamified manner how your journey (both
// main quests and side quests) have been progressing"; by multiple choice: on JOURNEY; a goal is a MAIN QUEST, each of
// its milestones a chapter, and everything else you do is a SIDE QUEST): PROGRESSION, read from what is already kept --
// nothing new is written here, and nothing here pays.
//
//   THE JOURNEY    a level from every ARETE ever earned and not taken back (in every space), the days in a row with
//                  something finished, and how many quests of each kind are done
//   MAIN QUESTS    every goal: open (the current one first), finished, or set aside -- its chapters and its steps
//   SIDE QUESTS    every other space with something in it -- MINE's, the journals, RESEARCH, RECIPES, LEARNING, TENDING,
//                  NOTES' lists -- each a questline: how much of it is done and the ARETE it has earned
//   THE LOG        the latest things finished, each with what it earned
//
// Every word the app shows is DRAFT.
import type { Store } from "../shared/store.js";
import type { Item } from "@daemons/praxis";
import { parseHlc, WORKING_MEMORY } from "@daemons/praxis";
import { localDate } from "./practice.js";

export type Chapter = { title: string; done: number; of: number; finished: boolean };
export type MainQuest = { id: number; title: string; state: "current" | "open" | "done" | "aside"; chapters: Chapter[];
                          done: number; of: number; begun: string; ended: string | null };
export type SideQuest = { space: string; title: string; form: string; done: number; of: number; arete: number; last: string | null };
export type Logged = { at: string; title: string; quest: string; main: boolean; points: number };
export type Progression = {
  level: number; rank: string; xp: number; into: number; need: number; streak: number; best: number;
  counts: { mainDone: number; mainOpen: number; steps: number; side: number };
  main: MainQuest[]; side: SideQuest[]; log: Logged[];
};

// a level is reached at 10, 30, 60, 100, ... ARETE (ten times a triangle): quick at first, then steadier
export const atLevel = (n: number) => (10 * (n - 1) * n) / 2;
export function levelOf(xp: number): { level: number; into: number; need: number } {
  let n = 1;
  while (atLevel(n + 1) <= xp) n++;
  return { level: n, into: xp - atLevel(n), need: atLevel(n + 1) - atLevel(n) };
}
export const RANKS = ["WANDERER", "SEEKER", "PATHFINDER", "WAYFARER", "TRAILBLAZER", "VOYAGER", "KEEPER OF THE WAY", "SAGE"];   // DRAFT
export const rankOf = (level: number) => RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / 3))];

const NOT_SIDE = new Set(["life", "journals", "daevo", WORKING_MEMORY.name]);   // the main quests, the journals' own index, DAEVO's people and ratings, the daemon's mind
const LOG_MOST = 15;
const hlcMs = (hlc: string) => parseHlc(String(hlc ?? ""))?.ms ?? 0;
const iso = (ms: number) => (ms ? new Date(ms).toISOString() : "");
const named = (it: Item | null) => (it && it.title && it.title !== "-" ? it.title : "");

export function progression(store: Store, now = new Date(store.now())): Progression {
  const px = store.life.px, life = store.life.life;
  const awards = px.ledger().filter((e) => e.op === "award" && !e.back && e.points > 0);   // a finish past its day's cap pays nothing, and is no line
  const xp = awards.reduce((n, e) => n + e.points, 0);
  const { level, into, need } = levelOf(xp);

  // the days in a row, to today (or yesterday, if today has nothing yet), with something finished
  const days = new Set(awards.map((e) => localDate(new Date(hlcMs(e.hlc)))));
  const day = (d: number) => localDate(new Date(now.getTime() - d * 86400000));
  let streak = 0;
  for (let d = days.has(day(0)) ? 0 : 1; days.has(day(d)); d++) streak++;
  const sorted = [...days].sort();
  let best = 0, run = 0, prev = "";
  for (const d of sorted) {
    const next = prev ? localDate(new Date(Date.parse(prev + "T12:00:00") + 86400000)) : "";
    run = d === next ? run + 1 : 1; best = Math.max(best, run); prev = d;
  }

  // MAIN QUESTS: the goals in LIFE, read from the space once
  const all = px.items(life, { archived: false }), under = new Map<string | null, Item[]>();
  for (const it of all) { const k = under.get(it.parent); if (k) k.push(it); else under.set(it.parent, [it]); }
  const kids = (id: string) => (under.get(id) ?? []).slice().sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  const doneAt = (it: Item) => hlcMs(px.writes(it.id, "state").find((w) => w.won)?.hlc ?? "");
  const goals = all.filter((it) => it.kind === "goal").sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  const firstOpen = goals.find((g) => g.phase === "open")?.id;
  let steps = 0;
  const main: MainQuest[] = goals.map((g) => {
    const chapters: Chapter[] = kids(g.id).filter((s) => s.kind === "milestone" || s.kind === "loose").map((s) => {
      const st = kids(s.id).filter((t) => t.kind === "step"), d = st.filter((t) => t.phase === "done").length;
      return { title: s.kind === "loose" ? "" : named(s), done: d, of: st.length, finished: s.phase === "done" || (st.length > 0 && d === st.length) };
    });
    const done = chapters.reduce((n, c) => n + c.done, 0), of = chapters.reduce((n, c) => n + c.of, 0);
    steps += done;
    const state = g.phase === "open" ? (g.id === firstOpen ? "current" : "open") : g.phase === "aside" ? "aside" : "done";
    return { id: g.number as number, title: named(g), state, chapters, done, of, begun: iso(Date.parse(g.made ?? "") || 0),
             ended: state === "done" || state === "aside" ? iso(doneAt(g)) || null : null };
  });
  const order = { current: 0, open: 1, done: 2, aside: 3 };
  main.sort((a, b) => order[a.state] - order[b.state] || (b.ended ?? b.begun).localeCompare(a.ended ?? a.begun));

  // SIDE QUESTS: every other space with something in it, the most earned first
  const earnedIn = new Map<string, number>(), lastIn = new Map<string, number>();
  const homeOf = (space: string) => px.space(space)?.home ?? space;
  for (const e of awards) { const h = homeOf(e.space); earnedIn.set(h, (earnedIn.get(h) ?? 0) + e.points); lastIn.set(h, Math.max(lastIn.get(h) ?? 0, hlcMs(e.hlc))); }
  const side: SideQuest[] = [];
  for (const s of px.spaces()) {
    if (s.archived || s.id === life || !s.form || NOT_SIDE.has(s.form.name) || s.home !== s.id) continue;
    // NOTES: only its lists are quests -- a note is put down, never finished
    const items = px.items(s.id, { archived: false }).filter((it) => s.form!.name !== "notes" || it.fields.sort === "list");
    if (!items.length) continue;
    side.push({ space: s.id, title: s.title, form: s.form.name, done: items.filter((it) => it.phase === "done").length, of: items.length,
                arete: earnedIn.get(s.id) ?? 0, last: lastIn.has(s.id) ? iso(lastIn.get(s.id)!) : null });
  }
  side.sort((a, b) => b.arete - a.arete || b.done - a.done || a.title.localeCompare(b.title));

  // THE LOG: the latest finishes, each once (an item paid twice -- the day's virtue too -- is one line with both)
  const byItem = new Map<string, Logged & { ms: number }>();
  for (const e of awards.slice().reverse()) {
    const had = byItem.get(e.item);
    if (had) { had.points += e.points; continue; }
    if (byItem.size >= LOG_MOST) continue;
    const it = px.item(e.item), sp = px.space(homeOf(e.space)), main = homeOf(e.space) === life;
    const parent = it?.parent ? px.item(it.parent) : null, goal = parent?.parent ? px.item(parent.parent) : parent;
    const words = String((it?.fields.body as { text?: string } | undefined)?.text ?? it?.fields.body ?? "").split("\n")[0].trim().slice(0, 40);
    byItem.set(e.item, { ms: hlcMs(e.hlc), at: iso(hlcMs(e.hlc)), title: named(it) || words || (it?.kind ? it.kind.toUpperCase() : "SOMETHING"),   // DRAFT
                         quest: main ? named(goal?.kind === "goal" ? goal : it) : sp?.title ?? "", main, points: e.points });
  }
  const log = [...byItem.values()].sort((a, b) => b.ms - a.ms).map(({ ms: _ms, ...l }) => l);

  return { level, rank: rankOf(level), xp, into, need, streak, best: Math.max(best, streak),
           counts: { mainDone: main.filter((m) => m.state === "done").length, mainOpen: main.filter((m) => m.state === "current" || m.state === "open").length,
                     steps, side: side.reduce((n, s) => n + s.done, 0) },
           main, side, log };
}
