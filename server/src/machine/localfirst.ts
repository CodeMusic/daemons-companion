// BRAIN: thalamus (relay, gate) -- local first, the local cloud next, the house's boards, the world only as a fallback
// The user, 2026-12-16: "local (and a local-cloud) first is the goal with frontier via openrouter only as a fallback".
// CALLOW SCHOOL's teacher asks its minds on these rungs, in this order, and takes the first answer that READS (a lesson
// with its board, a syllabus with its modules): an answer that came back but did not read is passed over like a failure,
// so a small board's muddle never stands where the next mind could have written the lesson. AWAY (an endpoint out in the
// world, or the local cloud's name that leads on to OpenRouter) is asked only when every mind at home has failed, and only
// when the hub allows it. No node: imports.

export const RUNGS = ["tiiny", "local-cloud", "house", "away"] as const;
export type Rung = typeof RUNGS[number];
export type Asker = { rung: Rung; name: string; ask: () => Promise<string> };
export type Thought<T> = { value: T; by: string; rung: Rung };
export type NoThought = { error: string; tried: string[] };

/** the askers in rung order (stable within a rung), AWAY left off unless it is allowed */
export function ladder(askers: Asker[], away: boolean): Asker[] {
  return askers.map((a, i) => ({ a, i }))
    .filter(({ a }) => away || a.rung !== "away")
    .sort((x, y) => RUNGS.indexOf(x.a.rung) - RUNGS.indexOf(y.a.rung) || x.i - y.i)
    .map(({ a }) => a);
}

/** ask down the ladder; the first answer that reads wins */
export async function localFirst<T>(askers: Asker[], read: (text: string) => T | null, away: boolean): Promise<Thought<T> | NoThought> {
  const tried: string[] = [];
  let unread = false;
  for (const a of ladder(askers, away)) {
    tried.push(a.name);
    let text = "";
    try { text = (await a.ask()) ?? ""; } catch { continue; }
    if (!text.trim()) continue;
    const value = read(text);
    if (value !== null) return { value, by: a.name, rung: a.rung };
    unread = true;
  }
  return { error: unread ? "The teacher's answer could not be read. Ask again." : "No thinker in the house answered.", tried };   // DRAFT
}
