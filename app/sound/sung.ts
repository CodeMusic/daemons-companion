// C-710 (DAEMONS T-614): which sung part plays over which part of a song -- pure, so the server's tests reach it.
import type { SongPart } from "../../server/src/damagotchi/ownsong";

// C-710 (DAEMONS T-614; the user, 2026-12-01): the hub's sung parts, as GET /api/sung lists them -- a song's parts oldest
// first, the chorus runs between, each with its words and, once sung, its file (the daemon's own voice alone)
export type SungList = { parts: { part: string; words: string; sung: { state: string; file: string | null } | null }[] };
const wordsOf = (p: SongPart) => (p.sung ?? []).map(([w]) => w).join(" ");
/** C-710: the sung file for each part sung WHOLE (share 1: a verse known through, or a chorus run), matched to the hub's
 *  list in order by its words (a chorus not yet earned is in the hub's list and not the song's). null: not sung yet. */
export function sungFiles(parts: SongPart[], shares: number[], list: SungList["parts"]): (string | null)[] {
  let k = 0;
  return parts.map((p, i) => {
    const w = wordsOf(p);
    if (!w) return null;
    while (k < list.length && list[k].words !== w) k++;
    const hit = list[k++];
    return hit && (shares[i] ?? 1) >= 1 && hit.sung?.state === "ready" ? hit.sung.file : null;
  });
}
