// BRAIN: none -- a long encode cut into pieces (ffmpeg)
// The hub's only (it keeps files): never imported by core.ts or routes.ts.
// C-627: a long encode given to THE MESH a piece at a time, in order. Each finished piece is kept on the hub, so a node
// whose owner needs it back gives up only the piece in its hands, and the rest is made elsewhere. A piece is an ordinary
// ffmpeg job: a node needs to know nothing of it. (A video is cut at its scenes: hoard/render.ts.) A later piece runs the
// graph from its start, so a recipe is worth cutting only where the encoding is most of the work: not DRIFT DOWN's, nor a REVERIE's render.
import { appendFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { FF } from "./sleepexport.js";

export const PIECE_MS = 60_000;                  // DRAFT: how long a piece should take on a node of power 1
export const piecesFor = (expectMs: number) => Math.max(1, Math.min(12, Math.round(expectMs / PIECE_MS)));

const RATE = 44100, FRAME = 1152;                // an MP3 frame's samples
const LEAD = 8;                                  // frames made before a piece's own and dropped, so its first one overlaps as it should
const TAIL = 4;                                  // and after it, so its last one is whole
const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];

/** an MP3's frames (MPEG-1 layer III, with no tags) */
export function mp3Frames(b: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i + 4 <= b.length;) {
    const kbps = KBPS[b[i + 2] >> 4], rate = [44100, 48000, 32000][(b[i + 2] >> 2) & 3];
    if (b[i] !== 0xff || (b[i + 1] & 0xfe) !== 0xfa || !kbps || !rate) throw new Error("a piece is not a plain MP3");
    const n = Math.floor((144_000 * kbps) / rate) + ((b[i + 2] >> 1) & 1);
    out.push(b.subarray(i, i + n));
    i += n;
  }
  return out;
}

/** the recipe for piece `i` of `n`: the same graph (it ends in [o]), only that run of samples encoded. No frame leans on
 *  the one before (reservoir 0), so the pieces' frames go end to end */
export function mp3Piece(args: string[], seconds: number, i: number, n: number): { args: string[]; lead: number; frames: number | null } {
  const total = Math.round(seconds * RATE), per = Math.ceil(total / FRAME / n), lead = i ? LEAD : 0, last = i === n - 1;
  const from = (i * per - lead) * FRAME, to = last ? total : Math.min(total, ((i + 1) * per + TAIL) * FRAME);
  const g = args.indexOf("-filter_complex") + 1, f = args.lastIndexOf("-f");
  if (!g || !args[g].endsWith("[o]") || args[f + 1] !== "mp3") throw new Error("not a recipe that can be cut");
  const cut = [...args];
  cut[g] = `${args[g].slice(0, -3)},aformat=sample_rates=${RATE}:channel_layouts=stereo,atrim=start_sample=${from}:end_sample=${to},asetpts=N/SR/TB[o]`;
  cut.splice(f, 0, "-reservoir", "0", "-write_xing", "0", "-id3v2_version", "0");
  return { args: cut, lead, frames: last ? null : per };
}

/** an MP3 of `seconds` made through `ff` in as many pieces as its length asks for; a short one whole, as it was */
export async function mp3InPieces(ff: FF, args: string[], ins: Record<string, string>, out: string, seconds: number, o: { title: string; expectMs: number }): Promise<void> {
  const n = piecesFor(o.expectMs);
  if (n === 1) return ff(args, ins, { mp3: out }, o);
  const at = (i: number) => `${out}.piece${i}`;      // a name each: a node late with one must not touch the next
  try {
    writeFileSync(out, "");
    for (let i = 0; i < n; i++) {
      const p = mp3Piece(args, seconds, i, n);
      await ff(p.args, ins, { mp3: at(i) }, { title: `${o.title} (${i + 1} of ${n})`, expectMs: Math.round(o.expectMs / n) });
      const all = mp3Frames(readFileSync(at(i))), own = all.slice(p.lead, p.frames === null ? undefined : p.lead + p.frames);
      if (!own.length || (p.frames !== null && own.length < p.frames)) throw new Error(`piece ${i + 1} of ${n} came short`);
      appendFileSync(out, Buffer.concat(own));
      rmSync(at(i), { force: true });
    }
  } catch (e) { for (const p of [out, ...Array.from({ length: n }, (_, i) => at(i))]) rmSync(p, { force: true }); throw e; }
}
