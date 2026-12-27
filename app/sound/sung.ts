// C-710 (DAEMONS T-614): which sung part plays over which part of a song -- pure, so the server's tests reach it.
import type { SongPart } from "../../server/src/damagotchi/ownsong";

// C-710 (DAEMONS T-614; the user, 2026-12-01): the hub's sung parts, as GET /api/sung lists them -- a song's parts oldest
// first, the chorus runs between, each with its words and, once sung, its file (the daemon's own voice alone)
export type SungList = { singer?: boolean; parts: { part: string; words: string; sung: { state: string; file: string | null } | null }[] };
const wordsOf = (p: SongPart) => (p.sung ?? []).map(([w]) => w).join(" ");
// the hub's own entry for each part sung WHOLE (share 1: a verse known through, or a chorus run), matched in order by its
// words (a chorus not yet earned is in the hub's list and not the song's); null: a part with no words, or not known whole
function entries(parts: SongPart[], shares: number[], list: SungList["parts"]) {
  let k = 0;
  return parts.map((p, i) => {
    const w = wordsOf(p);
    if (!w) return null;
    while (k < list.length && list[k].words !== w) k++;
    const hit = list[k++];
    return (shares[i] ?? 1) >= 1 ? hit ?? { part: "", words: w, sung: null } : null;
  });
}
/** C-710: the sung file for each part sung WHOLE. null: not sung yet, or not to be sung. */
export function sungFiles(parts: SongPart[], shares: number[], list: SungList["parts"]): (string | null)[] {
  return entries(parts, shares, list).map((e) => (e?.sung?.state === "ready" ? e.sung.file : null));
}
/** C-491: how many of a song's whole parts have no sung voice yet (they were asked for as the list was). */
export function sungMissing(parts: SongPart[], shares: number[], list: SungList["parts"]): number {
  return entries(parts, shares, list).filter((e) => e && !(e.sung?.state === "ready" && e.sung.file)).length;
}
